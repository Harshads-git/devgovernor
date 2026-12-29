#!/usr/bin/env python3
"""
============================================================================
DevGovernor — Schema & Audit Contract Validation Test Suite
============================================================================
Validates all process snapshots and governor audit records against
shared/schema.json and the actions.jsonl contract.

Uses the official `jsonschema` package when installed (required in CI via
REQUIRE_JSONSCHEMA=1) and falls back to a strict zero-dependency validator
so `make test` works offline with only the Python standard library.
============================================================================
"""

import json
import os
import re
import subprocess
import tempfile
import unittest

try:
    import jsonschema
    HAS_JSONSCHEMA = True
except ImportError:
    jsonschema = None
    HAS_JSONSCHEMA = False

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SCHEMA_PATH = os.path.join(PROJECT_ROOT, "shared", "schema.json")
PROC_SAMPLE = os.path.join(PROJECT_ROOT, "data", "processes.sample.json")
WEB_PROC_SAMPLE = os.path.join(PROJECT_ROOT, "web", "data", "processes.sample.json")
ACT_SAMPLE = os.path.join(PROJECT_ROOT, "data", "actions.sample.jsonl")
WEB_ACT_SAMPLE = os.path.join(PROJECT_ROOT, "web", "data", "actions.sample.jsonl")
MONITOR_BIN = os.path.join(PROJECT_ROOT, "module1_monitor", "monitor")
GOVERNOR_BIN = os.path.join(PROJECT_ROOT, "module2_governor", "governor")

ISO8601_UTC_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")

ALLOWED_CATEGORIES = {
    "development_tool",
    "development_server",
    "build_process",
    "background_process",
    "system_or_unknown",
}

AUDIT_REQUIRED_KEYS = {
    "timestamp",
    "pid",
    "process_name",
    "previous_nice",
    "requested_nice",
    "resulting_nice",
    "action_type",
    "status",
    "message",
}


def _is_int(val):
    return isinstance(val, int) and not isinstance(val, bool)


def _is_num(val):
    return isinstance(val, (int, float)) and not isinstance(val, bool)


