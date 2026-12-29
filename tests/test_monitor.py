#!/usr/bin/env python3
"""
============================================================================
DevGovernor — Module 1 Monitor Test Suite
============================================================================
Validates:
  1. Exact & versioned-prefix workload classification via --classify.
  2. Regression tests for historical substring collisions:
     - "bash" must NOT match "as" (build_process)
     - "systemd-journald" must NOT match "ld" (build_process)
     - "google-chrome" / "mongod" must NOT match "go" (development_server)
     - "codec" / "decode" must NOT match "code" (development_tool)
     - "clangd" is an interactive LSP tool, not a build job
  3. Live /proc telemetry fields: num_threads and starttime_ticks match
     /proc/<pid>/stat fields 20 and 22 accurately on a live process.
============================================================================
"""

import json
import os
import signal
import subprocess
import tempfile
import time
import unittest

DEVGOV_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
MONITOR_BIN = os.path.join(DEVGOV_DIR, "module1_monitor", "monitor")


def classify(name):
    res = subprocess.run(
        [MONITOR_BIN, "--classify", name],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        timeout=5,
    )
    if res.returncode != 0:
        raise AssertionError(f"--classify {name!r} failed: {res.stderr}")
    return res.stdout.strip()


class TestMonitorClassifier(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not os.path.isfile(MONITOR_BIN):
            raise unittest.SkipTest("Monitor binary not found. Run 'make' first.")

    def test_build_processes(self):
        for name in [
            "gcc", "gcc-13", "g++", "g++-13", "clang", "clang++", "clang-18",
            "cc1", "cc1plus", "as", "ld", "ld.lld", "ld.bfd",
            "make", "cmake", "ninja", "rustc", "cargo", "gradle", "mvn", "javac",
        ]:
            with self.subTest(name=name):
                self.assertEqual(classify(name), "build_process")

    def test_development_servers(self):
        for name in [
            "node", "nodejs", "python", "python3", "python3.12",
            "uvicorn", "gunicorn", "flask", "django", "ruby", "rails",
            "java", "go", "vite", "webpack",
        ]:
            with self.subTest(name=name):
                self.assertEqual(classify(name), "development_server")

    def test_development_tools(self):
        for name in [
            "code", "code-server", "code-ext-host", "code-filewatch", "code-agent",
            "cursor", "cursor-server", "copilot-agent", "copilot-runtime",
            "clangd", "nvim", "vim", "emacs", "git", "gdb", "lldb",
            "valgrind", "strace", "bash", "zsh", "fish", "sh", "tmux", "screen",
        ]:
            with self.subTest(name=name):
                self.assertEqual(classify(name), "development_tool")

    def test_background_processes(self):
        for name in [
            "systemd", "systemd-journal", "systemd-journald", "systemd-logind",
            "systemd-udevd", "cron", "crond", "rsyslogd", "dbus-daemon",
            "snapd", "sshd", "pulseaudio", "pipewire", "sleep", "wslservice",
        ]:
            with self.subTest(name=name):
                self.assertEqual(classify(name), "background_process")

    def test_no_substring_false_positives(self):
        """Regression tests for old strstr() collision bugs."""
        cases = {
            "bash": "development_tool",
            "systemd-journald": "background_process",
            "master": "system_or_unknown",
            "task": "system_or_unknown",
            "kswapd": "system_or_unknown",
            "google-chrome": "system_or_unknown",
            "mongod": "system_or_unknown",
            "codec": "system_or_unknown",
            "decode": "system_or_unknown",
            "encoder": "system_or_unknown",
            "alias": "system_or_unknown",
            "child": "system_or_unknown",
            "": "system_or_unknown",
        }
        for name, expected in cases.items():
            with self.subTest(name=name):
                self.assertEqual(classify(name), expected)

    def test_case_insensitivity(self):
        self.assertEqual(classify("GCC"), "build_process")
        self.assertEqual(classify("Python3"), "development_server")
        self.assertEqual(classify("BASH"), "development_tool")
        self.assertEqual(classify("Systemd-Journald"), "background_process")


class TestMonitorStatFields(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not os.path.isfile(MONITOR_BIN):
            raise unittest.SkipTest("Monitor binary not found. Run 'make' first.")

    def test_threads_and_starttime_match_proc_stat(self):
        """Verify num_threads (field 20) and starttime_ticks (field 22) against /proc."""
        proc = subprocess.Popen(["sleep", "30"])
        with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as tf:
            tmp_out = tf.name

        try:
            # Read ground-truth fields directly from /proc/<pid>/stat
            with open(f"/proc/{proc.pid}/stat", "r", encoding="utf-8") as f:
                stat_line = f.read()
            after_comm = stat_line[stat_line.rfind(")") + 2:].split()
            expected_threads = int(after_comm[17])     # field 20 (0-based after field 3)
            expected_starttime = int(after_comm[19])   # field 22 (0-based after field 3)

            res = subprocess.run(
                [MONITOR_BIN, "--output", tmp_out, "--oneshot"],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                timeout=10,
            )
            self.assertEqual(res.returncode, 0, res.stderr)

            with open(tmp_out, "r", encoding="utf-8") as f:
                data = json.load(f)

            matches = [p for p in data["processes"] if p["pid"] == proc.pid]
            self.assertEqual(len(matches), 1, f"PID {proc.pid} missing from snapshot")
            entry = matches[0]

            self.assertEqual(entry.get("num_threads"), expected_threads)
            self.assertEqual(entry.get("starttime_ticks"), expected_starttime)
            self.assertEqual(entry.get("workload_category"), "background_process")

            # Sanity-check any live bash / systemd-journald processes in snapshot
            for p in data["processes"]:
                if p["name"].lower() == "bash":
                    self.assertEqual(p["workload_category"], "development_tool")
                if p["name"].lower().startswith("systemd-journal"):
                    self.assertEqual(p["workload_category"], "background_process")

            # Verify Day 9 telemetry fields on our own spawned sleep process
            for key in ("voluntary_ctxt_switches", "nonvoluntary_ctxt_switches", "cgroup", "io"):
                self.assertIn(key, entry)
            self.assertIsInstance(entry["voluntary_ctxt_switches"], int)
            self.assertGreaterEqual(entry["voluntary_ctxt_switches"], 0)
            self.assertIsInstance(entry["nonvoluntary_ctxt_switches"], int)
            self.assertGreaterEqual(entry["nonvoluntary_ctxt_switches"], 0)
            if os.path.exists(f"/proc/{proc.pid}/cgroup"):
                self.assertIsInstance(entry["cgroup"], str)
            if entry["io"] is not None:
                for io_key in ("rchar", "wchar", "read_bytes", "write_bytes"):
                    self.assertIsInstance(entry["io"][io_key], int)
                    self.assertGreaterEqual(entry["io"][io_key], 0)
        finally:
            proc.terminate()
            proc.wait()
            if os.path.exists(tmp_out):
                os.remove(tmp_out)


class TestMonitorReliability(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not os.path.isfile(MONITOR_BIN):
            raise unittest.SkipTest("Monitor binary not found. Run 'make' first.")

    def test_atomic_write_leaves_no_tmp_file(self):
        with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as tf:
            tmp_out = tf.name
        try:
            res = subprocess.run(
                [MONITOR_BIN, "--output", tmp_out, "--oneshot"],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                timeout=10,
            )
            self.assertEqual(res.returncode, 0, res.stderr)
            self.assertTrue(os.path.exists(tmp_out))
            self.assertFalse(os.path.exists(tmp_out + ".tmp"))
        finally:
            for path in (tmp_out, tmp_out + ".tmp"):
                if os.path.exists(path):
                    os.remove(path)

    def test_invalid_interval_and_iterations_rejected(self):
        for flag in ("--interval", "--iterations"):
            for bad in ("0", "-3", "abc", "12xyz"):
                with self.subTest(flag=flag, bad=bad):
                    res = subprocess.run(
                        [MONITOR_BIN, flag, bad, "--oneshot"],
                        stdout=subprocess.PIPE,
                        stderr=subprocess.PIPE,
                        text=True,
                        timeout=5,
                    )
                    self.assertNotEqual(res.returncode, 0)

    def test_sigterm_exits_cleanly_without_tmp(self):
        with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as tf:
            tmp_out = tf.name
        try:
            proc = subprocess.Popen(
                [MONITOR_BIN, "--output", tmp_out, "--interval", "30"],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
            )
            time.sleep(0.3)
            proc.send_signal(signal.SIGTERM)
            stdout, stderr = proc.communicate(timeout=5)
            self.assertEqual(proc.returncode, 0, f"stderr: {stderr}")
            self.assertIn("Stopped cleanly", stdout)
            self.assertFalse(os.path.exists(tmp_out + ".tmp"))
        finally:
            for path in (tmp_out, tmp_out + ".tmp"):
                if os.path.exists(path):
                    os.remove(path)

    def test_two_iterations_valid_json(self):
        with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as tf:
            tmp_out = tf.name
        try:
            res = subprocess.run(
                [MONITOR_BIN, "--output", tmp_out, "--interval", "1", "--iterations", "2"],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                timeout=10,
            )
            self.assertEqual(res.returncode, 0, res.stderr)
            with open(tmp_out, "r", encoding="utf-8") as f:
                data = json.load(f)
            self.assertEqual(data["process_count"], len(data["processes"]))
            self.assertGreater(len(data["processes"]), 0)
            self.assertFalse(os.path.exists(tmp_out + ".tmp"))
        finally:
            for path in (tmp_out, tmp_out + ".tmp"):
                if os.path.exists(path):
                    os.remove(path)

    def test_psi_pressure_snapshot_field(self):
        """Verify pressure field matches /proc/pressure availability on this host."""
        with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as tf:
            tmp_out = tf.name
        try:
            res = subprocess.run(
                [MONITOR_BIN, "--output", tmp_out, "--oneshot"],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                timeout=10,
            )
            self.assertEqual(res.returncode, 0, res.stderr)
            with open(tmp_out, "r", encoding="utf-8") as f:
                data = json.load(f)
            self.assertIn("pressure", data)
            if os.path.exists("/proc/pressure/cpu"):
                pressure = data["pressure"]
                self.assertIsInstance(pressure, dict)
                for res_name in ("cpu", "memory", "io"):
                    self.assertIn(res_name, pressure)
                cpu_some = pressure["cpu"]["some"]
                for key in ("avg10", "avg60", "avg300", "total_us"):
                    self.assertIn(key, cpu_some)
                    self.assertGreaterEqual(cpu_some[key], 0)
            else:
                self.assertIsNone(data["pressure"])
        finally:
            for path in (tmp_out, tmp_out + ".tmp"):
                if os.path.exists(path):
                    os.remove(path)

    def test_with_pss_opt_in_flag(self):
        """Default run skips smaps_rollup (pss_mb=null); --with-pss populates it."""
        proc = subprocess.Popen(["sleep", "30"])
        with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as tf1:
            out_default = tf1.name
        with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as tf2:
            out_pss = tf2.name
        try:
            r1 = subprocess.run(
                [MONITOR_BIN, "--output", out_default, "--oneshot"],
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=10,
            )
            self.assertEqual(r1.returncode, 0, r1.stderr)
            with open(out_default, "r", encoding="utf-8") as f:
                d1 = json.load(f)
            e1 = [p for p in d1["processes"] if p["pid"] == proc.pid][0]
            self.assertIn("pss_mb", e1)
            self.assertIsNone(e1["pss_mb"])

            r2 = subprocess.run(
                [MONITOR_BIN, "--output", out_pss, "--oneshot", "--with-pss"],
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=10,
            )
            self.assertEqual(r2.returncode, 0, r2.stderr)
            with open(out_pss, "r", encoding="utf-8") as f:
                d2 = json.load(f)
            e2 = [p for p in d2["processes"] if p["pid"] == proc.pid][0]
            self.assertIn("pss_mb", e2)
            if os.path.exists(f"/proc/{proc.pid}/smaps_rollup") and e2["pss_mb"] is not None:
                self.assertGreaterEqual(e2["pss_mb"], 0.0)
                if e2["memory_mb"] is not None:
                    self.assertLessEqual(e2["pss_mb"], e2["memory_mb"] + 0.5)
        finally:
            proc.terminate()
            proc.wait()
            for path in (out_default, out_default + ".tmp", out_pss, out_pss + ".tmp"):
                if os.path.exists(path):
                    os.remove(path)


if __name__ == "__main__":
    unittest.main(verbosity=2)
