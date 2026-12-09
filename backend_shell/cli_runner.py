# -*- coding: utf-8 -*-
"""
GoDOCXEDIT Headless CLI Runner (cli_runner.py)
Provides a fast, zero-GUI, AI-friendly command-line interface for auditing,
converting, and batch-rebuilding legacy Office documents into
Microsoft Word and Google Docs mutually compatible files.

Subcommands:
  - info    : Print version, supported formats, and the 15 SAFE_FONTS whitelist.
  - audit   : Read-only compatibility scan of a file or directory.
  - convert : Convert and normalize a single document to a separate output path.
  - batch   : Recursively batch-rebuild documents into a separate output directory.

Safety Guardrails:
  - Never imports pywebview or launches GUI windows.
  - Strictly refuses overwriting original source files or outputting inside input_dir.
  - Automatically skips MS Office lock files (~$*) and temporary files (*.tmp).
  - Writes output files and JSON reports atomically via .tmp + os.replace().
"""

from __future__ import annotations

import argparse
import datetime
import json
import os
import re
import sys
from typing import Any, Dict, List, Optional, Sequence, Tuple

from .docx_engine import (
    export_to_html,
    export_to_markdown,
    export_to_odt_bytes,
    export_to_plain_text,
    export_to_rtf,
    import_from_html,
    import_from_markdown,
    import_from_odt_bytes,
    import_from_plain_text,
    import_from_rtf,
    load_docx_file,
    save_docx_bytes,
)
from .openxml_compat import SAFE_DRAWING_SHAPES, SAFE_FONTS, SAFE_FONTS_LOWER

APP_NAME = "GoDOCXEDIT"
APP_VERSION = "2.0.0"
APP_LICENSE = "Apache-2.0"
APP_COPYRIGHT = "Copyright 2026 GoXEDIT Project (Lung2478)"

SUPPORTED_IMPORT_EXTENSIONS = (".docx", ".odt", ".rtf", ".html", ".htm", ".txt", ".md")
SUPPORTED_EXPORT_FORMATS = ("docx", "odt", "rtf", "html", "md", "txt")
CJK_SAFE_FONTS = ("Microsoft JhengHei", "PMingLiU", "DFKai-SB")
LATIN_SAFE_FONTS = tuple(f for f in SAFE_FONTS if f not in CJK_SAFE_FONTS)
IGNORED_DIRS = frozenset({".git", "node_modules", ".venv", "venv", "dist", "build", "__pycache__"})

CLI_SUBCOMMANDS = frozenset({"info", "audit", "convert", "batch"})
CLI_TOP_FLAGS = frozenset({"-h", "--help", "-v", "--version"})


class NonOverwriteError(ValueError):
    """Raised when an output path would overwrite or reside inside the source path."""


_CJK_CHAR_RE = re.compile(
    r"[\u2E80-\u2EFF\u3000-\u303F\u3100-\u312F\u3200-\u32FF\u3400-\u4DBF"
    r"\u4E00-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]"
)


def is_cli_invocation(argv: Sequence[str]) -> bool:
    """Return True if command-line arguments request Headless CLI execution."""
    if not argv:
        return False
    first = str(argv[0]).strip().lower()
    return first in CLI_SUBCOMMANDS or first in CLI_TOP_FLAGS


def _ensure_console_streams() -> None:
    """
    Ensure stdout/stderr work in UTF-8 both when piped by AI agents and when
    invoked interactively from a Windows terminal on a --windowed PyInstaller exe.
    """
    if os.name == "nt":
        if sys.stdout is None or sys.stderr is None:
            try:
                import ctypes

                if ctypes.windll.kernel32.AttachConsole(-1):
                    if sys.stdout is None:
                        sys.stdout = open("CONOUT$", "w", encoding="utf-8", errors="replace", buffering=1)
                    if sys.stderr is None:
                        sys.stderr = open("CONOUT$", "w", encoding="utf-8", errors="replace", buffering=1)
            except Exception:
                pass
    for stream in (sys.stdout, sys.stderr):
        if stream is not None and hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8", errors="replace")
            except Exception:
                pass


