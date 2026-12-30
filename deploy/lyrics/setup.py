"""Run from the extracted MusicFlow package in AWS CloudShell."""
import argparse
import base64
import errno
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
import boto3

REGION = "ap-south-1"
NAME = "musicflow-lyrics"
ROLE = NAME + "-execution"
USER = NAME + "-render"
LOG = "/ecs/" + NAME
session = boto3.Session(region_name=REGION)
ec2, ecs, ecr, iam, logs = (session.client(s) for s in ["ec2", "ecs", "ecr", "iam", "logs"])


def network():
    vpcs = ec2.describe_vpcs(Filters=[dict(Name="is-default", Values=["true"])])["Vpcs"]
    if not vpcs:
        raise SystemExit("Missing default VPC")
    vpc = vpcs[0]["VpcId"]
    scope = dict(Name="vpc-id", Values=[vpc])
    public = {}
    for table in ec2.describe_route_tables(Filters=[scope])["RouteTables"]:
        gateway = any(r.get("DestinationCidrBlock") == "0.0.0.0/0" and
                      r.get("GatewayId", "").startswith("igw-") and r["State"] == "active"
                      for r in table["Routes"])
        for link in table["Associations"]:
            if link.get("Main") or link.get("SubnetId"):
                public[link.get("SubnetId", "main")] = gateway
    subs = ec2.describe_subnets(Filters=[scope, dict(Name="default-for-az", Values=["true"])])["Subnets"]
    ids = [s["SubnetId"] for s in subs if s["AvailableIpAddressCount"] and
           public.get(s["SubnetId"], public.get("main"))]
    if not ids:
        raise SystemExit("No public subnet with internet gateway")
    return vpc, sorted(ids)


def docker_config_dir():
    # CloudShell's Docker build can fill /tmp on the root filesystem.
    # Prefer RAM for the short-lived registry login, then the user's home.
    for directory in ("/dev/shm", Path.home(), None):
        try:
            return tempfile.TemporaryDirectory(prefix="mf-ecr-", dir=directory)
        except OSError as exc:
            if directory is None or exc.errno not in (
                errno.ENOSPC, errno.EDQUOT, errno.EACCES, errno.EROFS, errno.ENOENT
            ):
                raise


def image(reuse=None):
    if not reuse:
        subprocess.run(["docker", "build", "--platform", "linux/amd64", "-f", "Dockerfile.fargate",
                        "-t", NAME, "."], check=True)
    # Dockerfile loads ONNX during build. Run inference once on Fargate, not in
    # a second local container on CloudShell's limited Docker filesystem.
    sha = subprocess.check_output(["docker", "image", "inspect", NAME, "--format", "{{.Id}}"], text=True)
    if reuse and (len(reuse) < 12 or not sha.strip().removeprefix("sha256:").startswith(reuse)):
        raise SystemExit("Unexpected local image. Check docker image inspect before reusing it.")
    tag = sha.strip().split(":")[-1][:16]
    try:
        repo = ecr.describe_repositories(repositoryNames=[NAME])["repositories"][0]
    except ecr.exceptions.RepositoryNotFoundException:
        repo = ecr.create_repository(repositoryName=NAME, imageTagMutability="IMMUTABLE")["repository"]
    uri = repo["repositoryUri"]
    def digest():
        return ecr.describe_images(repositoryName=NAME, imageIds=[dict(imageTag=tag)])["imageDetails"][0]["imageDigest"]
    try:
        return uri + "@" + digest()
    except ecr.exceptions.ImageNotFoundException:
        pass
    with docker_config_dir() as config:
        token = ecr.get_authorization_token()["authorizationData"][0]["authorizationToken"]
        docker = ["docker", "--config", config]
        subprocess.run(docker + ["login", "--username", "AWS", "--password-stdin", uri.split("/")[0]],
                       input=base64.b64decode(token).split(b":", 1)[1], check=True)
        subprocess.run(docker + ["tag", NAME, uri + ":" + tag], check=True)
        subprocess.run(docker + ["push", uri + ":" + tag], check=True)
    return uri + "@" + digest()


def identity(account):
    try:
        role = iam.get_role(RoleName=ROLE)
    except iam.exceptions.NoSuchEntityException:
        trust = {"Version": "2012-10-17", "Statement": [{"Effect": "Allow",
                 "Principal": {"Service": "ecs-tasks.amazonaws.com"}, "Action": "sts:AssumeRole",
                 "Condition": {"StringEquals": {"aws:SourceAccount": account}}}]}
        role = iam.create_role(RoleName=ROLE, AssumeRolePolicyDocument=json.dumps(trust))
    iam.attach_role_policy(RoleName=ROLE, PolicyArn="arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy")
    return role["Role"]["Arn"]


