"""Run exactly one job via scoped HTTPS callbacks, without MongoDB credentials."""
import os
import sys
import time
import uuid
from datetime import datetime
from urllib.parse import urlparse

import requests


class RemoteJob:
    def __init__(self):
        self.url = os.environ["JOB_URL"]
        if urlparse(self.url).scheme != "https":
            raise ValueError("JOB_URL requires HTTPS")
        self.headers = {"Authorization": "Bearer " + os.environ.pop("JOB_TOKEN")}
        self.worker = uuid.uuid4().hex
        self.status = None

    def post(self, action, data=None):
        for attempt in range(3):
            try:
                response = requests.post(self.url + "/" + action, headers=self.headers,
                                         json={"worker": self.worker, "data": data},
                                         timeout=(5, 35), allow_redirects=False)
                if response.status_code == 200:
                    return response.json()
                if response.status_code < 500:
                    raise RuntimeError(f"Job callback rejected ({response.status_code})")
            except (requests.Timeout, requests.ConnectionError):
                if attempt == 2:
                    raise
            time.sleep(2 ** attempt)
        raise RuntimeError("Job callback unavailable")

    def report(self, fields):
        terminal = fields.get("status")
        payload = {key: value for key, value in fields.items() if not isinstance(value, datetime)}
        self.post("finish" if terminal else "progress", payload)
        if terminal:
            self.status = terminal

    def run(self):
        from main import AlignmentWorker
        snapshot = self.post("claim")
        self.song = snapshot["song"]
        self.draft = snapshot["draft"]
        worker = AlignmentWorker(remote=self)
        try:
            worker.process_job(snapshot["job"])
        finally:
            worker.close()
        return 0 if self.status == "succeeded" else 1


def check():
    import numpy as np
    from pipeline.aligner import ONNXCTCModelManager
    started = time.monotonic()
    session, _ = ONNXCTCModelManager().load_model()
    samples = np.zeros((1, 16000), dtype=np.float32)
    out = session.run(None, {session.get_inputs()[0].name: samples})[0]
    if not out.size or not np.isfinite(out).all():
        raise RuntimeError("Invalid ONNX output")
    print("ONNX CPU OK", out.shape, round(time.monotonic() - started, 3), "seconds")


if __name__ == "__main__" and sys.argv[1:] == ["--check"]:
    check()
elif __name__ == "__main__":
    raise SystemExit(RemoteJob().run())
