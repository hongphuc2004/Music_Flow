"""Create a CloudShell archive from an explicit list, without git metadata or env files."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

here = Path(__file__).resolve().parent
root = here.parents[1]
worker = root / "musicflow_lyrics_sync"
model = worker / "models/wav2vec2_onnx_int8"
weights = model / "model_quantized.onnx"
if weights.stat().st_size < 10 * 1024 ** 2:
    raise SystemExit("Missing ONNX weights. Check Git LFS.")
output = root / "musicflow-fargate.zip"
files = [worker / name for name in (
    "Dockerfile.fargate", ".dockerignore", "requirements-fargate.txt",
    "main.py", "remote_job.py", "config.py")]
files.extend(sorted((worker / "pipeline").glob("*.py")))
files.extend([weights, model / "vocab.json"])
with ZipFile(output, "w", ZIP_DEFLATED, compresslevel=1) as archive:
    for path in files:
        archive.write(path, path.resolve().relative_to(worker))
    for name in ["setup.py", "README.md"]:
        archive.write(here / name, name)
with ZipFile(output) as archive:
    if archive.testzip() or any(".env" in name or ".git" in name for name in archive.namelist()):
        raise SystemExit("Invalid package")
    print(output, len(archive.namelist()), "files", output.stat().st_size, "bytes")