def _safe_print(text: str, *, err: bool = False) -> None:
    stream = sys.stderr if err else sys.stdout
    if stream is None:
        return
    try:
        stream.write(text + "\n")
        stream.flush()
    except Exception:
        pass


def _atomic_write_bytes(target_path: str, data: bytes) -> None:
    abs_target = os.path.abspath(target_path)
    parent = os.path.dirname(abs_target)
    if parent and not os.path.exists(parent):
        os.makedirs(parent, exist_ok=True)
    tmp_path = f"{abs_target}.godocxedit.tmp"
    with open(tmp_path, "wb") as f:
        f.write(data)
    os.replace(tmp_path, abs_target)


def _atomic_write_json(target_path: str, payload: Dict[str, Any]) -> None:
    content = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    _atomic_write_bytes(target_path, content.encode("utf-8"))


def _norm_compare_path(path: str) -> str:
    return os.path.normcase(os.path.realpath(os.path.abspath(path)))


def _is_same_or_subpath(candidate: str, base_dir: str) -> bool:
    cand_norm = _norm_compare_path(candidate)
    base_norm = _norm_compare_path(base_dir)
    if cand_norm == base_norm:
        return True
    try:
        return os.path.commonpath([cand_norm, base_norm]) == base_norm
    except ValueError:
        return False


def _resolve_safe_font(raw_font: Optional[str], arg_label: str) -> Optional[str]:
    if raw_font is None:
        return None
    cleaned = raw_font.strip()
    if not cleaned:
        return None
    matched = SAFE_FONTS_LOWER.get(cleaned.lower())
    if not matched:
        raise ValueError(
            f"Unsupported font for {arg_label}: '{cleaned}'. "
            f"Allowed SAFE_FONTS: {', '.join(SAFE_FONTS)}"
        )
    return matched


def _split_run_by_script(
    run: Dict[str, Any],
    cjk_font: Optional[str],
    latin_font: Optional[str],
) -> List[Dict[str, Any]]:
    text = str(run.get("text", ""))
    if not text:
        updated = dict(run)
        if latin_font:
            updated["fontFamily"] = latin_font
        elif cjk_font:
            updated["fontFamily"] = cjk_font
        return [updated]

    segments: List[Dict[str, Any]] = []
    cur_chars: List[str] = []
    cur_is_cjk: Optional[bool] = None

    def _flush() -> None:
        if not cur_chars:
            return
        seg = dict(run)
        seg["text"] = "".join(cur_chars)
        if cur_is_cjk and cjk_font:
            seg["fontFamily"] = cjk_font
        elif (not cur_is_cjk) and latin_font:
            seg["fontFamily"] = latin_font
        segments.append(seg)

    for ch in text:
        is_cjk = bool(_CJK_CHAR_RE.match(ch))
        if cur_is_cjk is None:
            cur_is_cjk = is_cjk
            cur_chars.append(ch)
        elif is_cjk == cur_is_cjk:
            cur_chars.append(ch)
        else:
            _flush()
            cur_chars = [ch]
            cur_is_cjk = is_cjk
    _flush()
    return segments


def _apply_dual_script_fonts_to_table(
    table_block: Dict[str, Any],
    cjk_font: Optional[str],
    latin_font: Optional[str],
) -> None:
    for row in table_block.get("rows") or []:
        for cell in row or []:
            if not isinstance(cell, dict):
                continue
            cell_text = str(cell.get("text", ""))
            if cell_text and _CJK_CHAR_RE.search(cell_text):
                if cjk_font:
                    cell["fontFamily"] = cjk_font
            elif latin_font:
                cell["fontFamily"] = latin_font
            for sub_tbl in cell.get("subTables") or []:
                if isinstance(sub_tbl, dict):
                    _apply_dual_script_fonts_to_table(sub_tbl, cjk_font, latin_font)


