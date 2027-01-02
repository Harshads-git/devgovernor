#!/usr/bin/env python3
"""
============================================================================
DevGovernor — Web Server API & Security Test Suite
============================================================================
Validates Day 6 security hardening on web/server.py:
  1. Security headers present and wildcard CORS removed.
  2. Directory listing disabled (403 on /data/).
  3. /api/status returns CSRF token for same-origin callers, omits for foreign Origin.
  4. POST /api/set-nice blocks missing/invalid CSRF tokens (403).
  5. POST /api/set-nice blocks cross-origin requests (403).
  6. OPTIONS preflight blocks foreign Origin (403).
  7. Content-Length cap enforced (413) and malformed/bad types rejected (400).
  8. PID <= 1 and out-of-range nice rejected (400).
  9. Valid request works end-to-end against a real spawned sleep process
     (or explicit mode="simulated" when governor binary is absent).
============================================================================
"""

import http.client
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import unittest

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
WEB_DIR = os.path.join(PROJECT_ROOT, "web")
if WEB_DIR not in sys.path:
    sys.path.insert(0, WEB_DIR)

import server as web_server


class TestWebServerSecurity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        fd_act, cls.actions_path = tempfile.mkstemp(suffix=".jsonl", prefix="web_act_")
        os.close(fd_act)
        cls.httpd = web_server.DevGovernorServer(
            ("127.0.0.1", 0),
            web_server.DevGovernorHandler,
            actions_file=cls.actions_path,
        )
        cls.port = cls.httpd.server_address[1]
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.thread.join(timeout=3)
        if os.path.exists(cls.actions_path):
            os.remove(cls.actions_path)

    def _request(self, method, path, body=None, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            conn.request(method, path, body=body, headers=headers or {})
            resp = conn.getresponse()
            data = resp.read().decode("utf-8", errors="replace")
            return resp.status, dict(resp.getheaders()), data
        finally:
            conn.close()

    def _get_csrf(self):
        status, _, body = self._request("GET", "/api/status")
        self.assertEqual(status, 200)
        return json.loads(body)["csrf_token"]

    def test_security_headers_and_no_wildcard_cors(self):
        status, headers, _ = self._request("GET", "/api/status")
        self.assertEqual(status, 200)
        self.assertEqual(headers.get("X-Content-Type-Options"), "nosniff")
        self.assertEqual(headers.get("X-Frame-Options"), "DENY")
        self.assertEqual(headers.get("Referrer-Policy"), "no-referrer")
        self.assertIn("Content-Security-Policy", headers)
        self.assertIn("script-src 'self'", headers["Content-Security-Policy"])
        self.assertNotIn("script-src 'self' 'unsafe-inline'", headers["Content-Security-Policy"])
        self.assertNotIn("Access-Control-Allow-Origin", headers)

        js_status, _, _ = self._request("GET", "/js/main.js")
        self.assertEqual(js_status, 200)

    def test_directory_listing_disabled(self):
        status, _, _ = self._request("GET", "/data/")
        self.assertEqual(status, 403)

    def test_foreign_origin_omits_csrf_token(self):
        status, _, body = self._request(
            "GET", "/api/status", headers={"Origin": "https://evil.example"}
        )
        self.assertEqual(status, 200)
        data = json.loads(body)
        self.assertNotIn("csrf_token", data)

    def test_post_requires_csrf_token(self):
        payload = json.dumps({"pid": 12345, "nice": 5})
        status, _, _ = self._request(
            "POST", "/api/set-nice", body=payload,
            headers={"Content-Type": "application/json"},
        )
        self.assertEqual(status, 403)

        status, _, _ = self._request(
            "POST", "/api/set-nice", body=payload,
            headers={"Content-Type": "application/json", "X-CSRF-Token": "wrong"},
        )
        self.assertEqual(status, 403)

    def test_post_and_options_block_cross_origin(self):
        token = self._get_csrf()
        payload = json.dumps({"pid": 12345, "nice": 5})
        status, _, _ = self._request(
            "POST", "/api/set-nice", body=payload,
            headers={
                "Content-Type": "application/json",
                "Origin": "https://evil.example",
                "X-CSRF-Token": token,
            },
        )
        self.assertEqual(status, 403)

        status, _, _ = self._request(
            "OPTIONS", "/api/set-nice",
            headers={"Origin": "https://evil.example"},
        )
        self.assertEqual(status, 403)

    def test_body_size_and_type_validation(self):
        token = self._get_csrf()
        headers = {
            "Content-Type": "application/json",
            "X-CSRF-Token": token,
            "Origin": f"http://127.0.0.1:{self.port}",
        }

        # Oversized payload
        big = "x" * (web_server.MAX_REQUEST_BODY_BYTES + 10)
        status, _, _ = self._request("POST", "/api/set-nice", body=big, headers=headers)
        self.assertEqual(status, 413)

        # Invalid JSON and invalid field types (including bool trap!)
        for bad_body in [
            "{not json",
            "[]",
            json.dumps({"pid": "100", "nice": 5}),
            json.dumps({"pid": True, "nice": 5}),
            json.dumps({"pid": 100, "nice": 5.5}),
            json.dumps({"pid": 1, "nice": 5}),
            json.dumps({"pid": 100, "nice": 25}),
            json.dumps({"pid": 100, "nice": -25}),
        ]:
            with self.subTest(bad_body=bad_body):
                status, _, _ = self._request("POST", "/api/set-nice", body=bad_body, headers=headers)
                self.assertEqual(status, 400)

    def test_valid_live_set_nice_or_explicit_simulation(self):
        token = self._get_csrf()
        headers = {
            "Content-Type": "application/json",
            "X-CSRF-Token": token,
            "Origin": f"http://127.0.0.1:{self.port}",
        }
        proc = subprocess.Popen(["sleep", "30"])
        time.sleep(0.1)
        try:
            payload = json.dumps({"pid": proc.pid, "nice": 5})
            status, _, body = self._request("POST", "/api/set-nice", body=payload, headers=headers)
            data = json.loads(body)
            self.assertEqual(status, 200, data)
            self.assertTrue(data["success"])
            self.assertIn(data["mode"], ("live", "simulated"))
        finally:
            proc.terminate()
            proc.wait()

    def test_simulated_mode_is_explicit_when_governor_missing(self):
        fd, empty_act = tempfile.mkstemp(suffix=".jsonl")
        os.close(fd)
        sim_httpd = web_server.DevGovernorServer(
            ("127.0.0.1", 0),
            web_server.DevGovernorHandler,
            actions_file=empty_act,
            governor_bin="/nonexistent/governor",
        )
        sim_port = sim_httpd.server_address[1]
        t = threading.Thread(target=sim_httpd.serve_forever, daemon=True)
        t.start()
        try:
            conn = http.client.HTTPConnection("127.0.0.1", sim_port, timeout=5)
            conn.request("GET", "/api/status")
            r = conn.getresponse()
            st = json.loads(r.read().decode("utf-8"))
            self.assertEqual(st["mode"], "simulated")
            conn.request(
                "POST", "/api/set-nice",
                body=json.dumps({"pid": 12345, "nice": 5}),
                headers={
                    "Content-Type": "application/json",
                    "X-CSRF-Token": st["csrf_token"],
                },
            )
            r2 = conn.getresponse()
            d2 = json.loads(r2.read().decode("utf-8"))
            self.assertEqual(r2.status, 200)
            self.assertEqual(d2["mode"], "simulated")
            self.assertIn("SIMULATED", d2["message"])
            conn.close()
        finally:
            sim_httpd.shutdown()
            sim_httpd.server_close()
            t.join(timeout=3)
            if os.path.exists(empty_act):
                os.remove(empty_act)

    def test_sse_stream_blocks_foreign_origin(self):
        status, _, _ = self._request(
            "GET", "/api/stream?max_events=1",
            headers={"Origin": "https://evil.example"},
        )
        self.assertEqual(status, 403)

    def test_sse_stream_emits_initial_and_updated_snapshot(self):
        fd_proc, proc_path = tempfile.mkstemp(suffix=".json", prefix="sse_proc_")
        os.close(fd_proc)
        fd_act, act_path = tempfile.mkstemp(suffix=".jsonl", prefix="sse_act_")
        os.close(fd_act)

        def write_snap(proc_count):
            snap = {
                "schema_version": 1,
                "timestamp": "2027-01-02T00:00:00Z",
                "sampling_interval_seconds": 1.0,
                "process_count": proc_count,
                "processes": [
                    {
                        "pid": 100 + i, "ppid": 1, "name": f"worker{i}",
                        "state": "S", "cpu_percent": 1.0, "memory_mb": 10.0,
                        "nice_value": 0, "workload_category": "development_server",
                    }
                    for i in range(proc_count)
                ],
            }
            tmp = proc_path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(snap, f)
            os.replace(tmp, proc_path)

        write_snap(1)
        sse_httpd = web_server.DevGovernorServer(
            ("127.0.0.1", 0),
            web_server.DevGovernorHandler,
            processes_file=proc_path,
            actions_file=act_path,
        )
        sse_port = sse_httpd.server_address[1]
        t = threading.Thread(target=sse_httpd.serve_forever, daemon=True)
        t.start()
        try:
            conn = http.client.HTTPConnection("127.0.0.1", sse_port, timeout=5)
            conn.request("GET", "/api/stream?max_events=2")
            resp = conn.getresponse()
            self.assertEqual(resp.status, 200)
            self.assertIn("text/event-stream", resp.getheader("Content-Type", ""))

            # Read first SSE snapshot
            events = []

            def read_one():
                data_line = None
                while True:
                    line = resp.fp.readline().decode("utf-8")
                    if not line:
                        return None
                    line = line.strip()
                    if line.startswith("data: "):
                        data_line = json.loads(line[6:])
                    elif line == "" and data_line is not None:
                        return data_line

            events.append(read_one())
            # Trigger atomic snapshot update with 2 processes
            time.sleep(0.05)
            write_snap(2)
            events.append(read_one())
            conn.close()

            self.assertEqual(len(events), 2)
            self.assertEqual(events[0]["processes"]["process_count"], 1)
            self.assertEqual(events[0]["processes"]["_source"], "live")
            self.assertEqual(events[1]["processes"]["process_count"], 2)
        finally:
            sse_httpd.shutdown()
            sse_httpd.server_close()
            t.join(timeout=3)
            for p in (proc_path, proc_path + ".tmp", act_path):
                if os.path.exists(p):
                    os.remove(p)


if __name__ == "__main__":
    unittest.main(verbosity=2)
