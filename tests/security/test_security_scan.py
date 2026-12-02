"""Verify report-only findings and scan failures without live vulnerability feeds."""

import argparse
from contextlib import redirect_stdout
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("security_scan", ROOT / "scripts/security_scan.py")
scanner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(scanner)


class SecurityReportTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix="fa-security-test-")
        self.addCleanup(self.directory.cleanup)
        self.output = Path(self.directory.name)
        self.args = argparse.Namespace(repository=True, image=["backend=backend:test", "frontend=frontend:test"],
                                       image_source="docker", version="0.76.2", trivy="trivy", output=str(self.output))
        self.calls = []
        self.severities = {}
        self.reports = {}
        self.fail_kind = None
        self.version = "0.76.2"

    def fake_trivy(self, arguments):
        self.calls.append(arguments)
        if arguments[1] == "--version":
            return "Version: " + self.version + "\n"
        if arguments[1] == self.fail_kind:
            raise RuntimeError("Vulnerability database unavailable")
        target = arguments[-1]
        output = Path(arguments[arguments.index("--output") + 1])
        if arguments[1] == "convert":
            output.write_text(json.dumps({"bomFormat": "CycloneDX", "components": []}))
        else:
            vulnerabilities = [{"VulnerabilityID": "CVE-TEST", "Severity": value, "FixedVersion": ""}
                               for value in self.severities.get(target, [])]
            report = self.reports.get(target, {"SchemaVersion": 2, "ArtifactType": "container_image" if arguments[1] == "image" else "filesystem",
                                               "Results": [{"Vulnerabilities": vulnerabilities}]})
            output.write_text(json.dumps(report))
        return ""

    def execute(self, step_summary=""):
        with patch.object(scanner, "command", side_effect=self.fake_trivy), patch.dict(scanner.os.environ, {"GITHUB_STEP_SUMMARY": str(step_summary)}):
            code = scanner.scan(self.args)
        return code, json.loads((self.output / "summary.json").read_text())

    def test_lower_severities_pass_and_both_image_sboms_are_retained(self):
        self.severities = {".": ["LOW", "MEDIUM"], "backend:test": ["UNKNOWN"]}
        code, summary = self.execute()
        self.assertEqual(0, code)
        self.assertTrue(summary["completed"])
        self.assertTrue(summary["passed"])
        self.assertEqual(3, len(summary["targets"]))
        self.assertTrue((self.output / "backend.cyclonedx.json").exists())
        self.assertTrue((self.output / "frontend.cyclonedx.json").exists())

    def test_cves_packages_and_fixes_appear_in_logs_and_github_summary(self):
        self.reports["."] = {"SchemaVersion": 2, "ArtifactType": "filesystem", "Results": [{"Vulnerabilities": [
            {"VulnerabilityID": "CVE-2026-65182", "Severity": "CRITICAL", "PkgName": "org.apache.tomcat.embed:tomcat-embed-core",
             "InstalledVersion": "11.0.24", "FixedVersion": "11.0.25", "Title": "Security constraint bypass",
             "PrimaryURL": "https://example.test/advisories/CVE-2026-65182"},
            {"VulnerabilityID": "CVE-2026-12345", "Severity": "HIGH", "PkgName": "example-package",
             "InstalledVersion": "1.0", "FixedVersion": "", "Title": "Issue with pipes | and\nnewlines"},
            {"VulnerabilityID": "CVE-2026-99999", "Severity": "MEDIUM", "PkgName": "lower-severity-package"},
        ]}]}
        step_summary = self.output / "github-step-summary.md"
        stdout = io.StringIO()
        with redirect_stdout(stdout):
            code, summary = self.execute(step_summary)
        self.assertEqual(0, code)
        self.assertFalse(summary["passed"])
        markdown = (self.output / "summary.md").read_text()
        self.assertIn("### repository: High/Critical findings", markdown)
        self.assertIn("[CVE-2026-65182](https://example.test/advisories/CVE-2026-65182)", markdown)
        self.assertIn("org.apache.tomcat.embed:tomcat-embed-core | 11.0.24 | 11.0.25", markdown)
        self.assertIn("[CVE-2026-12345](https://nvd.nist.gov/vuln/detail/CVE-2026-12345)", markdown)
        self.assertIn("No fix listed", markdown)
        self.assertIn("Issue with pipes \\| and newlines", markdown)
        self.assertNotIn("CVE-2026-99999", markdown)
        self.assertEqual(markdown + "\n", stdout.getvalue())
        self.assertEqual(markdown + "\n", step_summary.read_text())

    def test_unfixed_high_and_critical_findings_are_reported_without_blocking(self):
        self.severities = {".": ["HIGH"], "backend:test": ["CRITICAL"]}
        code, summary = self.execute()
        self.assertEqual(0, code)
        self.assertEqual("trivy-report-only-v1", summary["policy"])
        self.assertTrue(summary["completed"])
        self.assertFalse(summary["passed"])
        self.assertEqual(1, summary["targets"][0]["vulnerabilities"]["HIGH"])
        self.assertEqual(1, summary["targets"][1]["vulnerabilities"]["CRITICAL"])
        markdown = (self.output / "summary.md").read_text()
        self.assertIn("FINDINGS", markdown)
        self.assertIn("Overall: REPORT COMPLETE", markdown)
        self.assertNotIn("BLOCKED", markdown)
        self.assertEqual([".", "backend:test", "frontend:test"], [c[-1] for c in self.calls if c[1] in ("fs", "image")])
        self.assertTrue(summary["targets"][2]["passed"])
        self.assertTrue((self.output / "backend.cyclonedx.json").exists())
        self.assertTrue((self.output / "frontend.cyclonedx.json").exists())

    def test_scan_errors_block_and_cannot_reuse_an_old_report(self):
        self.fail_kind = "fs"
        (self.output / "repository.json").write_text('{"SchemaVersion":2,"ArtifactType":"filesystem","Results":[]}')
        code, summary = self.execute()
        self.assertEqual(1, code)
        self.assertFalse(summary["completed"])
        self.assertIn("error", summary["targets"][0])
        self.assertFalse((self.output / "repository.json").exists())
        self.assertTrue((self.output / "frontend.json").exists())

    def test_missing_sbom_fails_as_an_incomplete_report(self):
        self.fail_kind = "convert"
        code, summary = self.execute()
        self.assertEqual(1, code)
        self.assertFalse(summary["completed"])
        self.assertIn("error", summary["targets"][1])

    def test_an_unexpected_scanner_version_blocks_before_scanning(self):
        self.version = "different"
        code, summary = self.execute()
        self.assertEqual(1, code)
        self.assertFalse(summary["completed"])
        self.assertTrue(summary["errors"])
        self.assertEqual([], summary["targets"])

    def test_invalid_report_cannot_pass_as_an_empty_scan(self):
        for invalid in ({}, [], {"SchemaVersion": 2, "Results": []}):
            with self.subTest(report=invalid), self.assertRaises(ValueError):
                scanner.findings(invalid)

    def test_remote_cd_scans_preserve_immutable_digest_references(self):
        digest = "registry.example/backend@sha256:" + "a" * 64
        self.args.repository = False
        self.args.image = ["backend=" + digest]
        self.args.image_source = "remote"
        self.severities = {digest: ["HIGH", "CRITICAL"]}
        code, summary = self.execute()
        self.assertEqual(0, code)
        self.assertTrue(summary["completed"])
        self.assertFalse(summary["passed"])
        call = next(c for c in self.calls if c[1] == "image")
        self.assertEqual("remote", call[call.index("--image-src") + 1])
        self.assertEqual(digest, summary["targets"][0]["reference"])


if __name__ == "__main__":
    unittest.main()