def _apply_dual_script_fonts_to_doc(
    doc_model: Dict[str, Any],
    cjk_font: Optional[str],
    latin_font: Optional[str],
) -> None:
    if not cjk_font and not latin_font:
        return
    for block in doc_model.get("blocks") or []:
        if not isinstance(block, dict):
            continue
        btype = block.get("type")
        if btype == "paragraph":
            new_runs: List[Dict[str, Any]] = []
            for run in block.get("runs") or []:
                if isinstance(run, dict):
                    new_runs.extend(_split_run_by_script(run, cjk_font, latin_font))
            block["runs"] = new_runs
        elif btype == "table":
            _apply_dual_script_fonts_to_table(block, cjk_font, latin_font)
        elif btype == "callout":
            text = str(block.get("text", ""))
            if text and _CJK_CHAR_RE.search(text):
                if cjk_font:
                    block["fontFamily"] = cjk_font
            elif latin_font:
                block["fontFamily"] = latin_font
        elif btype == "drawing":
            for shape in block.get("shapes") or []:
                if not isinstance(shape, dict):
                    continue
                stext = str(shape.get("text", ""))
                if stext and _CJK_CHAR_RE.search(stext):
                    if cjk_font:
                        shape["fontFamily"] = cjk_font
                elif latin_font:
                    shape["fontFamily"] = latin_font


def _load_document_any(file_path: str) -> Dict[str, Any]:
    abs_path = os.path.abspath(file_path)
    fname = os.path.basename(abs_path)
    ext = os.path.splitext(fname)[1].lower()
    if ext == ".docx":
        return load_docx_file(abs_path)
    if ext == ".odt":
        with open(abs_path, "rb") as f:
            return import_from_odt_bytes(f.read(), title=fname)
    if ext == ".rtf":
        with open(abs_path, "r", encoding="utf-8", errors="replace") as f:
            return import_from_rtf(f.read(), title=fname)
    if ext in (".html", ".htm"):
        with open(abs_path, "r", encoding="utf-8", errors="replace") as f:
            return import_from_html(f.read(), title=fname)
    if ext == ".md":
        with open(abs_path, "r", encoding="utf-8", errors="replace") as f:
            return import_from_markdown(f.read(), title=fname)
    if ext == ".txt":
        with open(abs_path, "r", encoding="utf-8", errors="replace") as f:
            return import_from_plain_text(f.read(), title=fname)
    raise ValueError(f"Unsupported input extension: {ext}")


def _write_document_any(doc_model: Dict[str, Any], output_path: str, fmt: str) -> None:
    fmt_clean = fmt.lower().lstrip(".")
    if fmt_clean == "docx":
        raw = save_docx_bytes(doc_model)
        _atomic_write_bytes(output_path, raw)
    elif fmt_clean == "odt":
        raw = export_to_odt_bytes(doc_model)
        _atomic_write_bytes(output_path, raw)
    elif fmt_clean == "rtf":
        text = export_to_rtf(doc_model)
        _atomic_write_bytes(output_path, text.encode("utf-8"))
    elif fmt_clean in ("html", "htm"):
        text = export_to_html(doc_model)
        _atomic_write_bytes(output_path, text.encode("utf-8"))
    elif fmt_clean == "md":
        text = export_to_markdown(doc_model)
        _atomic_write_bytes(output_path, text.encode("utf-8"))
    elif fmt_clean == "txt":
        text = export_to_plain_text(doc_model)
        _atomic_write_bytes(output_path, text.encode("utf-8"))
    else:
        raise ValueError(f"Unsupported output format: {fmt}")


def _summarize_doc_stats(doc_model: Dict[str, Any]) -> Dict[str, Any]:
    blocks = doc_model.get("blocks") or []
    counts: Dict[str, int] = {}
    for b in blocks:
        btype = str(b.get("type", "unknown")) if isinstance(b, dict) else "unknown"
        counts[btype] = counts.get(btype, 0) + 1
    notices = doc_model.get("notices") or []
    page_setup = doc_model.get("pageSetup") or {}
    return {
        "blockCount": len(blocks),
        "blockTypes": counts,
        "paperSize": page_setup.get("paperSize", "A4"),
        "orientation": page_setup.get("orientation", "portrait"),
        "wasNormalized": bool(doc_model.get("wasNormalizedOnImport", False) or len(notices) > 0),
        "noticeCount": len(notices),
        "notices": notices,
    }


