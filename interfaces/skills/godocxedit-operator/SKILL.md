---
name: godocxedit-operator
description: Operate GoDOCXEDIT.exe (v2.1.0, contract v1.5) via its built-in 6-tool MCP server (GoDOCXEDIT.exe mcp) or Headless CLI to inspect, check (--profile mainstream|strict-intersection), bind deterministic XML slots into .docx templates, and convert or batch-rebuild Office documents without overwriting source or human-edited files.
---

# GoDOCXEDIT AI Operator Skill

Use this skill when the user asks you to inspect, check, populate `.docx` template slots, normalize, convert, or batch-rebuild Office documents with **GoDOCXEDIT.exe**.

## 1. Choose the Execution Channel

1. **Built-in MCP (Preferred)**: Call the six native tools directly: `godocxedit_info`, `godocxedit_audit`, `godocxedit_check`, `godocxedit_convert`, `godocxedit_batch`, and `godocxedit_bind_slots`.
   - No Python required: register `GoDOCXEDIT.exe` with `"args": ["mcp"]` (see `interfaces/mcp/mcp_config_example.json`).
   - Responses stay within 4,096 UTF-8 bytes. When `truncated: true`, read `fullReportPath` on disk for full details.
2. **Headless CLI Fallback**: Run `GoDOCXEDIT.exe` with `info`, `audit`, `check`, `convert`, `batch`, or `bind-slots` plus `--json --report <report.json>`.

## 2. Follow These Five Safety Rules

1. **Never overwrite source files**: `convert` and `bind-slots` reject `output == input` (versioned names in the same folder such as `W50_report_r02.docx` are allowed). `batch` rejects an `output` equal to or inside `input_dir`. Violations return exit code `2` (`NON_OVERWRITE_VIOLATION`).
2. **Protect human edits with SHA-256 locks**: When updating an existing output file via `bind-slots`, pass `allow_update_target: true` and the last known `expected_sha256`. On `CONFLICT` (exit code `2`), do not force-overwrite; use the human-edited file as the new `template_file` and save to a new filename (`_r02.docx`).
3. **Close open GUI tabs before writing**: Remind the user to close any tab editing the target file in desktop GoDOCXEDIT before running AI updates so background auto-save does not overwrite AI output.
4. **Pick the right write path**:
   - Use `bind-slots` (`godocxedit_bind_slots`) for corporate `.docx` templates to preserve Tier 2 structures (comments, footnotes, themes, native charts) byte-for-byte.
   - Use `convert` or `batch` for Microsoft Word and Google Docs intersection normalization (15 `SAFE_FONTS`, multi-format conversion).
5. **Check exit codes**:
   - `0`: Success (`status == "ok"`).
   - `1`: `check` found blocking issues (`issues_found`), or partial/file-level error.
   - `2`: Invalid input or safety guardrail (`NON_OVERWRITE_VIOLATION`, `CONFLICT`, `FILE_LOCKED` with `retryable: true`, `SLOT_NOT_FOUND`, `TABLE_SCHEMA_MISMATCH`, `BUS_PATH_VIOLATION`, `ZIP_LIMIT_EXCEEDED`).

## 3. Standard Workflows

### Workflow A: Populate a `.docx` Report Template (`audit` -> `bind-slots`)
1. Call `godocxedit_audit(input_path="<template.docx>")` to list `slots[]` (`id`, `kind`, `anchor`) and detect Tier 2/3 parts.
2. Prepare bindings pointing to exchange bus files (`%TEMP%/goxedit_bus/<run_id>/table_*.json` or `chart_*.json` with relative `assets/*.png`) or inline text/2D rows.
3. Call `godocxedit_bind_slots(template_file="<template.docx>", output="<out.docx>", bindings=[...], run_id="<run_id>")` and store the returned `fileSha256`.

### Workflow B: Check and Batch-Rebuild Legacy Documents (`check` -> `batch`)
1. Call `godocxedit_check(input_path="<dir>", profile="mainstream")` for real errors and VBA/OLE exclusions, or `profile="strict-intersection"` for Microsoft Word and Google Docs intersection checks.
2. Call `godocxedit_batch(input_dir="<source_dir>", output="<separate_output_dir>", format="docx", cjk_font="Microsoft JhengHei", latin_font="Calibri")`.

## 4. Reference and License
- Full CLI and MCP schemas: `interfaces/AI_INTERFACE_en.md` (Traditional Chinese: `interfaces/AI_INTERFACE_zh-TW.md`).
- Portable executable and public `interfaces/` kit are licensed under **Apache License 2.0** (`LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.txt`); source code is maintained privately.
