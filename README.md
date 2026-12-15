# GoDOCXEDIT — Single-File Offline `.docx` Editor with Built-in CLI and MCP

> **Language**: **English** | [繁體中文](./README_zh-TW.md)  
> **Quick Links**: [Quick Start Manual](./Quick_Start_Manual_en.md) | [AI Interface Specification](./interfaces/AI_INTERFACE_en.md) | [AI Operator Skill](./interfaces/skills/godocxedit-operator/SKILL.md) | [License (Apache-2.0)](./LICENSE)

**GoDOCXEDIT (`v2.1.0`) is a single-file, 100% offline desktop `.docx` editor for Windows that requires no Office installation, no cloud account, and no macros.** It also ships with a built-in command-line interface (CLI) and a zero-dependency Model Context Protocol (MCP) server (`GoDOCXEDIT.exe mcp`), so AI agents can inspect documents, fill Word templates in place, and check cross-platform compatibility locally.

---

## 1. Download and Verify (Windows 10 / 11)

1. Download **`GoDOCXEDIT.exe`** from the [latest GitHub Release](https://github.com/Lung2478/GoDOCXEDIT/releases/latest) and double-click to run—no installer needed.
2. Each release includes bilingual manuals (`Quick_Start_Manual_en.docx/.md`, `Quick_Start_Manual_zh-TW.docx/.md`), license files (`LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.txt`), the `interfaces/` AI kit, and `SHA256SUMS.txt`.
3. Verify the downloaded executable in PowerShell before running it:

```powershell
Get-FileHash .\GoDOCXEDIT.exe -Algorithm SHA256
```

---

## 2. Support Boundaries (Three-Tier Contract)

| Tier | Scope | Behavior |
| :--- | :--- | :--- |
| **Tier 1 (Editable Core)** | Modern OpenXML `.docx` text and paragraphs, 15 cross-platform Safe Fonts, 7 paper sizes with mixed Portrait/Landscape sections, interactive centimeter ruler, dual-track Table of Contents, merged and nested tables, watermarks, 300 DPI PNG images, 14 vector shapes with magnetic connectors, bidirectional `.odt`/`.rtf`/`.html`/`.md`/`.txt` conversion, and 1:1 PDF print | Fully supported in the desktop UI and in `convert` / `batch` with Microsoft Word and Google Docs intersection normalization. |
| **Tier 2 (Preserved As-Is)** | Comments (`comments.xml`), footnotes, endnotes, themes, and native charts inside existing corporate templates | `bind-slots` updates only target body slots and preserves all other parts byte-for-byte. `audit` reports these parts so you do not run `convert` by mistake. |
| **Tier 3 (Not Supported)** | VBA macros (`.docm`), legacy OLE objects, binary `.doc` files, and SmartArt structure editing | `audit` and `check` flag these as `ERROR`. GoDOCXEDIT never runs macros and never overwrites source files. |

### Key Capabilities

1. **In-place template slot binding (`bind-slots` / `godocxedit_bind_slots`)**: Replace body text slots (`<w:sdt>` or safely merged runs), regular tables (supporting `GoXEDIT_TRANSFER_V1` v1.0 and v1.1), and 300 DPI PNG chart slots without opening a window, while preserving existing Tier 2 structures.
2. **Dual-profile quality gate and safety locks (Contract `v1.5`)**: `check` and `audit` default to `--profile mainstream` (real errors and Tier 3 exclusions). Add `--profile strict-intersection` to enforce strict Microsoft Word and Google Docs intersection rules. All six built-in MCP tools enforce two-stage SHA-256 conflict locks (`CONFLICT`, exit code `2`), file-lock detection (`FILE_LOCKED`), and a 4,096-byte response limit with automatic disk spillover.
3. **True-to-scale desktop editing across seven formats**: Edit in Paged or Pageless view with 15 Safe Fonts (automatic CJK/Latin script splitting), a sticky centimeter ruler, viewport virtualization for long documents, and built-in bilingual interactive manuals.

---

## 3. AI Automation and Built-in MCP (`interfaces/`)

* **Full CLI and MCP specification**: [`interfaces/AI_INTERFACE_en.md`](./interfaces/AI_INTERFACE_en.md) ([繁體中文版](./interfaces/AI_INTERFACE_zh-TW.md))
* **AI agent skill file**: [`interfaces/skills/godocxedit-operator/SKILL.md`](./interfaces/skills/godocxedit-operator/SKILL.md)
* **Zero-Python MCP configuration**: [`interfaces/mcp/mcp_config_example.json`](./interfaces/mcp/mcp_config_example.json)
* **Safe batch rebuild scripts**: [`interfaces/examples/batch_rebuild.ps1`](./interfaces/examples/batch_rebuild.ps1) | [`interfaces/examples/batch_rebuild.py`](./interfaces/examples/batch_rebuild.py)

### Register All Four GoXEDIT Tools in One MCP Config

Use this configuration in Antigravity, Claude Desktop, or Cursor—no Python installation is required:

```json
{
  "mcpServers": {
    "gosheetsedit": { "command": "C:\\GoXEDIT\\GoSHEETSEDIT.exe", "args": ["mcp"] },
    "godocxedit":   { "command": "C:\\GoXEDIT\\GoDOCXEDIT.exe",   "args": ["mcp"] },
    "goslideedit":  { "command": "C:\\GoXEDIT\\GoSLIDEEDIT.exe",  "args": ["mcp"] },
    "gomdedit":     { "command": "C:\\GoXEDIT\\GoMDEDIT.exe",     "args": ["mcp"] }
  }
}
```

### Quick Headless CLI Examples (PowerShell)

```powershell
# 1. Inspect version, contract capabilities, supported formats, and 15 Safe Fonts
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'info','--json','--report','.\info.json' -Wait -PassThru
Get-Content -Encoding UTF8 .\info.json

# 2. Read-only audit and template slot discovery (modifies no files)
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'audit','.\template.docx','--json','--report','.\audit.json' -Wait -PassThru

# 3. Run strict Microsoft Word and Google Docs intersection checks
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'check','.\legacy_docs','--profile','strict-intersection','--json','--report','.\check.json' -Wait -PassThru

# 4. Populate template slots into a new file while preserving Tier 2 XML parts
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'bind-slots','.\template.docx','--output','.\out\W50_report.docx','--bindings','.\bindings.json','--json','--report','.\bind.json' -Wait -PassThru
```

---

## 4. License

**Both individuals and businesses may use and redistribute `GoDOCXEDIT.exe` and the public `interfaces/` kit free of charge, including for commercial work.**

* **License terms**: The portable executable, manuals, and `interfaces/` kit are released under **[Apache License 2.0](./LICENSE)**. Source code is maintained privately and is not published in this repository.
* **Required files when redistributing**: Keep [`LICENSE`](./LICENSE), [`NOTICE`](./NOTICE), and [`THIRD_PARTY_NOTICES.txt`](./THIRD_PARTY_NOTICES.txt) with any redistributed copy.
* **Trademarks and disclaimer**: `GoDOCXEDIT` and `GoXEDIT` marks remain reserved by the author (see [`NOTICE`](./NOTICE)). This software is provided AS IS under Apache License 2.0—back up your files before running batch conversions or automated updates.