def _parse_extensions(raw_exts: Optional[str]) -> Tuple[str, ...]:
    if not raw_exts:
        return SUPPORTED_IMPORT_EXTENSIONS
    result: List[str] = []
    for part in raw_exts.split(","):
        p = part.strip().lower()
        if not p:
            continue
        if not p.startswith("."):
            p = "." + p
        if p not in SUPPORTED_IMPORT_EXTENSIONS:
            raise ValueError(
                f"Unsupported extension filter '{p}'. "
                f"Supported: {', '.join(SUPPORTED_IMPORT_EXTENSIONS)}"
            )
        if p not in result:
            result.append(p)
    if not result:
        return SUPPORTED_IMPORT_EXTENSIONS
    return tuple(result)


def _should_skip_filename(name: str) -> bool:
    lower = name.lower()
    if name.startswith("~$") or name.startswith("."):
        return True
    if lower.endswith(".tmp") or lower.endswith(".godocxedit.tmp"):
        return True
    return False


def _discover_files(
    input_dir: str,
    extensions: Tuple[str, ...],
    recursive: bool,
) -> Tuple[List[str], List[Dict[str, str]]]:
    matched: List[str] = []
    skipped: List[Dict[str, str]] = []
    ext_set = set(extensions)
    abs_root = os.path.abspath(input_dir)

    if recursive:
        for dirpath, dirnames, filenames in os.walk(abs_root):
            dirnames[:] = sorted(
                d for d in dirnames if not d.startswith(".") and d not in IGNORED_DIRS
            )
            for fname in sorted(filenames):
                full_path = os.path.join(dirpath, fname)
                if _should_skip_filename(fname):
                    skipped.append({"inputPath": full_path, "reason": "lock_or_temp_file"})
                    continue
                if os.path.splitext(fname)[1].lower() in ext_set:
                    matched.append(full_path)
    else:
        for entry in sorted(os.scandir(abs_root), key=lambda e: e.name):
            if not entry.is_file():
                continue
            if _should_skip_filename(entry.name):
                skipped.append({"inputPath": entry.path, "reason": "lock_or_temp_file"})
                continue
            if os.path.splitext(entry.name)[1].lower() in ext_set:
                matched.append(entry.path)

    return matched, skipped


def _iso_utc_now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat()


def cmd_info() -> Tuple[Dict[str, Any], int]:
    payload: Dict[str, Any] = {
        "status": "ok",
        "command": "info",
        "app": APP_NAME,
        "version": APP_VERSION,
        "license": APP_LICENSE,
        "copyright": APP_COPYRIGHT,
        "offline": True,
        "nonOverwriteGuardrail": True,
        "mcpCommand": ["GoDOCXEDIT.exe", "mcp"],
        "subcommands": ["info", "audit", "convert", "batch", "mcp"],
        "compatibility": "Microsoft Word & Google Docs Mutual Intersection",
        "supportedImportExtensions": list(SUPPORTED_IMPORT_EXTENSIONS),
        "supportedExportFormats": list(SUPPORTED_EXPORT_FORMATS),
        "safeFonts": {
            "all": list(SAFE_FONTS),
            "cjk": list(CJK_SAFE_FONTS),
            "latin": list(LATIN_SAFE_FONTS),
        },
        "safeDrawingShapes": list(SAFE_DRAWING_SHAPES),
    }
    return payload, 0