def validate_snapshot_strict(data, schema):
    """Validate snapshot dict against shared/schema.json."""
    if os.environ.get("REQUIRE_JSONSCHEMA") == "1" and not HAS_JSONSCHEMA:
        raise AssertionError("REQUIRE_JSONSCHEMA=1 is set, but 'jsonschema' is not installed")

    if HAS_JSONSCHEMA:
        jsonschema.validate(instance=data, schema=schema)
        return

    # Zero-dependency fallback matching shared/schema.json constraints
    if not isinstance(data, dict):
        raise ValueError("Snapshot root must be a JSON object")
    for key in schema["required"]:
        if key not in data:
            raise ValueError(f"Missing required field: {key}")

    if not _is_int(data["schema_version"]) or data["schema_version"] != 1:
        raise ValueError("schema_version must equal integer 1")
    if not isinstance(data["timestamp"], str):
        raise ValueError("timestamp must be a string")
    if not _is_num(data["sampling_interval_seconds"]) or data["sampling_interval_seconds"] < 0:
        raise ValueError("sampling_interval_seconds must be a non-negative number")
    if not _is_int(data["process_count"]) or data["process_count"] < 0:
        raise ValueError("process_count must be a non-negative integer")
    if not isinstance(data["processes"], list):
        raise ValueError("processes must be an array")

    if "pressure" in data and data["pressure"] is not None:
        pressure = data["pressure"]
        if not isinstance(pressure, dict):
            raise ValueError("pressure must be an object or null")
        for res_name in ("cpu", "memory", "io"):
            if res_name in pressure and pressure[res_name] is not None:
                res_obj = pressure[res_name]
                if not isinstance(res_obj, dict):
                    raise ValueError(f"pressure.{res_name} must be an object or null")
                for kind in ("some", "full"):
                    if kind in res_obj and res_obj[kind] is not None:
                        m = res_obj[kind]
                        if not isinstance(m, dict):
                            raise ValueError(f"pressure.{res_name}.{kind} must be an object or null")
                        for fld in ("avg10", "avg60", "avg300"):
                            if fld not in m or not _is_num(m[fld]) or m[fld] < 0:
                                raise ValueError(f"pressure.{res_name}.{kind}.{fld} invalid")
                        if "total_us" not in m or not _is_int(m["total_us"]) or m["total_us"] < 0:
                            raise ValueError(f"pressure.{res_name}.{kind}.total_us invalid")

    proc_required = schema["properties"]["processes"]["items"]["required"]
    for idx, p in enumerate(data["processes"]):
        if not isinstance(p, dict):
            raise ValueError(f"processes[{idx}] must be an object")
        for key in proc_required:
            if key not in p:
                raise ValueError(f"processes[{idx}] missing required field: {key}")
        if not _is_int(p["pid"]) or p["pid"] < 1:
            raise ValueError(f"processes[{idx}].pid must be integer >= 1")
        if not _is_int(p["ppid"]) or p["ppid"] < 0:
            raise ValueError(f"processes[{idx}].ppid must be integer >= 0")
        if not isinstance(p["name"], str):
            raise ValueError(f"processes[{idx}].name must be string")
        if not isinstance(p["state"], str) or len(p["state"]) > 16:
            raise ValueError(f"processes[{idx}].state must be string <= 16 chars")
        if not _is_int(p["nice_value"]) or not (-20 <= p["nice_value"] <= 19):
            raise ValueError(f"processes[{idx}].nice_value out of [-20, 19]")
        if p["workload_category"] not in ALLOWED_CATEGORIES:
            raise ValueError(f"processes[{idx}].workload_category invalid: {p['workload_category']}")
        if "cpu_percent" in p and p["cpu_percent"] is not None:
            if not _is_num(p["cpu_percent"]) or p["cpu_percent"] < 0:
                raise ValueError(f"processes[{idx}].cpu_percent invalid")
        if "memory_mb" in p and p["memory_mb"] is not None:
            if not _is_num(p["memory_mb"]) or p["memory_mb"] < 0:
                raise ValueError(f"processes[{idx}].memory_mb invalid")
        if "pss_mb" in p and p["pss_mb"] is not None:
            if not _is_num(p["pss_mb"]) or p["pss_mb"] < 0:
                raise ValueError(f"processes[{idx}].pss_mb invalid")
        if "num_threads" in p and p["num_threads"] is not None:
            if not _is_int(p["num_threads"]) or p["num_threads"] < 1:
                raise ValueError(f"processes[{idx}].num_threads invalid")
        if "starttime_ticks" in p and p["starttime_ticks"] is not None:
            if not _is_int(p["starttime_ticks"]) or p["starttime_ticks"] < 0:
                raise ValueError(f"processes[{idx}].starttime_ticks invalid")
        for ctxt_key in ("voluntary_ctxt_switches", "nonvoluntary_ctxt_switches"):
            if ctxt_key in p and p[ctxt_key] is not None:
                if not _is_int(p[ctxt_key]) or p[ctxt_key] < 0:
                    raise ValueError(f"processes[{idx}].{ctxt_key} invalid")
        if "cgroup" in p and p["cgroup"] is not None and not isinstance(p["cgroup"], str):
            raise ValueError(f"processes[{idx}].cgroup must be string or null")
        if "io" in p and p["io"] is not None:
            io = p["io"]
            if not isinstance(io, dict):
                raise ValueError(f"processes[{idx}].io must be object or null")
            for io_key in ("rchar", "wchar", "read_bytes", "write_bytes"):
                if io_key not in io or not _is_int(io[io_key]) or io[io_key] < 0:
                    raise ValueError(f"processes[{idx}].io.{io_key} invalid")


def validate_audit_record(record, label):
    if not isinstance(record, dict):
        raise ValueError(f"{label}: audit record must be an object")
    missing = AUDIT_REQUIRED_KEYS - set(record.keys())
    if missing:
        raise ValueError(f"{label}: missing audit keys: {sorted(missing)}")
    if not isinstance(record["timestamp"], str) or not ISO8601_UTC_RE.match(record["timestamp"]):
        raise ValueError(f"{label}: invalid ISO-8601 UTC timestamp: {record['timestamp']!r}")
    if not _is_int(record["pid"]) or record["pid"] < 0:
        raise ValueError(f"{label}: invalid pid: {record['pid']!r}")
    for key in ("process_name", "action_type", "status", "message"):
        if not isinstance(record[key], str):
            raise ValueError(f"{label}: {key} must be string")
    for key in ("previous_nice", "requested_nice", "resulting_nice"):
        val = record[key]
        if val is not None and (not _is_int(val) or not (-20 <= val <= 19)):
            raise ValueError(f"{label}: {key} out of [-20, 19]: {val!r}")


