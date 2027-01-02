"""Run with python3 .github/tests/test_sync_gmail.py. No network or secrets required."""
import contextlib
import io
import json
import os
from pathlib import Path
import textwrap
import unittest
from unittest.mock import patch

WORKFLOW = Path(__file__).parents[1] / "workflows" / "sync-gmail.yml"
STEP = textwrap.dedent(WORKFLOW.read_text().split("        run: |\n", 1)[1])
PRIVATE = "SYNTHETIC_PRIVATE_SENTINEL"


def report(total=2, successful=2, failed=0):
    return {"success": True, "message": PRIVATE, "results": {
        "total": total, "successful": successful, "failed": failed,
        "errors": [{"username": PRIVATE, "userId": 123456789, "error": PRIVATE}] if failed else [],
    }}


class GmailSyncTest(unittest.TestCase):
    def run_step(self, body, status=200, transport_error=False):
        env = {"VERCEL_URL": "https://sync.invalid/", "CRON_SECRET": PRIVATE}
        stdout, stderr = io.StringIO(), io.StringIO()
        with patch.dict(os.environ, env, clear=True), patch("http.client.HTTPSConnection") as https:
            conn = https.return_value
            if transport_error:
                conn.getresponse.side_effect = TimeoutError(PRIVATE)
            response = conn.getresponse.return_value
            response.status = status
            response.read.return_value = body if isinstance(body, bytes) else json.dumps(body).encode()
            code = 0
            with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
                try:
                    exec(compile(STEP, str(WORKFLOW), "exec"), {})
                except SystemExit as exc:
                    code = exc.code if isinstance(exc.code, int) else 1
                    if isinstance(exc.code, str):
                        print(exc.code, file=stderr)
            conn.request.assert_called_once_with("POST", "/api/cron/sync-gmail", headers={
                "Authorization": "Bearer " + PRIVATE, "Content-Type": "application/json",
            })
        output = stdout.getvalue() + stderr.getvalue()
        self.assertNotIn(PRIVATE, output)
        self.assertNotIn("123456789", output)
        return code, output.strip()

    def test_accounts(self):
        for failed in (0, 1, 2):
            with self.subTest(failed=failed):
                self.assertEqual(self.run_step(report(2, 2 - failed, failed)), (
                    int(failed > 0), f"Gmail sync accounts: total=2 successful={2-failed} failed={failed}"))
        self.assertEqual(self.run_step(report(0, 0, 0)), (0, "Gmail sync skipped: no connected accounts."))

    def test_http_and_transport_errors(self):
        for status in (302, 401, 500):
            self.assertEqual(self.run_step(report(), status), (1, f"Gmail sync failed: HTTP {status}."))
        self.assertEqual(self.run_step(report(), transport_error=True), (1, "Gmail sync failed: request error."))

    def test_invalid_responses(self):
        duplicate = b'{"success":true,"results":{"total":1,"successful":1,"failed":1,"failed":0}}'
        conflict = report()
        conflict["results"]["errors"] = [{"error": PRIVATE}]
        for body in (duplicate, conflict, {**report(), "value": float("nan")}, b"", PRIVATE.encode(), None, {}, {"success": True, "results": {"total": 1}},
                     {**report(), "success": False}, {**report(), "success": 1},
                     report(1, True), report("2"), report(2, 1.5, 0.5), report(1, 2, -1),
                     report(3, 1, 1), report(2**53, 2**53)):
            with self.subTest(body=body):
                self.assertEqual(self.run_step(body), (1, "Gmail sync failed: invalid response."))


if __name__ == "__main__":
    unittest.main()