def cmd_audit(
    input_path: str,
    recursive: bool = True,
    extensions: Optional[str] = None,
) -> Tuple[Dict[str, Any], int]:
    target = os.path.abspath(input_path)
    if not os.path.exists(target):
        return {
            "status": "error",
            "command": "audit",
            "message": f"Input path does not exist: {target}",
        }, 2

    ext_tuple = _parse_extensions(extensions)
    items: List[Dict[str, Any]] = []
    skipped: List[Dict[str, str]] = []

    if os.path.isfile(target):
        if _should_skip_filename(os.path.basename(target)):
            file_list = []
            skipped.append({"inputPath": target, "reason": "lock_or_temp_file"})
        else:
            file_list = [target]
    else:
        file_list, skipped = _discover_files(target, ext_tuple, recursive=recursive)

    succeeded = 0
    needs_normalization = 0
    failed = 0

    for fpath in file_list:
        try:
            doc = _load_document_any(fpath)
            stats = _summarize_doc_stats(doc)
            succeeded += 1
            if stats["wasNormalized"]:
                needs_normalization += 1
            items.append(
                {
                    "inputPath": fpath,
                    "status": "ok",
                    **stats,
                }
            )
        except Exception as exc:
            failed += 1
            items.append(
                {
                    "inputPath": fpath,
                    "status": "error",
                    "error": str(exc),
                }
            )

    exit_code = 0 if failed == 0 else 1
    payload: Dict[str, Any] = {
        "status": "ok" if failed == 0 else "partial_error",
        "command": "audit",
        "app": APP_NAME,
        "version": APP_VERSION,
        "timestamp": _iso_utc_now(),
        "inputPath": target,
        "recursive": bool(recursive),
        "summary": {
            "total": len(file_list),
            "succeeded": succeeded,
            "needsNormalization": needs_normalization,
            "cleanCompatible": succeeded - needs_normalization,
            "skipped": len(skipped),
            "failed": failed,
        },
        "items": items,
        "skipped": skipped,
    }
    return payload, exit_code


def cmd_convert(
    input_file: str,
    output: str,
    fmt: Optional[str] = None,
    cjk_font: Optional[str] = None,
    latin_font: Optional[str] = None,
    dry_run: bool = False,
) -> Tuple[Dict[str, Any], int]:
    input_path = os.path.abspath(input_file)
    output_path = os.path.abspath(output)

    if not os.path.isfile(input_path):
        return {
            "status": "error",
            "command": "convert",
            "message": f"Input file not found: {input_path}",
        }, 2

    resolved_cjk = _resolve_safe_font(cjk_font, "--cjk-font")
    resolved_latin = _resolve_safe_font(latin_font, "--latin-font")

    out_ext = os.path.splitext(output_path)[1].lower().lstrip(".")
    resolved_fmt = (fmt or out_ext or "docx").lower().lstrip(".")
    if resolved_fmt == "htm":
        resolved_fmt = "html"
    if resolved_fmt not in SUPPORTED_EXPORT_FORMATS:
        return {
            "status": "error",
            "command": "convert",
            "message": f"Unsupported export format '{resolved_fmt}'. Supported: {', '.join(SUPPORTED_EXPORT_FORMATS)}",
        }, 2

    if os.path.isdir(output_path):
        stem = os.path.splitext(os.path.basename(input_path))[0]
        output_path = os.path.join(output_path, f"{stem}.{resolved_fmt}")

    if _norm_compare_path(input_path) == _norm_compare_path(output_path):
        return {
            "status": "error",
            "command": "convert",
            "code": "NON_OVERWRITE_VIOLATION",
            "message": (
                "Refused to overwrite original source file. "
                "Please specify a distinct --output file path."
            ),
            "inputPath": input_path,
            "outputPath": output_path,
        }, 2

    try:
        doc = _load_document_any(input_path)
        _apply_dual_script_fonts_to_doc(doc, resolved_cjk, resolved_latin)
        stats = _summarize_doc_stats(doc)
        if not dry_run:
            _write_document_any(doc, output_path, resolved_fmt)
        payload: Dict[str, Any] = {
            "status": "ok",
            "command": "convert",
            "app": APP_NAME,
            "version": APP_VERSION,
            "timestamp": _iso_utc_now(),
            "inputPath": input_path,
            "outputPath": output_path,
            "format": resolved_fmt,
            "dryRun": bool(dry_run),
            "appliedFonts": {"cjk": resolved_cjk, "latin": resolved_latin},
            **stats,
        }
        return payload, 0
    except Exception as exc:
        return {
            "status": "error",
            "command": "convert",
            "timestamp": _iso_utc_now(),
            "inputPath": input_path,
            "outputPath": output_path,
            "message": str(exc),
        }, 1


