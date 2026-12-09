---
name: godocxedit-operator
description: Operate GoDOCXEDIT.exe via its built-in MCP server (GoDOCXEDIT.exe mcp) or Headless CLI to safely audit, convert, and batch-rebuild legacy Office documents (.docx, .odt, .rtf, .html, .md, .txt) into Microsoft Word and Google Docs mutually compatible files without overwriting original source files.
---

# GoDOCXEDIT AI Operator Skill

Use this skill whenever the user asks you to audit, normalize, convert, or batch-rebuild Office documents for Microsoft Word and Google Docs intersection compatibility using **GoDOCXEDIT.exe**.

## 1. Execution Channel Priority

1. **Built-in MCP (Preferred when configured)**: Call the 4 native tools directly (`godocxedit_info`, `godocxedit_audit`, `godocxedit_convert`, `godocxedit_batch`).
   - Zero Python required on target PC: register `GoDOCXEDIT.exe` with `"args": ["mcp"]` (see `interfaces/mcp/mcp_config_example.json`).
2. **Headless CLI Fallback (When running in a shell)**: Invoke `GoDOCXEDIT.exe` directly with top-level subcommands (`info`, `audit`, `convert`, `batch`) and `--json --report <report.json>`.

## 2. Mandatory Safety Guardrails (NEVER VIOLATE)

1. **Never overwrite original source files**: `convert` and `batch` strictly require a distinct `--output` file path or separate output directory completely outside the source folder. Violating this guardrail returns exit code `2` (`NON_OVERWRITE_VIOLATION`).
2. **Always audit before large batch runs**: Run `audit` first on multi-file directories so the user sees which files contain non-intersection fonts, partial font slots, or proprietary Word effects before rebuilding.
3. **Capture structured reports and verify exit codes**: On Windows shells, pass `--json --report <path.json>` and wait synchronously (`Start-Process -Wait -PassThru` in PowerShell, or `subprocess.run` in Python), then check exit codes:
   - `0`: Success (`status == "ok"`).
   - `1`: Partial or file-level conversion/read error (`items[]`).
   - `2`: Invalid arguments, missing path, unsupported font/format, or `NON_OVERWRITE_VIOLATION`.
4. **Spot-check reminder**: Remind users to keep backups of original files and manually spot-check high-stakes contracts or complex legacy MS-Word hand-drawn tables (such as irregular multi-grid resume forms).

## 3. Standard 4-Step Workflow

### Step 1: Verify Executable & Capabilities (`info`)
- MCP: call `godocxedit_info()`.
- CLI:
  ```powershell
  Start-Process -FilePath $exe -ArgumentList 'info','--json','--report','.\info.json' -Wait -PassThru
  Get-Content -Encoding UTF8 .\info.json
  ```

### Step 2: Read-Only Compatibility Audit (`audit`)
- MCP: call `godocxedit_audit(input_path="<target_dir>", recursive=true)`.
- CLI:
  ```powershell
  Start-Process -FilePath $exe -ArgumentList 'audit','<target_dir>','--json','--report','.\audit.json' -Wait -PassThru
  ```
Summarize `summary.total`, `summary.needsNormalization`, `summary.cleanCompatible`, `summary.skipped`, and top recurring `notices[].code` items.

### Step 3: Safe Rebuild or Single Convert (`batch` / `convert`)
- Optional preview first (`dry_run=true` / `--dry-run`).
- Choose optional corporate safe fonts from the 15 `SAFE_FONTS` (e.g., CJK: `Microsoft JhengHei` / `PMingLiU` / `DFKai-SB`; Latin: `Calibri` / `Arial` / `Times New Roman`).
- MCP batch rebuild:
  `godocxedit_batch(input_dir="<source_dir>", output="<separate_output_dir>", format="docx", cjk_font="Microsoft JhengHei", latin_font="Calibri")`
- CLI batch rebuild:
  ```powershell
  Start-Process -FilePath $exe -ArgumentList 'batch','<source_dir>','--output','<separate_output_dir>','--format','docx','--cjk-font','Microsoft JhengHei','--latin-font','Calibri','--json','--report','.\batch.json' -Wait -PassThru
  ```
- Single-file conversion: use `godocxedit_convert` / `convert` with a distinct `output` / `--output`.

### Step 4: Verify Exit Code & Deliver Summary
- Present counts (`total`, `succeeded`, `normalized`, `skipped`, `failed`) and list any item with `status == "error"`.

## 4. Reference & License
- Full CLI / MCP schemas and 15 Safe Fonts whitelist: `interfaces/AI_INTERFACE.md`.
- Licensed under **Apache License 2.0** (`LICENSE`, `NOTICE`).
