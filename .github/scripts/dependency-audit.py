#!/usr/bin/env python3
"""Apply the release dependency policy to npm and pip-audit JSON reports."""

import argparse
import datetime
import json
import re
import sys
from pathlib import Path

try:
    from packaging.markers import Marker
    from packaging.version import Version
except ImportError:
    Marker = Version = None

ROOT = Path(__file__).resolve().parents[2]
SEVERITIES = {"info", "low", "moderate", "medium", "high", "critical", "unknown"}
BLOCKING = {"high", "critical", "unknown"}


def required_text(value):
    if not isinstance(value, str) or not value.strip() or any(c in value for c in "\t\r\n*"):
        raise ValueError("expected a non-empty exact value")
    return value


def load_allowlist(path, today=None):
    today = today or datetime.datetime.now(datetime.timezone.utc).date()
    entries = json.loads(path.read_text())
    if not isinstance(entries, list):
        raise ValueError("allowlist must be a list")
    accepted = set()
    for entry in entries:
        if not isinstance(entry, dict) or set(entry) != {
            "ecosystem", "package", "version", "advisory", "reason", "jira", "expires",
        }:
            raise ValueError("allowlist entry has missing or unsupported fields")
        for value in entry.values():
            required_text(value)
        if entry["ecosystem"] not in {"npm", "pip"} or not re.fullmatch(r"SPEED-\d+", entry["jira"]):
            raise ValueError("allowlist entry needs a supported ecosystem and Jira reference")
        if datetime.date.fromisoformat(entry["expires"]) <= today:
            raise ValueError("expired dependency acceptance; remove or review it")
        key = tuple(entry[field] for field in ("ecosystem", "package", "version", "advisory"))
        if key in accepted:
            raise ValueError("duplicate dependency acceptance")
        accepted.add(key)
    return accepted


def npm_findings(report, lock):
    if report.get("error") or report.get("auditReportVersion") != 2:
        raise ValueError("npm audit failed or returned an unsupported report")
    vulnerabilities = report["vulnerabilities"]
    if not isinstance(vulnerabilities, dict) or not isinstance(lock["packages"], dict):
        raise ValueError("invalid npm report or lockfile")
    dependencies = report.get("metadata", {}).get("dependencies", {})
    total = dependencies.get("total") if isinstance(dependencies, dict) else None
    if type(total) is not int or total != sum(name != "" for name in lock["packages"]):
        raise ValueError("npm dependency total does not match the lockfile")
    if report["metadata"]["vulnerabilities"]["total"] != len(vulnerabilities):
        raise ValueError("incomplete npm vulnerability report")
    # Every reference component must reach an advisory, even if another
    # unrelated component has already supplied findings.
    for name in vulnerabilities:
        pending, seen, has_advisory = [name], set(), False
        while pending:
            current = pending.pop()
            if current in seen:
                continue
            seen.add(current)
            if current not in vulnerabilities:
                raise ValueError("npm report has an unresolved transitive finding")
            via_items = vulnerabilities[current]["via"]
            if not isinstance(via_items, list):
                raise ValueError("invalid npm advisory references")
            for via in via_items:
                if isinstance(via, str):
                    pending.append(via)
                else:
                    has_advisory = True
        if not has_advisory:
            raise ValueError("npm reference component lacks advisory details")
    findings = set()
    for name, item in vulnerabilities.items():
        required_text(name)
        if not isinstance(item["via"], list) or not item["via"] or not item["nodes"]:
            raise ValueError("npm finding lacks advisory or installed package information")
        for via in item["via"]:
            if isinstance(via, str):
                if via not in vulnerabilities:
                    raise ValueError("npm report has an unresolved transitive finding")
                continue  # The referenced package supplies the actual advisory.
            advisory = required_text(via["url"])
            ghsa = re.search(
                r"/(GHSA-[A-Za-z0-9]{4}(?:-[A-Za-z0-9]{4}){2})(?:[/?#]|$)",
                advisory,
            )
            aliases = set()
            cve = via.get("cve")
            if isinstance(cve, str) and re.fullmatch(r"CVE-\d{4}-\d{4,}", cve):
                aliases.add(cve)
            if ghsa:
                aliases.add(ghsa.group(1))
            aliases.discard(advisory)
            severity = via.get("severity", "unknown")
            if severity not in SEVERITIES:
                severity = "unknown"
            for node in item["nodes"]:
                version = required_text(lock["packages"][node]["version"])
                findings.add(("npm", name, version, advisory, severity, tuple(sorted(aliases))))
    if vulnerabilities and not findings:
        raise ValueError("npm reported vulnerabilities without advisory details")
    return findings


def normalized_name(name):
    return re.sub(r"[-_.]+", "-", name).lower()