def cmd_batch(
    input_dir: str,
    output: str,
    fmt: str = "docx",
    recursive: bool = True,
    extensions: Optional[str] = None,
    cjk_font: Optional[str] = None,
    latin_font: Optional[str] = None,
    dry_run: bool = False,
) -> Tuple[Dict[str, Any], int]:
    abs_in_dir = os.path.abspath(input_dir)
    abs_out_dir = os.path.abspath(output)

    if not os.path.isdir(abs_in_dir):
        return {
            "status": "error",
            "command": "batch",
            "message": f"Input directory not found: {abs_in_dir}",
        }, 2

    if os.path.isfile(abs_out_dir) or _is_same_or_subpath(abs_out_dir, abs_in_dir):
        return {
            "status": "error",
            "command": "batch",
            "code": "NON_OVERWRITE_VIOLATION",
            "message": (
                "Refused to write batch output into or inside the source directory. "
                "Please specify a completely separate --output directory."
            ),
            "inputDir": abs_in_dir,
            "outputDir": abs_out_dir,
        }, 2

    resolved_cjk = _resolve_safe_font(cjk_font, "--cjk-font")
    resolved_latin = _resolve_safe_font(latin_font, "--latin-font")
    ext_tuple = _parse_extensions(extensions)

    resolved_fmt = (fmt or "docx").lower().lstrip(".")
    if resolved_fmt == "htm":
        resolved_fmt = "html"
    if resolved_fmt not in SUPPORTED_EXPORT_FORMATS:
        return {
            "status": "error",
            "command": "batch",
            "message": f"Unsupported export format '{resolved_fmt}'. Supported: {', '.join(SUPPORTED_EXPORT_FORMATS)}",
        }, 2

    file_list, skipped = _discover_files(abs_in_dir, ext_tuple, recursive=recursive)
    if not dry_run:
        os.makedirs(abs_out_dir, exist_ok=True)

    items: List[Dict[str, Any]] = []
    succeeded = 0
    normalized = 0
    failed = 0

    for fpath in file_list:
        rel_path = os.path.relpath(fpath, abs_in_dir)
        rel_stem = os.path.splitext(rel_path)[0]
        target_path = os.path.join(abs_out_dir, f"{rel_stem}.{resolved_fmt}")

        if _norm_compare_path(fpath) == _norm_compare_path(target_path):
            skipped.append({"inputPath": fpath, "reason": "same_as_output_path"})
            continue

        try:
            doc = _load_document_any(fpath)
            _apply_dual_script_fonts_to_doc(doc, resolved_cjk, resolved_latin)
            stats = _summarize_doc_stats(doc)
            if not dry_run:
                _write_document_any(doc, target_path, resolved_fmt)
            succeeded += 1
            if stats["wasNormalized"]:
                normalized += 1
            items.append(
                {
                    "inputPath": fpath,
                    "outputPath": target_path,
                    "relativePath": rel_path,
                    "status": "would_convert" if dry_run else "ok",
                    "wasNormalized": stats["wasNormalized"],
                    "noticeCount": stats["noticeCount"],
                    "notices": stats["notices"],
                    "blockCount": stats["blockCount"],
                }
            )
        except Exception as exc:
            failed += 1
            items.append(
                {
                    "inputPath": fpath,
                    "outputPath": target_path,
                    "relativePath": rel_path,
                    "status": "error",
                    "error": str(exc),
                }
            )

    exit_code = 0 if failed == 0 else 1
    payload: Dict[str, Any] = {
        "status": "ok" if failed == 0 else "partial_error",
        "command": "batch",
        "app": APP_NAME,
        "version": APP_VERSION,
        "timestamp": _iso_utc_now(),
        "inputDir": abs_in_dir,
        "outputDir": abs_out_dir,
        "format": resolved_fmt,
        "recursive": bool(recursive),
        "dryRun": bool(dry_run),
        "appliedFonts": {"cjk": resolved_cjk, "latin": resolved_latin},
        "summary": {
            "total": len(file_list),
            "succeeded": succeeded,
            "normalized": normalized,
            "skipped": len(skipped),
            "failed": failed,
        },
        "items": items,
        "skipped": skipped,
    }
    return payload, exit_code


def _handle_info(args: argparse.Namespace) -> Tuple[int, Dict[str, Any]]:
    payload, code = cmd_info()
    return code, payload


