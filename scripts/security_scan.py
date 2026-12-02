#!/usr/bin/env python3
"""Collect report-only Trivy vulnerability reports and image SBOMs.

Uses the standard library and an already-installed, explicitly versioned Trivy.
All targets are attempted so a failing target does not hide the other reports.
Vulnerability findings do not fail the command; incomplete scans still do.
"""

import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import quote

POLICY = "trivy-report-only-v1"
SEVERITIES = ("UNKNOWN", "LOW", "MEDIUM", "HIGH", "CRITICAL")


def command(arguments):
    result = subprocess.run(arguments, capture_output=True, text=True, timeout=660, check=False)
    if result.returncode:
        raise RuntimeError(f"{arguments[1]} failed (exit {result.returncode}): {result.stderr.strip()[-2000:]}")
    return result.stdout


def findings(report):
    if not isinstance(report, dict) or report.get("SchemaVersion") != 2 or not report.get("ArtifactType"):
        raise ValueError("Missing or unsupported Trivy report metadata")
    results = report.get("Results") or []
    if not isinstance(results, list):
        raise ValueError("Invalid Trivy Results field")
    counts = dict.fromkeys(SEVERITIES, 0)
    for result in results:
        for vulnerability in result.get("Vulnerabilities") or []:
            severity = vulnerability.get("Severity", "UNKNOWN")
            if severity not in counts:
                raise ValueError(f"Unexpected vulnerability severity: {severity}")
            counts[severity] += 1
    return counts


def markdown_cell(value):
    return str(value or "-").replace("\\", "\\\\").replace("|", "\\|").replace("\r", " ").replace("\n", " ")


def finding_details(report):
    rows = []
    for result in report.get("Results") or []:
        for vulnerability in result.get("Vulnerabilities") or []:
            if vulnerability.get("Severity") not in ("HIGH", "CRITICAL"):
                continue
            identifier = vulnerability.get("VulnerabilityID", "Unknown")
            advisory = vulnerability.get("PrimaryURL") or ""
            if not advisory and re.fullmatch(r"CVE-\d{4}-\d{4,}", identifier):
                advisory = f"https://nvd.nist.gov/vuln/detail/{identifier}"
            link = markdown_cell(identifier)
            if advisory.startswith(("https://", "http://")):
                link = f"[{link}]({quote(advisory, safe=':/?&=%#')})"
            cells = [markdown_cell(vulnerability["Severity"]), link,
                     markdown_cell(vulnerability.get("PkgName")),
                     markdown_cell(vulnerability.get("InstalledVersion")),
                     markdown_cell(vulnerability.get("FixedVersion") or "No fix listed"),
                     markdown_cell(vulnerability.get("Title"))]
            rows.append("| " + " | ".join(cells) + " |")
    if not rows:
        return []
    return ["| Severity | CVE / advisory | Package | Installed | Fixed version(s) | Issue |",
            "| --- | --- | --- | --- | --- | --- |", *rows]


