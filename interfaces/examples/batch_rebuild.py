"""
GoDOCXEDIT safe batch rebuild example (Python).
Demonstrates invoking GoDOCXEDIT.exe headlessly (info -> audit -> batch)
strictly into a separate output directory without modifying original source files.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Tuple


def run_cli(exe_path: str, cli_args: List[str], report_path: Path) -> Tuple[int, Dict[str, Any]]:
    cmd = [exe_path, *cli_args, "--json", "--report", str(report_path)]
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    data: Dict[str, Any] = {}
    if report_path.is_file():
        data = json.loads(report_path.read_text(encoding="utf-8"))
    return proc.returncode, data


def main() -> int:
    parser = argparse.ArgumentParser(description="Safe batch rebuild example using GoDOCXEDIT.exe")
    parser.add_argument("--exe", required=True, help="Path to GoDOCXEDIT.exe")
    parser.add_argument("--source", required=True, help="Source folder to audit and rebuild")
    parser.add_argument("--output", required=True, help="Separate destination folder outside --source")
    parser.add_argument("--format", choices=["docx", "odt", "rtf", "html", "md", "txt"], default="docx")
    parser.add_argument("--cjk-font", default="Microsoft JhengHei", help="Optional SAFE_FONTS CJK override")
    parser.add_argument("--latin-font", default="Calibri", help="Optional SAFE_FONTS Latin override")
    parser.add_argument("--extensions", default=None, help="Optional comma-separated extension filter")
    args = parser.parse_args()

    with tempfile.TemporaryDirectory(prefix="godocxedit_example_") as tmpdir:
        rep_dir = Path(tmpdir)

        code, info_data = run_cli(args.exe, ["info"], rep_dir / "info.json")
        if code != 0:
            print(f"[ERROR] info failed (exit={code}): {info_data}")
            return code
        print(f"[1/3] {info_data['app']} v{info_data['version']} ({info_data['license']})")

        audit_args = ["audit", args.source]
        if args.extensions:
            audit_args.extend(["--extensions", args.extensions])
        code, audit_data = run_cli(args.exe, audit_args, rep_dir / "audit.json")
        if code != 0:
            print(f"[ERROR] audit failed (exit={code}): {audit_data}")
            return code
        print(f"[2/3] Audit summary: {json.dumps(audit_data['summary'], ensure_ascii=False)}")

        batch_args = ["batch", args.source, "--output", args.output, "--format", args.format]
        if args.cjk_font:
            batch_args.extend(["--cjk-font", args.cjk_font])
        if args.latin_font:
            batch_args.extend(["--latin-font", args.latin_font])
        if args.extensions:
            batch_args.extend(["--extensions", args.extensions])
        code, batch_data = run_cli(args.exe, batch_args, rep_dir / "batch.json")
        print(f"[3/3] Batch summary (exit={code}): {json.dumps(batch_data.get('summary', {}), ensure_ascii=False)}")
        return code


if __name__ == "__main__":
    sys.exit(main())