class TestSchemaContracts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(SCHEMA_PATH, "r", encoding="utf-8") as f:
            cls.schema = json.load(f)

    def test_sample_snapshots_conform_to_schema(self):
        for path in (PROC_SAMPLE, WEB_PROC_SAMPLE):
            with self.subTest(path=path):
                with open(path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                validate_snapshot_strict(data, self.schema)
                self.assertEqual(data["process_count"], len(data["processes"]))

    def test_live_monitor_snapshot_conforms_to_schema(self):
        if not os.path.isfile(MONITOR_BIN):
            self.skipTest("Monitor binary not found. Run 'make' first.")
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
            validate_snapshot_strict(data, self.schema)
            self.assertEqual(data["process_count"], len(data["processes"]))
            self.assertRegex(data["timestamp"], ISO8601_UTC_RE)
        finally:
            if os.path.exists(tmp_out):
                os.remove(tmp_out)

    def test_sample_and_live_audit_logs_conform(self):
        for path in (ACT_SAMPLE, WEB_ACT_SAMPLE):
            with self.subTest(path=path):
                with open(path, "r", encoding="utf-8") as f:
                    for idx, line in enumerate(f, start=1):
                        if line.strip():
                            validate_audit_record(json.loads(line), f"{path}:{idx}")

        if os.path.isfile(GOVERNOR_BIN):
            fd, audit_path = tempfile.mkstemp(suffix=".jsonl", prefix="contract_act_")
            os.close(fd)
            try:
                proc = subprocess.Popen(["sleep", "20"])
                try:
                    subprocess.run(
                        [GOVERNOR_BIN, "inspect", str(proc.pid), "--history", audit_path],
                        stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True, timeout=5,
                    )
                    subprocess.run(
                        [GOVERNOR_BIN, "evaluate", str(proc.pid), "5", "--history", audit_path],
                        stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True, timeout=5,
                    )
                    subprocess.run(
                        [GOVERNOR_BIN, "recommend-all", "--input", PROC_SAMPLE, "--history", audit_path],
                        stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True, timeout=5,
                    )
                finally:
                    proc.terminate()
                    proc.wait()
                with open(audit_path, "r", encoding="utf-8") as f:
                    lines = [ln for ln in f if ln.strip()]
                self.assertGreaterEqual(len(lines), 3)
                for idx, line in enumerate(lines, start=1):
                    validate_audit_record(json.loads(line), f"live_audit:{idx}")
            finally:
                if os.path.exists(audit_path):
                    os.remove(audit_path)

    def test_validator_rejects_invalid_snapshots(self):
        exc = (jsonschema.ValidationError, ValueError) if HAS_JSONSCHEMA else (ValueError,)
        bad_cases = [
            [],
            {"schema_version": 2, "timestamp": "x", "sampling_interval_seconds": 1, "process_count": 0, "processes": []},
            {"schema_version": 1, "timestamp": "x", "sampling_interval_seconds": 1, "process_count": 1, "processes": [
                {"pid": True, "ppid": 0, "name": "a", "state": "S", "nice_value": 0, "workload_category": "build_process"}
            ]},
            {"schema_version": 1, "timestamp": "x", "sampling_interval_seconds": 1, "process_count": 1, "processes": [
                {"pid": 10, "ppid": 0, "name": "a", "state": "S", "nice_value": 25, "workload_category": "build_process"}
            ]},
            {"schema_version": 1, "timestamp": "x", "sampling_interval_seconds": 1, "process_count": 1, "processes": [
                {"pid": 10, "ppid": 0, "name": "a", "state": "S", "nice_value": 0, "workload_category": "invalid_cat"}
            ]},
        ]
        for bad in bad_cases:
            with self.subTest(bad=bad):
                with self.assertRaises(exc):
                    validate_snapshot_strict(bad, self.schema)


if __name__ == "__main__":
    unittest.main(verbosity=2)