def requirement_names(path, active=None):
    active = set() if active is None else active
    path = path.resolve()
    if path in active:
        raise ValueError(f"circular requirements include: {path}")
    active.add(path)
    try:
        names = {}
        for raw_line in path.read_text().splitlines():
            line = raw_line.split(" #", 1)[0].strip()
            line = line.rstrip("\\").rstrip()
            line = re.sub(r"(?<!\S)--hash(?:=|\s+)\S+", "", line).strip()
            if not line or line.startswith("#"):
                continue
            include = re.fullmatch(r"(?:-r\s*|--requirement(?:\s+|=))(.+)", line)
            if include:
                for name, pins in requirement_names(path.parent / include.group(1).strip(), active).items():
                    names.setdefault(name, set()).update(pins)
                continue
            if re.fullmatch(r"(?:-c\s*|--constraint(?:\s+|=)).+", line):
                continue
            if (re.match(r"(?:git\+|https?://|file:|\.{1,2}/|/|(?:-e|--editable)(?:\s|=))", line)
                    or re.search(r"\.(?:whl|zip|tar\.gz)$", line)
                    or (path.parent / line).exists()):
                raise ValueError(f"URL, VCS, and path requirements need explicit support in the gate: {line}")
            match = re.match(r"([A-Za-z0-9][A-Za-z0-9._-]*)", line)
            if not match:
                raise ValueError(f"unsupported requirement in {path}: {line}")
            spec = line[match.end():].strip()
            if spec.startswith("["):
                extras = re.match(r"\x5b[^\x5d]+\x5d", spec)
                if not extras:
                    raise ValueError(f"unsupported requirement in {path}: {line}")
                spec = spec[extras.end():].strip()
            if "@" in spec or "/" in spec or "\\" in spec:
                raise ValueError(f"URL, VCS, and path requirements need explicit support in the gate: {line}")
            spec, separator, marker = spec.partition(";")
            if separator and Marker is not None and not Marker(marker.strip()).evaluate():
                continue
            spec = spec.strip()
            if spec and spec[0] not in "<>=!~":
                raise ValueError(f"unsupported requirement in {path}: {line}")
            pin = re.fullmatch(r"==\s*([^\s,;]+)", spec)
            name = normalized_name(match.group(1))
            names.setdefault(name, set())
            if pin and not pin.group(1).endswith(".*"):
                names[name].add(pin.group(1))
        return names
    finally:
        active.remove(path)


def pip_findings(report, requirements):
    if not isinstance(report, dict) or not isinstance(report.get("dependencies"), list):
        raise ValueError("invalid pip-audit report")
    audited = {}
    findings = set()
    for dependency in report["dependencies"]:
        if dependency.get("skip_reason"):
            raise ValueError("pip-audit skipped a dependency; audit coverage is incomplete")
        name = required_text(dependency["name"])
        version = required_text(dependency["version"])
        audited.setdefault(normalized_name(name), set()).add(version)
        if not isinstance(dependency["vulns"], list):
            raise ValueError("invalid pip-audit vulnerability list")
        for vulnerability in dependency["vulns"]:
            # pip-audit's JSON has no dependable severity field. Unknown risk
            # blocks until fixed or explicitly accepted at this exact version.
            advisory = required_text(vulnerability["id"])
            if not isinstance(vulnerability["aliases"], list):
                raise ValueError("invalid pip-audit vulnerability aliases")
            aliases = {required_text(alias) for alias in vulnerability["aliases"]}
            aliases.discard(advisory)
            findings.add(("pip", name, version, advisory, "unknown", tuple(sorted(aliases))))
    if not report["dependencies"]:
        raise ValueError("pip-audit reported no audited dependencies")
    expected = requirement_names(requirements)
    missing = expected.keys() - audited.keys()
    if missing:
        raise ValueError("pip-audit omitted requirements: " + ", ".join(sorted(missing)))
    for name, pins in expected.items():
        for pin in pins:
            expected_version = Version(pin) if Version is not None else pin
            for reported in audited[name]:
                reported_version = Version(reported) if Version is not None else reported
                if reported_version != expected_version:
                    raise ValueError(f"pip-audit version mismatch for {name}: required {pin}, reported {reported}")
    return findings


def accepted_findings(findings, entries):
    accepted = set()
    for entry in entries:
        scope, identifier = entry[:3], entry[3]
        primary = {finding for finding in findings
                   if finding[:3] == scope and finding[3] == identifier}
        matches = primary or {finding for finding in findings
                              if finding[:3] == scope and identifier in finding[5]}
        if len(matches) > 1:
            raise ValueError(f"ambiguous dependency acceptance {entry}; use each advisory's primary id")
        accepted.update(matches)
    return accepted


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ecosystem", choices=("npm", "pip"))
    parser.add_argument("report", type=Path)
    parser.add_argument("--scan-status", type=int, required=True)
    parser.add_argument("--allowlist", type=Path, default=ROOT / ".github/dependency-audit-allowlist.json")
    parser.add_argument("--lockfile", type=Path, default=ROOT / "frontend/package-lock.json")
    parser.add_argument("--requirements", type=Path, default=ROOT / "backend/requirements.txt")
    args = parser.parse_args()
    try:
        entries = load_allowlist(args.allowlist)
        if args.scan_status not in {0, 1}:
            raise ValueError("dependency scanner did not complete")
        report = json.loads(args.report.read_text())
        findings = (npm_findings(report, json.loads(args.lockfile.read_text()))
                    if args.ecosystem == "npm" else pip_findings(report, args.requirements))
        if args.scan_status == 1 and not findings:
            raise ValueError("scanner failed without reporting findings")
        accepted = accepted_findings(findings, entries)
        rows = ["Ecosystem\tPackage\tVersion\tAdvisory\tSeverity\tAliases\tDecision"]
        blocked = 0
        allowed = 0
        for finding in sorted(findings):
            ecosystem, package, version, advisory, severity, aliases = finding
            if finding in accepted:
                decision = "accepted"
                allowed += 1
            elif severity in BLOCKING:
                decision = "block"
                blocked += 1
                print("BLOCK: " + " ".join(finding[:5])
                      + (" aliases: " + ", ".join(aliases) if aliases else ""))
            else:
                decision = "report"
            rows.append("\t".join((*finding[:5], ", ".join(aliases), decision)))
        args.report.with_suffix(".tsv").write_text("\n".join(rows) + "\n")
        print(f"Dependency gate: {blocked} blocking, {allowed} accepted, {len(findings)} total findings.")
        return 1 if blocked else 0
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
        print(f"DEPENDENCY_AUDIT_ERROR: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
