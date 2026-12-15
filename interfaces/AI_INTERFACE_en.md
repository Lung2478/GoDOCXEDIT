# GoDOCXEDIT AI Interface Specification

> **Language**: **English** | [繁體中文](./AI_INTERFACE_zh-TW.md)  
> **Applies to**: `GoDOCXEDIT v2.1.0` (`contractVersion: "1.5"`)  
> **License**: `Apache License 2.0` (portable executable and `interfaces/` kit; free for personal and commercial use and redistribution; source code is maintained privately)

**One offline `GoDOCXEDIT.exe` binary embeds both a Model Context Protocol (MCP) server and a headless command-line interface (CLI) with zero Python dependency, letting AI agents inspect, validate, and populate local `.docx` files safely.**

---

## 1. Tri-Mode Entry Point

`GoDOCXEDIT.exe` routes automatically based on CLI arguments. In MCP and CLI modes, it never loads the desktop GUI engine and never opens a window:

| Invocation | Mode | Behavior |
| :--- | :--- | :--- |
| `GoDOCXEDIT.exe mcp` | Built-in MCP | Runs an in-process `stdio` JSON-RPC 2.0 server (protocol `2024-11-05`) with 6 tools and 4 KB output spillover protection. |
| `GoDOCXEDIT.exe <info\|audit\|check\|convert\|batch\|bind-slots> ...` | Headless CLI | Runs headlessly, writes a standard UTF-8 JSON envelope, and exits with code `0`, `1`, or `2`. |
| `GoDOCXEDIT.exe` or `GoDOCXEDIT.exe <file>` | Desktop GUI | Launches the offline desktop editor using length-prefixed local IPC protected by a random `authToken`. |

---

## 2. Safety Guardrails, Conflict Locks, and Exit Codes

1. **Never overwrite source files**:
   * Single-file writes (`convert`, `bind-slots`) reject `realpath(output) == realpath(input)`. Saving a new filename in the same folder (such as `W50_report_r02.docx`) is allowed.
   * Directory batch runs (`batch`) reject an `output` equal to or nested inside `input_dir`.
   * Violations return exit code **`2`** with `"code": "NON_OVERWRITE_VIOLATION"` (and `"errorCode"`).
2. **Never overwrite human-edited target files**:
   * Updating an existing `--output` file via `bind-slots` requires both `--allow-update-target` (MCP: `allow_update_target: true`) and a matching SHA-256 hash (`--expected-sha256` / `expected_sha256`).
   * GoDOCXEDIT checks the hash on entry and again before `os.replace()`. Any mismatch aborts with exit code **`2`**, `"code": "CONFLICT"`, and the current on-disk hash `"actualSha256"`.
3. **File-lock detection and atomic writes**:
   * Every write goes to a unique temporary file `<target>.<pid>.<hex>.godocxedit.tmp` in the target directory, swaps atomically via `os.replace()`, and cleans up on failure.
   * OS file locks (`PermissionError`) return exit code **`2`**, `"code": "FILE_LOCKED"`, and `"retryable": true`.
4. **Local exchange bus sandbox and 4 KB MCP limit**:
   * The exchange directory defaults to `%TEMP%/goxedit_bus/<run_id>/` (override via `GOXEDIT_BUS_DIR`; folders older than 24 hours are cleaned lazily).
   * `run_id` must match `^[A-Za-z0-9._-]{1,64}$`. Any `chart-v1` `pngPath` must be a relative path resolving inside `assets/`; violations return `BUS_PATH_VIOLATION` (exit code `2`).
   * Single MCP responses are capped at `4,096` UTF-8 bytes. Larger payloads spill atomically to the exchange bus and return `truncated: true`, `fullReportPath`, and `fullReportSha256`.
5. **Standard exit codes**:
   * `0`: Success (`status: "ok"`).
   * `1`: `check` found blocking issues (`status: "issues_found"`), or file-level/partial failures occurred (`status: "error"` / `"partial_error"`).
   * `2`: Invalid arguments, missing paths, unsupported formats, or guardrail blocks (`NON_OVERWRITE_VIOLATION`, `CONFLICT`, `FILE_LOCKED`, `SLOT_NOT_FOUND`, `TABLE_SCHEMA_MISMATCH`, `BUS_PATH_VIOLATION`, `ZIP_LIMIT_EXCEEDED`).

> **Tip**: Close any desktop GoDOCXEDIT tab editing the target file before running AI updates so background auto-save does not overwrite AI output.

---

## 3. Built-in MCP Server (`GoDOCXEDIT.exe mcp`)

