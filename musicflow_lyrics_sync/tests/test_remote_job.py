import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch, Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from remote_job import RemoteJob
import main


class RemoteWorkerTests(unittest.TestCase):
    def setUp(self):
        with patch.dict(os.environ, JOB_URL="https://example.org/jobs/test", JOB_TOKEN="scoped"):
            self.client = RemoteJob()

    def test_refuses_plain_http(self):
        with patch.dict(os.environ, JOB_URL="http://example.org/jobs/test", JOB_TOKEN="scoped"):
            with self.assertRaises(ValueError):
                RemoteJob()

    @patch("remote_job.requests.post")
    def test_reject_cancelled_job(self, post):
        post.return_value.status_code = 409
        with self.assertRaises(RuntimeError):
            self.client.run()
        post.assert_called_once()
        self.assertFalse(post.call_args.kwargs["allow_redirects"])

    @patch("main.MongoClient", side_effect=AssertionError("Unexpected database access"))
    @patch("main.download_audio_asset")
    @patch("remote_job.requests.post")
    def test_audio_error_reported_for_both_modes(self, post, download, mongo):
        for mode in ["lyrics_provided", "auto_transcribe"]:
            download.side_effect = main.AudioValidationError("AUDIO_NOT_FOUND", "test")
            snapshot = {"song": {"audioUrl": "https://example.org/test"},
                        "draft": {"plainLyrics": "Test input data"},
                        "job": {"_id": self.client.worker, "songId": "test", "audioPublicId": "asset",
                                "pipelineMode": mode}}
            post.return_value = Mock(status_code=200)
            post.return_value.json.return_value = snapshot
            self.assertEqual(self.client.run(), 1)
            self.assertEqual(self.client.status, "failed")
            self.assertTrue(post.call_args.args[0].endswith("/finish"))
            body = post.call_args.kwargs["json"]
            self.assertEqual(body["data"]["errorCode"], "AUDIO_NOT_FOUND")
            json.dumps(body)
            self.assertEqual(download.call_args.kwargs["song_doc"], snapshot["song"])
        mongo.assert_not_called()


if __name__ == "__main__":
    unittest.main()
