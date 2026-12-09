# -*- coding: utf-8 -*-
"""
GoDOCXEDIT -- Built-in Zero-Dependency stdio MCP Server (JSON-RPC 2.0).
Invoked directly via `GoDOCXEDIT.exe mcp` (no external Python runtime required).
Executes all 4 GoDOCXEDIT tools in-process with zero subprocess cold-start overhead.

Tools exposed (GoXEDIT Family Standard -- universal core + domain extension):
  - godocxedit_info    : Query version, Apache-2.0 license, formats, and 15 SAFE_FONTS
  - godocxedit_audit   : Read-only compatibility audit of a document or directory
  - godocxedit_convert : Single-file normalization to a distinct --output path
  - godocxedit_batch   : Recursive folder rebuild into a separate --output directory
"""

from __future__ import annotations

import json
import sys
from typing import Any, Dict, List, Sequence, Tuple

if __package__ in (None, ""):
    from backend_shell.cli_runner import (
        APP_VERSION,
        NonOverwriteError,
        cmd_audit,
        cmd_batch,
        cmd_convert,
        cmd_info,
    )
else:
    from .cli_runner import (
        APP_VERSION,
        NonOverwriteError,
        cmd_audit,
        cmd_batch,
        cmd_convert,
        cmd_info,
    )

SERVER_NAME = "godocxedit-mcp"
SERVER_VERSION = APP_VERSION
PROTOCOL_VERSION = "2024-11-05"


def is_mcp_invocation(argv: Sequence[str]) -> bool:
    """Return True when CLI arguments request built-in stdio MCP Server mode."""
    if not argv:
        return False
    return str(argv[0]).strip().lower() == "mcp"


TOOLS_SCHEMA: List[Dict[str, Any]] = [
    {
        "name": "godocxedit_info",
        "description": (
            "Query GoDOCXEDIT version, Apache-2.0 license, offline status, non-overwrite "
            "guardrail status, supported import/export formats, and the 15 Microsoft Word "
            "and Google Docs mutually compatible SAFE_FONTS."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {},
            "additionalProperties": False,
        },
    },
    {
        "name": "godocxedit_audit",
        "description": (
            "Perform a read-only compatibility audit on a single document or directory. "
            "Detects non-intersection fonts, partial font slots, and proprietary Microsoft "
            "Word effects without modifying any files."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "input_path": {
                    "type": "string",
                    "description": "Absolute path to a source document or folder to inspect.",
                },
                "recursive": {
                    "type": "boolean",
                    "description": "Recursively scan subdirectories (default: true).",
                    "default": True,
                },
                "extensions": {
                    "type": "string",
                    "description": "Optional comma-separated extension filter, e.g. '.docx,.odt,.rtf'.",
                },
            },
            "required": ["input_path"],
            "additionalProperties": False,
        },
    },
    {
        "name": "godocxedit_convert",
        "description": (
            "Convert and normalize a single document (.docx, .odt, .rtf, .html, .md, .txt) "
            "into a Microsoft Word and Google Docs mutually compatible output file written "
            "atomically to a distinct output path. Strictly refuses overwriting input_file."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "input_file": {
                    "type": "string",
                    "description": "Source document file path.",
                },
                "output": {
                    "type": "string",
                    "description": "Distinct destination file path (must differ from input_file).",
                },
                "format": {
                    "type": "string",
                    "enum": ["docx", "odt", "rtf", "html", "md", "txt"],
                    "description": "Optional target format (defaults to output extension or docx).",
                },
                "cjk_font": {
                    "type": "string",
                    "description": "Optional SAFE_FONTS CJK override (Microsoft JhengHei, PMingLiU, DFKai-SB).",
                },
                "latin_font": {
                    "type": "string",
                    "description": "Optional SAFE_FONTS Latin override (e.g. Calibri, Arial, Times New Roman).",
                },
                "dry_run": {
                    "type": "boolean",
                    "description": "Preview planned conversion without writing files (default: false).",
                    "default": False,
                },
            },
            "required": ["input_file", "output"],
            "additionalProperties": False,
        },
    },
    {
        "name": "godocxedit_batch",
        "description": (
            "Recursively batch-rebuild legacy Office documents in a folder into a separate "
            "output directory for Microsoft Word and Google Docs intersection compatibility. "
            "Strictly refuses outputting onto or inside input_dir and skips ~$* / *.tmp files."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "input_dir": {
                    "type": "string",
                    "description": "Source folder containing legacy documents.",
                },
                "output": {
                    "type": "string",
                    "description": "Separate destination folder strictly outside input_dir.",
                },
                "format": {
                    "type": "string",
                    "enum": ["docx", "odt", "rtf", "html", "md", "txt"],
                    "description": "Target export format for all converted files (default: 'docx').",
                    "default": "docx",
                },
                "recursive": {
                    "type": "boolean",
                    "description": "Recursively scan subdirectories (default: true).",
                    "default": True,
                },
                "extensions": {
                    "type": "string",
                    "description": "Optional comma-separated extension filter, e.g. '.docx,.odt,.rtf'.",
                },
                "cjk_font": {
                    "type": "string",
                    "description": "Optional SAFE_FONTS CJK override (Microsoft JhengHei, PMingLiU, DFKai-SB).",
                },
                "latin_font": {
                    "type": "string",
                    "description": "Optional SAFE_FONTS Latin override (e.g. Calibri, Arial, Times New Roman).",
                },
                "dry_run": {
                    "type": "boolean",
                    "description": "Preview planned batch rebuild without writing files (default: false).",
                    "default": False,
                },
            },
            "required": ["input_dir", "output"],
            "additionalProperties": False,
        },
    },
]