def render_policy(account, role, cluster, definition):
    base = "arn:aws:ecs:" + REGION + ":" + account + ":"
    statements = [
        {"Effect": "Allow", "Action": "ecs:RunTask", "Resource": definition,
         "Condition": {"ArnEquals": {"ecs:cluster": cluster}}},
        {"Effect": "Allow", "Action": ["ecs:StopTask", "ecs:DescribeTasks"],
         "Resource": base + "task/" + NAME + "/*"},
        {"Effect": "Allow", "Action": "iam:PassRole", "Resource": role,
         "Condition": {"StringEquals": {"iam:PassedToService": "ecs-tasks.amazonaws.com"}}},
    ]
    try:
        iam.get_user(UserName=USER)
    except iam.exceptions.NoSuchEntityException:
        iam.create_user(UserName=USER)
    iam.put_user_policy(UserName=USER, PolicyName=NAME,
                        PolicyDocument=json.dumps({"Version": "2012-10-17", "Statement": statements}))


def smoke(cluster, definition, subnets, group):
    net = {"awsvpcConfiguration": {"subnets": subnets, "securityGroups": [group], "assignPublicIp": "ENABLED"}}
    overrides = {"containerOverrides": [{"name": "lyrics", "command": ["--check"]}]}
    result = ecs.run_task(cluster=cluster, launchType="FARGATE", taskDefinition=definition,
                          networkConfiguration=net, overrides=overrides)
    if not result.get("tasks"):
        raise SystemExit(result.get("failures"))
    arn = result["tasks"][0]["taskArn"]
    print("Smoke task:", arn, flush=True)
    for _ in range(40):
        time.sleep(10)
        tasks = ecs.describe_tasks(cluster=cluster, tasks=[arn])["tasks"]
        if tasks and tasks[0]["lastStatus"] == "STOPPED":
            task = tasks[0]
            c = task["containers"][0]
            print("Pull:", task.get("pullStartedAt"), task.get("pullStoppedAt"),
                  "Stop:", task.get("stoppedAt"), "Exit:", c.get("exitCode"))
            if c.get("exitCode") != 0:
                raise SystemExit(c.get("reason") or task.get("stoppedReason"))
            return
    ecs.stop_task(cluster=cluster, task=arn)
    raise SystemExit("Smoke task timed out")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--reuse-image", metavar="IMAGE_ID", help="Reuse a known build by its 12+ digit Docker ID")
    args = parser.parse_args()
    os.chdir(Path(__file__).resolve().parent)
    account = session.client("sts").get_caller_identity()["Account"]
    vpc, subs = network()
    quota = session.client("service-quotas").get_service_quota(ServiceCode="fargate", QuotaCode="L-3032A538")["Quota"]["Value"]
    print("Account ending", account[-4:], REGION, "public subnets:", len(subs), "vCPU quota:", quota, flush=True)
    if quota < 4:
        raise SystemExit("Need at least 4 vCPU quota for two tasks")
    if not args.apply:
        print("Read-only check complete. Use --apply to provision and test.")
        return
    uri = image(args.reuse_image)
    role = identity(account)
    groups = ec2.describe_security_groups(Filters=[dict(Name="vpc-id", Values=[vpc]),
                                                   dict(Name="group-name", Values=[NAME])])["SecurityGroups"]
    if groups and groups[0]["IpPermissions"]:
        raise SystemExit("Expected dedicated group without inbound rules")
    group = groups[0]["GroupId"] if groups else ec2.create_security_group(
        VpcId=vpc, GroupName=NAME, Description="MusicFlow outbound worker only")["GroupId"]
    cluster = ecs.create_cluster(clusterName=NAME)["cluster"]["clusterArn"]
    try:
        logs.create_log_group(logGroupName=LOG)
    except logs.exceptions.ResourceAlreadyExistsException:
        pass
    logs.put_retention_policy(logGroupName=LOG, retentionInDays=7)
    container = {"name": "lyrics", "image": uri, "essential": True,
                 "logConfiguration": {"logDriver": "awslogs", "options": {
                     "awslogs-region": REGION, "awslogs-group": LOG, "awslogs-stream-prefix": "task"}}}
    task = ecs.register_task_definition(family=NAME, requiresCompatibilities=["FARGATE"],
        networkMode="awsvpc", cpu="2048", memory="8192", executionRoleArn=role, containerDefinitions=[container])
    definition = task["taskDefinition"]["taskDefinitionArn"]
    time.sleep(10)
    smoke(cluster, definition, subs, group)
    render_policy(account, role, cluster, definition)
    print("Render Environment (also set credentials, origin and callback secret per README):")
    print("AWS_REGION=" + REGION)
    print("LYRICS_ECS_CLUSTER=" + cluster)
    print("LYRICS_ECS_TASK_DEFINITION=" + definition)
    print("LYRICS_ECS_SUBNETS=" + ",".join(subs))
    print("LYRICS_ECS_SECURITY_GROUP=" + group)
    print("IAM user:", USER, "(no keys generated)")


if __name__ == "__main__":
    main()