### 1. Zero-Python MCP Config (`interfaces/mcp/mcp_config_example.json`)

```json
{
  "mcpServers": {
    "godocxedit": {
      "command": "C:\\path\\to\\GoDOCXEDIT.exe",
      "args": ["mcp"]
    }
  }
}
```

### 2. Six Built-in MCP Tools

| Tool Name | Type | Required Args | Optional Args | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **`godocxedit_info`** | Read-only | None | None | Return version (`2.1.0`), contract (`1.5`), three-tier boundaries, supported formats, and 15 Safe Fonts. |
| **`godocxedit_audit`** | Read-only | `input_path` | `profile`, `recursive`, `extensions`, `run_id` | Audit compatibility and Tier 2/3 ZIP parts; return `slots[]` when scanning a single `.docx`. |
| **`godocxedit_check`** | Read-only gate | `input_path` | `profile`, `recursive`, `extensions`, `run_id` | Exit `0` or `1` under `--profile mainstream` (default) or `strict-intersection`. |
| **`godocxedit_convert`** | Safe write | `input_file`, `output` | `format`, `cjk_font`, `latin_font`, `expected_sha256`, `allow_update_target`, `run_id`, `dry_run` | Normalize and convert a single file to a separate output path. |
| **`godocxedit_batch`** | Safe write | `input_dir`, `output` | `format`, `recursive`, `extensions`, `cjk_font`, `latin_font`, `allow_update_target`, `run_id`, `dry_run` | Recursively rebuild a folder into a separate output directory while mirroring subfolders. |
| **`godocxedit_bind_slots`** | In-place bind | `template_file`, `output`, `bindings` | `expected_sha256`, `allow_update_target`, `run_id`, `strict_slots`, `dry_run` | Replace body text, regular table, and 300 DPI PNG chart slots in XML while preserving Tier 2 parts byte-for-byte. |

---

## 4. Slot Markers and CLI Examples

### 1. Supported Body Slot Markers (`word/document.xml`)

1. **Text slots (`kind: "text"`)**: Matches content controls `<w:sdtPr><w:tag w:val="goxedit:text=<id>"/>` first; falls back to safely merged runs matching `{{goxedit:text=<id>}}` (ignores `w:rsid*` and `<w:proofErr>`, and stops at hyperlinks, bookmarks, or field codes).
2. **Table slots (`kind: "table"`)**: Matches `<w:tblPr><w:tblDescription w:val="goxedit:table=<id>"/>` (ignoring internal `GoDOCXEDIT_*` prefixes). Supports `GoXEDIT_TRANSFER_V1` v1.0 inline cells and v1.1 deduplicated `styles[]`. Preserves `<w:tblHeader/>` rows and aborts atomically with `TABLE_SCHEMA_MISMATCH` on column mismatch or data-row `vMerge`.
3. **Chart / image slots (`kind: "chart"`)**: Matches `<wp:docPr descr="goxedit:chart=<id>"/>` (ignoring `GoDOCXEDIT_DRAWING:`). Reads sandboxed `pngPath` from `chart-v1`, assigns a fresh `rId` and unique `word/media/` PNG filename, and scales dimensions in integer EMUs.

### 2. CLI Examples (PowerShell)

```powershell
# Discover template slots
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'audit','.\tpl.docx','--json','--report','.\audit.json' -Wait -PassThru

# Check under mainstream or strict intersection rules
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'check','.\docs','--profile','mainstream','--json','--report','.\check.json' -Wait -PassThru
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'check','.\docs','--profile','strict-intersection','--json','--report','.\check_strict.json' -Wait -PassThru

# Bind template slots (include --allow-update-target and --expected-sha256 when updating an existing file)
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'bind-slots','.\tpl.docx','--output','.\out\W50_report.docx','--bindings','.\bindings.json','--json','--report','.\bind.json' -Wait -PassThru
```

---

## 5. The 15 Cross-Platform Safe Fonts (`SAFE_FONTS`)

| Script Category | Allowed Font Names |
| :--- | :--- |
| **Traditional Chinese (3)** | `Microsoft JhengHei`, `PMingLiU`, `DFKai-SB` |
| **Western Sans-Serif (7)** | `Calibri`, `Arial`, `Arial Black`, `Verdana`, `Tahoma`, `Trebuchet MS`, `Impact` |
| **Western Serif (4)** | `Times New Roman`, `Georgia`, `Cambria`, `Garamond` |
| **Western Monospace (1)** | `Courier New` |