def _handle_audit(args: argparse.Namespace) -> Tuple[int, Dict[str, Any]]:
    payload, code = cmd_audit(
        args.input_path,
        recursive=bool(args.recursive),
        extensions=args.extensions,
    )
    return code, payload


def _handle_convert(args: argparse.Namespace) -> Tuple[int, Dict[str, Any]]:
    payload, code = cmd_convert(
        args.input_file,
        args.output,
        fmt=args.format,
        cjk_font=args.cjk_font,
        latin_font=args.latin_font,
        dry_run=bool(getattr(args, "dry_run", False)),
    )
    return code, payload


def _handle_batch(args: argparse.Namespace) -> Tuple[int, Dict[str, Any]]:
    payload, code = cmd_batch(
        args.input_dir,
        args.output,
        fmt=args.format,
        recursive=bool(args.recursive),
        extensions=args.extensions,
        cjk_font=args.cjk_font,
        latin_font=args.latin_font,
        dry_run=bool(getattr(args, "dry_run", False)),
    )
    return code, payload


def _format_human_output(payload: Dict[str, Any]) -> str:
    cmd = payload.get("command", "")
    status = payload.get("status", "unknown")
    if status == "error" and "message" in payload:
        return f"[ERROR] ({cmd}) {payload['message']}"

    if cmd == "info":
        lines = [
            f"{payload['app']} v{payload['version']} -- {payload['compatibility']}",
            f"License: {payload['license']}",
            f"Import Extensions: {', '.join(payload['supportedImportExtensions'])}",
            f"Export Formats: {', '.join(payload['supportedExportFormats'])}",
            f"Safe CJK Fonts (3): {', '.join(payload['safeFonts']['cjk'])}",
            f"Safe Latin Fonts (12): {', '.join(payload['safeFonts']['latin'])}",
        ]
        return "\n".join(lines)

    if cmd == "audit":
        s = payload["summary"]
        return (
            f"[AUDIT {status.upper()}] Total: {s['total']} | Succeeded: {s['succeeded']} | "
            f"Needs Normalization: {s['needsNormalization']} | Clean: {s['cleanCompatible']} | "
            f"Skipped: {s['skipped']} | Failed: {s['failed']}"
        )

    if cmd == "convert":
        return (
            f"[CONVERT OK] {payload['inputPath']} -> {payload['outputPath']} "
            f"(format={payload['format']}, normalized={payload['wasNormalized']}, notices={payload['noticeCount']})"
        )

    if cmd == "batch":
        s = payload["summary"]
        return (
            f"[BATCH {status.upper()}] {payload['inputDir']} -> {payload['outputDir']} | "
            f"Total: {s['total']} | Succeeded: {s['succeeded']} | Normalized: {s['normalized']} | "
            f"Skipped: {s['skipped']} | Failed: {s['failed']}"
        )

    return json.dumps(payload, ensure_ascii=False, indent=2)


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="GoDOCXEDIT",
        description=(
            "GoDOCXEDIT Headless CLI -- Audit, convert, and batch-rebuild legacy Office "
            "documents into Microsoft Word & Google Docs mutually compatible files."
        ),
    )
    parser.add_argument(
        "-v",
        "-V",
        "--version",
        action="version",
        version=f"{APP_NAME} {APP_VERSION}",
    )

    subparsers = parser.add_subparsers(dest="subcommand", title="subcommands")

    # info
    p_info = subparsers.add_parser(
        "info",
        help="Show version, supported formats, and 15 SAFE_FONTS whitelist.",
    )
    p_info.add_argument("--json", action="store_true", help="Output structured JSON.")
    p_info.add_argument("--report", help="Write JSON output to file path.")

    # audit
    p_audit = subparsers.add_parser(
        "audit",
        help="Read-only compatibility audit of a file or directory (never modifies files).",
    )
    p_audit.add_argument("input_path", help="Source document file or directory to inspect.")
    p_audit.add_argument(
        "--recursive",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="Recursively scan subdirectories when input_path is a folder (default: True).",
    )
    p_audit.add_argument(
        "--extensions",
        help="Comma-separated extensions filter (e.g. .docx,.odt,.rtf).",
    )
    p_audit.add_argument("--json", action="store_true", help="Output structured JSON.")
    p_audit.add_argument("--report", help="Write full JSON audit report to file path.")

    # convert
    p_convert = subparsers.add_parser(
        "convert",
        help="Convert and normalize a single document to a distinct output file path.",
    )
    p_convert.add_argument("input_file", help="Source document file path.")
    p_convert.add_argument("-o", "--output", required=True, help="Destination file path (must differ from input_file).")
    p_convert.add_argument(
        "--format",
        choices=SUPPORTED_EXPORT_FORMATS,
        help="Target output format (defaults to output file extension or docx).",
    )
    p_convert.add_argument("--cjk-font", help="Optional SAFE_FONTS CJK font override (e.g. 'Microsoft JhengHei').")
    p_convert.add_argument("--latin-font", help="Optional SAFE_FONTS Latin font override (e.g. 'Calibri').")
    p_convert.add_argument("--dry-run", action="store_true", help="Preview conversion without writing output file.")
    p_convert.add_argument("--json", action="store_true", help="Output structured JSON.")
    p_convert.add_argument("--report", help="Write JSON conversion report to file path.")

    # batch
    p_batch = subparsers.add_parser(
        "batch",
        help="Batch-rebuild all documents in a folder into a separate output directory.",
    )
    p_batch.add_argument("input_dir", help="Source directory containing legacy Office files.")
    p_batch.add_argument(
        "-o",
        "--output",
        required=True,
        help="Separate destination directory (must not equal or reside inside input_dir).",
    )
    p_batch.add_argument(
        "--format",
        default="docx",
        choices=SUPPORTED_EXPORT_FORMATS,
        help="Target export format for all converted files (default: docx).",
    )
    p_batch.add_argument(
        "--recursive",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="Recursively process subdirectories while mirroring folder structure (default: True).",
    )
    p_batch.add_argument(
        "--extensions",
        help="Comma-separated extensions filter (e.g. .docx,.odt,.rtf,.html,.md,.txt).",
    )
    p_batch.add_argument("--cjk-font", help="Optional SAFE_FONTS CJK font override (e.g. 'Microsoft JhengHei').")
    p_batch.add_argument("--latin-font", help="Optional SAFE_FONTS Latin font override (e.g. 'Calibri').")
    p_batch.add_argument("--dry-run", action="store_true", help="Preview planned batch rebuild without writing files.")
    p_batch.add_argument("--json", action="store_true", help="Output structured JSON.")
    p_batch.add_argument("--report", help="Write full JSON batch report to file path.")

    return parser


