#!/usr/bin/env python3
"""
============================================================================
DevGovernor — Hardened Local Web Dashboard Server
============================================================================
Zero-dependency HTTP server using Python standard library (ThreadingHTTPServer).
Serves:
  1. Static Web Dashboard (HTML/CSS/JS) from web/ directory (no dir listing)
  2. REST API endpoints:
     - GET  /api/processes  -> returns data/processes.json (or sample fallback)
     - GET  /api/actions    -> returns data/actions.jsonl as JSON array
     - GET  /api/status     -> returns server status and session CSRF token
     - POST /api/set-nice   -> executes ./module2_governor/governor set-nice
                               (requires same-origin + X-CSRF-Token header)

Security defaults:
  - Binds to 127.0.0.1 by default (opt-in --allow-remote for LAN exposure).
  - No wildcard CORS (Access-Control-Allow-Origin: * removed).
  - Same-Origin validation + constant-time CSRF token check on POST /api/*.
  - Content-Length cap (64 KB), strict JSON type validation, security headers.
  - Explicit mode="live" vs mode="simulated" so fallbacks are never disguised.
============================================================================
"""

import argparse
import hmac
import json
import os
import secrets
import subprocess
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
WEB_DIR = os.path.join(PROJECT_ROOT, "web")
DATA_DIR = os.path.join(PROJECT_ROOT, "data")
PROCESSES_FILE = os.path.join(DATA_DIR, "processes.json")
PROCESSES_SAMPLE = os.path.join(DATA_DIR, "processes.sample.json")
ACTIONS_FILE = os.path.join(DATA_DIR, "actions.jsonl")
ACTIONS_SAMPLE = os.path.join(DATA_DIR, "actions.sample.jsonl")
GOVERNOR_BIN = os.path.join(PROJECT_ROOT, "module2_governor", "governor")

MAX_REQUEST_BODY_BYTES = 64 * 1024  # 64 KB hard limit


class DevGovernorServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True

    def __init__(self, server_address, handler_class, csrf_token=None,
                 processes_file=None, actions_file=None, governor_bin=None):
        self.csrf_token = csrf_token or secrets.token_urlsafe(32)
        self.processes_file = processes_file or PROCESSES_FILE
        self.actions_file = actions_file or ACTIONS_FILE
        self.governor_bin = governor_bin or GOVERNOR_BIN
        self.stop_event = threading.Event()
        super().__init__(server_address, handler_class)

    def shutdown(self):
        self.stop_event.set()
        super().shutdown()


class DevGovernorHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=WEB_DIR, **kwargs)

    def end_headers(self):
        # Strict security headers; no wildcard CORS and no unsafe-inline scripts.
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; script-src 'self'; "
            "style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
            "connect-src 'self'; frame-ancestors 'none'",
        )
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        super().end_headers()

    def list_directory(self, path):
        """Disable directory browsing for static file handler."""
        self.send_json_error(403, "Directory listing is disabled")
        return None

    def _is_same_origin(self):
        """Verify Origin header (when supplied) matches request Host."""
        origin = self.headers.get("Origin")
        if not origin:
            return True
        parsed_origin = urlparse(origin)
        if parsed_origin.scheme not in ("http", "https"):
            return False
        host_header = (self.headers.get("Host") or "").lower().strip()
        origin_netloc = (parsed_origin.netloc or "").lower().strip()
        if not host_header or not origin_netloc:
            return False
        return origin_netloc == host_header

    def _verify_csrf_and_origin(self):
        if not self._is_same_origin():
            self.send_json_error(403, "Cross-origin request blocked")
            return False

        token = self.headers.get("X-CSRF-Token", "")
        expected = getattr(self.server, "csrf_token", "")
        if not token or not expected or not hmac.compare_digest(token, expected):
            self.send_json_error(403, "Missing or invalid X-CSRF-Token")
            return False

        return True

    def _write_json(self, status_code, obj):
        payload = json.dumps(obj).encode("utf-8")
        try:
            self.send_response(status_code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def send_json_error(self, code, message):
        self._write_json(code, {"error": message, "code": code})

    def do_OPTIONS(self):
        # Cross-origin preflight requests are rejected; same-origin does not need CORS.
        if not self._is_same_origin():
            self.send_json_error(403, "Cross-origin preflight blocked")
            return
        self.send_response(204)
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)

        if parsed.path == "/api/processes":
            self.handle_get_processes()
        elif parsed.path == "/api/actions":
            self.handle_get_actions()
        elif parsed.path == "/api/status":
            self.handle_get_status()
        elif parsed.path == "/api/stream":
            self.handle_get_stream(parse_qs(parsed.query))
        elif parsed.path in ("/", "/index.html"):
            self.path = "/index.html"
            super().do_GET()
        else:
            super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/set-nice":
            if not self._verify_csrf_and_origin():
                return
            self.handle_post_set_nice()
        else:
            self.send_json_error(404, "Endpoint not found")

    def _read_processes_payload(self):
        proc_file = self.server.processes_file
        use_live = os.path.exists(proc_file) and os.path.getsize(proc_file) > 0
        target = proc_file if use_live else PROCESSES_SAMPLE
        with open(target, "r", encoding="utf-8") as f:
            data = json.load(f)
        data["_source"] = "live" if use_live else "sample"
        data["_file"] = os.path.basename(target)
        return data

    def _read_actions_payload(self):
        act_file = self.server.actions_file
        use_live = os.path.exists(act_file)
        target = act_file if use_live else ACTIONS_SAMPLE
        records = []
        if os.path.exists(target):
            with open(target, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if line:
                        try:
                            rec = json.loads(line)
                            if isinstance(rec, dict):
                                records.append(rec)
                        except json.JSONDecodeError:
                            continue
        return {
            "count": len(records),
            "source": "live" if use_live else "sample",
            "actions": records[-50:],
        }

    def _file_signature(self, path):
        try:
            st = os.stat(path)
            return (st.st_mtime_ns, st.st_size)
        except OSError:
            return None

    def handle_get_processes(self):
        try:
            self._write_json(200, self._read_processes_payload())
        except Exception as e:
            self.send_json_error(500, f"Error reading processes: {e}")

    def handle_get_actions(self):
        try:
            self._write_json(200, self._read_actions_payload())
        except Exception as e:
            self.send_json_error(500, f"Error reading actions: {e}")

    def handle_get_stream(self, query_params):
        """Stream live process & action snapshots via Server-Sent Events (SSE)."""
        if not self._is_same_origin():
            self.send_json_error(403, "Cross-origin stream blocked")
            return

        max_events = None
        if "max_events" in query_params:
            try:
                val = int(query_params["max_events"][0])
                if val > 0:
                    max_events = val
            except (ValueError, IndexError):
                return self.send_json_error(400, "Invalid max_events parameter")

        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Connection", "keep-alive")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()

        def write_raw(chunk):
            self.wfile.write(chunk.encode("utf-8"))
            self.wfile.flush()

        last_sig = None
        events_sent = 0
        last_keepalive = time.monotonic()

        try:
            while not self.server.stop_event.is_set():
                sig = (
                    self._file_signature(self.server.processes_file),
                    self._file_signature(self.server.actions_file),
                )
                if events_sent == 0 or sig != last_sig:
                    try:
                        payload = {
                            "processes": self._read_processes_payload(),
                            "actions": self._read_actions_payload()["actions"],
                        }
                    except Exception:
                        payload = None

                    if payload is not None:
                        write_raw(f"event: snapshot\ndata: {json.dumps(payload)}\n\n")
                        last_sig = sig
                        events_sent += 1
                        last_keepalive = time.monotonic()
                        if max_events is not None and events_sent >= max_events:
                            break
                elif time.monotonic() - last_keepalive >= 15.0:
                    write_raw(": keepalive\n\n")
                    last_keepalive = time.monotonic()

                self.server.stop_event.wait(0.4)
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass

    def handle_get_status(self):
        proc_file = self.server.processes_file
        act_file = self.server.actions_file
        gov_bin = self.server.governor_bin
        can_govern_live = os.path.exists(gov_bin) and sys.platform.startswith("linux")

        status_data = {
            "status": "online",
            "mode": "live" if can_govern_live else "simulated",
            "monitor_active": os.path.exists(proc_file) and os.path.getsize(proc_file) > 0,
            "governor_active": os.path.exists(act_file) and os.path.getsize(act_file) > 0,
            "governor_binary_compiled": os.path.exists(gov_bin),
            "platform": sys.platform,
            "project_name": "DevGovernor",
            "version": "1.0.0",
        }
        # Only expose CSRF token to same-origin (or non-browser) callers.
        if self._is_same_origin():
            status_data["csrf_token"] = self.server.csrf_token

        self._write_json(200, status_data)

    def handle_post_set_nice(self):
        raw_len = self.headers.get("Content-Length")
        if raw_len is None:
            return self.send_json_error(400, "Missing Content-Length header")
        try:
            content_length = int(raw_len)
        except ValueError:
            return self.send_json_error(400, "Invalid Content-Length header")
        if content_length < 0:
            return self.send_json_error(400, "Negative Content-Length header")
        if content_length > MAX_REQUEST_BODY_BYTES:
            return self.send_json_error(
                413, f"Request body exceeds limit ({MAX_REQUEST_BODY_BYTES} bytes)"
            )

        post_data = self.rfile.read(content_length)
        try:
            body = json.loads(post_data.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as e:
            return self.send_json_error(400, f"Invalid JSON body: {e}")

        if not isinstance(body, dict):
            return self.send_json_error(400, "JSON body must be an object")

        pid = body.get("pid")
        target_nice = body.get("nice")

        if not isinstance(pid, int) or isinstance(pid, bool):
            return self.send_json_error(400, "'pid' must be an integer")
        if not isinstance(target_nice, int) or isinstance(target_nice, bool):
            return self.send_json_error(400, "'nice' must be an integer")

        if pid <= 1:
            return self.send_json_error(400, "Refused: PID <= 1 is protected (init/systemd)")
        if target_nice < -20 or target_nice > 19:
            return self.send_json_error(400, "Nice value must be in range [-20, 19]")

        gov_bin = self.server.governor_bin
        if os.path.exists(gov_bin) and sys.platform.startswith("linux"):
            cmd = [
                gov_bin, "set-nice", str(pid), str(target_nice),
                "--yes", "--history", self.server.actions_file,
            ]
            try:
                res = subprocess.run(cmd, capture_output=True, text=True, timeout=5)
            except subprocess.TimeoutExpired:
                return self.send_json_error(504, "Governor command timed out")
            success = res.returncode == 0
            msg = res.stdout.strip() if success else res.stderr.strip()
            mode = "live"
        else:
            success = True
            mode = "simulated"
            msg = (
                f"[SIMULATED — NOT APPLIED TO KERNEL] Would set PID {pid} "
                f"to nice {target_nice} (governor binary unavailable or non-Linux host)"
            )

        self._write_json(200 if success else 400, {
            "success": success,
            "mode": mode,
            "pid": pid,
            "target_nice": target_nice,
            "message": msg,
        })

    def log_message(self, format, *args):
        sys.stderr.write(f"[DevGovernor Web] {format % args}\n")


def main():
    parser = argparse.ArgumentParser(description="DevGovernor Web Dashboard Server")
    parser.add_argument("--port", type=int, default=8080, help="Port to serve on (default: 8080)")
    parser.add_argument("--host", default=None, help="Explicit host interface (default: 127.0.0.1)")
    parser.add_argument(
        "--allow-remote",
        action="store_true",
        help="Bind to 0.0.0.0 to allow LAN access (WARNING: exposes process controls)",
    )
    args = parser.parse_args()

    if args.host is not None:
        host = args.host
    elif args.allow_remote:
        host = "0.0.0.0"
    else:
        host = "127.0.0.1"

    is_loopback = host in ("127.0.0.1", "localhost", "::1")

    server_address = (host, args.port)
    httpd = DevGovernorServer(server_address, DevGovernorHandler)

    print("=" * 72)
    print("      DevGovernor — Web Analytics Dashboard Server")
    print("=" * 72)
    print(f"  * Web UI URL       : http://127.0.0.1:{args.port}/")
    print(f"  * Bound Interface  : {host}:{args.port} ({'loopback-only' if is_loopback else 'REMOTE ENABLED'})")
    print(f"  * Process API      : http://127.0.0.1:{args.port}/api/processes")
    print(f"  * Actions API      : http://127.0.0.1:{args.port}/api/actions")
    print(f"  * CSRF Protection  : enabled (per-session token via /api/status)")
    if not is_loopback:
        print("  ! WARNING          : Bound to non-loopback interface; restrict via firewall.")
    print("=" * 72)
    print("Press Ctrl+C to stop the web server.\n")

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n[DevGovernor Web] Server stopped cleanly.")
        httpd.stop_event.set()
        httpd.server_close()


if __name__ == "__main__":
    main()