def _dispatch_tool(name: str, arguments: Dict[str, Any]) -> Tuple[Dict[str, Any], int]:
    try:
        if name == "godocxedit_info":
            return cmd_info()

        if name == "godocxedit_audit":
            if "input_path" not in arguments:
                return {
                    "status": "error",
                    "code": "INVALID_ARGUMENTS",
                    "message": "Missing required argument: input_path",
                }, 2
            return cmd_audit(
                str(arguments["input_path"]),
                recursive=bool(arguments.get("recursive", True)),
                extensions=arguments.get("extensions"),
            )

        if name == "godocxedit_convert":
            if "input_file" not in arguments or "output" not in arguments:
                return {
                    "status": "error",
                    "code": "INVALID_ARGUMENTS",
                    "message": "Missing required arguments: input_file and output",
                }, 2
            return cmd_convert(
                str(arguments["input_file"]),
                str(arguments["output"]),
                fmt=arguments.get("format"),
                cjk_font=arguments.get("cjk_font"),
                latin_font=arguments.get("latin_font"),
                dry_run=bool(arguments.get("dry_run", False)),
            )

        if name == "godocxedit_batch":
            if "input_dir" not in arguments or "output" not in arguments:
                return {
                    "status": "error",
                    "code": "INVALID_ARGUMENTS",
                    "message": "Missing required arguments: input_dir and output",
                }, 2
            return cmd_batch(
                str(arguments["input_dir"]),
                str(arguments["output"]),
                fmt=str(arguments.get("format") or "docx"),
                recursive=bool(arguments.get("recursive", True)),
                extensions=arguments.get("extensions"),
                cjk_font=arguments.get("cjk_font"),
                latin_font=arguments.get("latin_font"),
                dry_run=bool(arguments.get("dry_run", False)),
            )

        return {"status": "error", "code": "UNKNOWN_TOOL", "message": f"Unknown tool: {name}"}, 2
    except NonOverwriteError as exc:
        return {"status": "error", "code": "NON_OVERWRITE_VIOLATION", "message": str(exc)}, 2
    except (FileNotFoundError, ValueError) as exc:
        return {"status": "error", "code": "INVALID_INPUT", "message": str(exc)}, 2
    except Exception as exc:
        return {"status": "error", "code": "RUNTIME_ERROR", "message": str(exc)}, 1


def _write_rpc(message: Dict[str, Any]) -> None:
    if sys.stdout is None:
        return
    sys.stdout.write(json.dumps(message, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def serve_stdio() -> None:
    """Run the newline-delimited JSON-RPC 2.0 MCP Server loop over stdio."""
    if sys.stdin is None or sys.stdout is None:
        return
    if hasattr(sys.stdin, "reconfigure"):
        sys.stdin.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError:
            _write_rpc(
                {
                    "jsonrpc": "2.0",
                    "id": None,
                    "error": {"code": -32700, "message": "Parse error"},
                }
            )
            continue

        req_id = req.get("id")
        method = str(req.get("method", ""))
        params = req.get("params") or {}

        # Notifications (no id) require no response
        if req_id is None and method.startswith("notifications/"):
            continue

        if method == "initialize":
            _write_rpc(
                {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "protocolVersion": PROTOCOL_VERSION,
                        "capabilities": {"tools": {}},
                        "serverInfo": {"name": SERVER_NAME, "version": SERVER_VERSION},
                    },
                }
            )
        elif method == "ping":
            _write_rpc({"jsonrpc": "2.0", "id": req_id, "result": {}})
        elif method == "tools/list":
            _write_rpc({"jsonrpc": "2.0", "id": req_id, "result": {"tools": TOOLS_SCHEMA}})
        elif method == "tools/call":
            tool_name = str(params.get("name", ""))
            tool_args = params.get("arguments") or {}
            if not isinstance(tool_args, dict):
                tool_args = {}
            res, exit_code = _dispatch_tool(tool_name, tool_args)
            res_with_code = dict(res)
            res_with_code["exitCode"] = exit_code
            is_err = res.get("status") == "error" or exit_code not in (0,)
            _write_rpc(
                {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "content": [
                            {
                                "type": "text",
                                "text": json.dumps(res_with_code, ensure_ascii=False, indent=2),
                            }
                        ],
                        "isError": bool(is_err),
                    },
                }
            )
        else:
            _write_rpc(
                {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "error": {"code": -32601, "message": f"Method not found: {method}"},
                }
            )