def run_cli(argv: Optional[Sequence[str]] = None) -> int:
    """Execute Headless CLI subcommand and return POSIX-style exit code."""
    _ensure_console_streams()
    arg_list = list(sys.argv[1:] if argv is None else argv)
    parser = _build_parser()

    try:
        args = parser.parse_args(arg_list)
    except SystemExit as exc:
        code = exc.code if isinstance(exc.code, int) else 2
        return code

    if not args.subcommand:
        parser.print_help()
        return 0

    handlers = {
        "info": _handle_info,
        "audit": _handle_audit,
        "convert": _handle_convert,
        "batch": _handle_batch,
    }

    try:
        exit_code, payload = handlers[args.subcommand](args)
    except ValueError as exc:
        exit_code = 2
        payload = {
            "status": "error",
            "command": args.subcommand,
            "message": str(exc),
        }
    except Exception as exc:
        exit_code = 1
        payload = {
            "status": "error",
            "command": args.subcommand,
            "message": str(exc),
        }

    report_path = getattr(args, "report", None)
    if report_path:
        try:
            _atomic_write_json(report_path, payload)
        except Exception as exc:
            _safe_print(f"[ERROR] Failed to write report file '{report_path}': {exc}", err=True)
            return 1

    if getattr(args, "json", False):
        _safe_print(json.dumps(payload, ensure_ascii=False, indent=2))
    else:
        _safe_print(_format_human_output(payload), err=(exit_code != 0))

    return exit_code


if __name__ == "__main__":
    sys.exit(run_cli())