def scan(args):
    output = Path(args.output)
    output.mkdir(parents=True, exist_ok=True)
    summary = {"policy": POLICY, "trivyVersion": args.version, "completed": False, "passed": False, "targets": [], "errors": []}
    details = []
    try:
        version_output = command([args.trivy, "--version"])
        match = re.search(r"^Version:\s*(\S+)", version_output, re.MULTILINE)
        if not match or match.group(1) != args.version:
            raise ValueError(f"Expected Trivy {args.version}; installed version does not match")
        (output / "trivy-version.txt").write_text(version_output)
    except (OSError, RuntimeError, ValueError, subprocess.TimeoutExpired) as failure:
        summary["errors"].append(str(failure))

    targets = [("repository", "fs", ".")] if args.repository else []
    for image in args.image:
        name, separator, reference = image.partition("=")
        if not separator or not re.fullmatch(r"[a-z][a-z0-9_-]*", name) or not reference:
            raise ValueError("Images must use NAME=REFERENCE, for example backend=app:tag")
        targets.append((name, "image", reference))
    if len({name for name, _, _ in targets}) != len(targets):
        raise ValueError("Target names must be unique")
    if not targets:
        raise ValueError("Select --repository and/or at least one --image")

    if not summary["errors"]:
        for name, kind, reference in targets:
            entry = {"name": name, "kind": kind, "reference": reference, "completed": False, "passed": False}
            summary["targets"].append(entry)
            report_path = output / f"{name}.json"
            # Never accept stale output from an earlier invocation.
            report_path.unlink(missing_ok=True)
            try:
                arguments = [args.trivy, kind, "--scanners", "vuln", "--format", "json",
                             "--output", str(report_path), "--exit-code", "0", "--timeout", "10m",
                             "--severity", ",".join(SEVERITIES), "--ignore-unfixed=false", "--list-all-pkgs"]
                if kind == "fs":
                    arguments += ["--include-dev-deps"]
                    for directory in (".git", ".tmp", "artifacts", "frontend/node_modules", "frontend/dist", "backend/target"):
                        arguments += ["--skip-dirs", directory]
                else:
                    arguments += ["--image-src", args.image_source]
                command([*arguments, reference])
                report = json.loads(report_path.read_text())
                counts = findings(report)
                entry["vulnerabilities"] = counts
                rows = finding_details(report)
                if rows:
                    details += [f"### {name}: High/Critical findings", "", *rows, ""]
                if kind == "image":
                    sbom = output / f"{name}.cyclonedx.json"
                    sbom.unlink(missing_ok=True)
                    command([args.trivy, "convert", "--format", "cyclonedx", "--output", str(sbom), str(report_path)])
                    if json.loads(sbom.read_text()).get("bomFormat") != "CycloneDX":
                        raise ValueError("Missing or invalid CycloneDX SBOM")
                entry["completed"] = True
                # Keep the finding status truthful even though it does not block release.
                entry["passed"] = not (counts["HIGH"] or counts["CRITICAL"])
            except (OSError, RuntimeError, ValueError, subprocess.TimeoutExpired) as failure:
                entry["error"] = str(failure)

    summary["completed"] = not summary["errors"] and bool(summary["targets"]) and all(t["completed"] for t in summary["targets"])
    summary["passed"] = summary["completed"] and all(t["passed"] for t in summary["targets"])
    (output / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    lines = ["## Trivy security report", "", "Policy: Report only. Vulnerability findings, including unfixed High/Critical findings, do not block release.", "",
             "| Target | High | Critical | Result |", "| --- | ---: | ---: | --- |"]
    for target in summary["targets"]:
        counts = target.get("vulnerabilities", {})
        result = "SCAN ERROR" if "error" in target else "PASS" if target["passed"] else "FINDINGS"
        lines.append(f"| {target['name']} | {counts.get('HIGH', '-')} | {counts.get('CRITICAL', '-')} | {result} |")
        if "error" in target:
            print(f"{target['name']}: {target['error']}", file=sys.stderr)
    for error in summary["errors"]:
        print(error, file=sys.stderr)
    result = "REPORT COMPLETE" if summary["completed"] else "SCAN ERROR"
    lines += ["", "Overall: " + result, ""]
    lines += details
    markdown = "\n".join(lines)
    (output / "summary.md").write_text(markdown)
    print(markdown)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as handle:
            handle.write(markdown + "\n")
    return 0 if summary["completed"] else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repository", action="store_true")
    parser.add_argument("--image", action="append", default=[])
    parser.add_argument("--image-source", choices=("docker", "remote"), default="docker")
    parser.add_argument("--version", required=True, help="Exact expected Trivy binary version, without v")
    parser.add_argument("--trivy", default="trivy")
    parser.add_argument("--output", default="artifacts/security")
    args = parser.parse_args()
    try:
        return scan(args)
    except ValueError as failure:
        parser.error(str(failure))


if __name__ == "__main__":
    sys.exit(main())
