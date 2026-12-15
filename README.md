# GoDOCXEDIT — 免裝 Office、100% 離線的單檔現代 `.docx` 編輯器與內建 CLI／MCP 引擎

> **語言導覽 / Language**：[繁體中文介紹](#一核心特色與下載) | [English Overview](#english-overview) | [快速入門手冊 (繁體中文)](./Quick_Start_Manual_zh-TW.md) | [Quick Start (English)](./Quick_Start_Manual_en.md) | [AI 自動化與內建 MCP (AI Interface)](./interfaces/AI_INTERFACE.md) | [授權條款 (Apache-2.0)](./LICENSE)

**GoDOCXEDIT** 是免安裝 Office、完全不連網的單檔現代辦公文件工具（`v2.1.0`，Apache License 2.0）。它內建本機命令列（Headless CLI）與零依賴 `stdio` MCP Server（`GoDOCXEDIT.exe mcp`，讓外部 AI 代理直接讀寫本機 `.docx`），支援原地填入企業 Word 範本槽位（保留原版型與第二層複雜結構），也可選開啟微軟 Word 與 Google Docs 雙平台交集相容檢查，不含 VBA 與巨集。

---

## 一、 核心特色與下載

### 直接下載執行檔（Windows 10 / 11）
* 前往本倉庫 **[Releases 頁面](https://github.com/Lung2478/GoDOCXEDIT/releases/latest)** 下載最新版 **`GoDOCXEDIT.exe`**（免安裝單一執行檔，雙擊即用）。
* 發行包隨附 `Quick_Start_Manual_zh-TW.docx`、`Quick_Start_Manual_en.docx`、`Quick_Start_Manual_zh-TW.md`、`Quick_Start_Manual_en.md`、`LICENSE`、`NOTICE`、`THIRD_PARTY_NOTICES.txt`、`interfaces/`（AI 規格書、Skill、MCP 設定與範例腳本）與 `SHA256SUMS.txt` 校驗檔。
* 下載後可使用 PowerShell 核對校驗碼：`Get-FileHash .\GoDOCXEDIT.exe -Algorithm SHA256`。

### 功能支援邊界對照表

| 層級 | 支援範圍 | 行為說明 |
| :--- | :--- | :--- |
| **第一層（可編修核心）** | `.docx` 文字與段落、15 款安全字型四重綁定、7 種紙張與多節直橫混排、互動水平公分尺規、雙軌目錄、合併與巢狀表格、浮水印、300 DPI PNG、14 款向量圖形與磁吸箭頭、`.odt`/`.rtf`/`.html`/`.md`/`.txt` 雙向互轉與 PDF 列印 | 桌面畫面與 `convert` / `batch` 完整支援雙向編修與雙平台交集正規化。 |
| **第二層（原樣保留）** | 外部企業範本內的註解（`comments.xml`）、腳註／尾註、佈景主題、原生圖表等合法 XML 部件 | 無頭 `bind-slots` 直接原地修補正文槽位，其餘部件位元級原樣保留；`audit` 會主動提示，避免誤用 `convert` 重製。 |
| **第三層（明文不做）** | VBA 巨集（`.docm`）、OLE 舊物件、舊式二進位 `.doc` 檔、SmartArt 結構編輯 | `audit` / `check` 立即標記為 `ERROR`，絕不執行巨集亦不覆寫原檔。 |

### 核心亮點
1. **無頭範本槽位原地填值（`bind-slots` / `godocxedit_bind_slots`）**：
   * 不開視窗即可替換 `.docx` 正文文字槽（`<w:sdt>` 或安全合併 `<w:r>`）、規則表格槽（支援 `GoXEDIT_TRANSFER_V1` v1.0／v1.1 樣式去重）與 300 DPI 圖片槽（自動配發全新 `rId` 與整數 EMUs），保留原範本第二層結構。
2. **雙模式檢查門禁與安全防線（`contractVersion: "1.5"`）**：
   * `check` / `audit` 預設採 `--profile mainstream`（只抓真錯誤與第三層排除項），需要嚴查微軟 Word 與 Google Docs 雙平台交集時加上 `--profile strict-intersection`。
   * 內建 6 個零依賴 MCP 工具（`godocxedit_info`、`godocxedit_audit`、`godocxedit_check`、`godocxedit_convert`、`godocxedit_batch`、`godocxedit_bind_slots`），強制雙階段 SHA-256 檔案指紋防覆寫鎖（`CONFLICT`，退出碼 `2`）、`FILE_LOCKED` 偵測與 `4,096` 位元組出口自動外溢保護。
3. **1:1 實體紙張桌面編輯與七大格式互通**：
   * 內建 15 款雙平台交集安全字型（中英雙語系自動切分）、吸頂互動式水平公分尺規、整頁／無分頁模式、萬段長文視窗虛擬化與雙語快速入門手冊。

---

## 二、 給 AI 模型與自動化工作流的官方入口 (`interfaces/`)

* **完整 CLI 與 MCP 技術規格書**：[`interfaces/AI_INTERFACE.md`](./interfaces/AI_INTERFACE.md)
* **AI 代理人標準技能檔（Skill）**：[`interfaces/skills/godocxedit-operator/SKILL.md`](./interfaces/skills/godocxedit-operator/SKILL.md)
* **零 Python 單檔 MCP 掛載設定範例**：[`interfaces/mcp/mcp_config_example.json`](./interfaces/mcp/mcp_config_example.json)
* **安全批次重製範例腳本**：[`interfaces/examples/batch_rebuild.ps1`](./interfaces/examples/batch_rebuild.ps1) | [`interfaces/examples/batch_rebuild.py`](./interfaces/examples/batch_rebuild.py)

### 四套 GoXEDIT 並掛 MCP 設定範例（Antigravity / Claude Desktop / Cursor）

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

```powershell
# 1. 查詢版本、契約能力、支援格式與 15 款安全字型
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'info','--json','--report','.\info.json' -Wait -PassThru
Get-Content -Encoding UTF8 .\info.json

# 2. 唯讀盤點並探索範本槽位（不改動任何檔案）
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'audit','.\template.docx','--json','--report','.\audit.json' -Wait -PassThru

# 3. 依主流模式或嚴格雙平台交集執行 CI 檢查
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'check','.\legacy_docs','--profile','strict-intersection','--json','--report','.\check.json' -Wait -PassThru

# 4. 原地填入範本槽位並寫出至新檔案（保留原版型與第二層結構）
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'bind-slots','.\template.docx','--output','.\out\W50_report.docx','--bindings','.\bindings.json','--json','--report','.\bind.json' -Wait -PassThru
```

---

## 三、 授權條款 (License)

**個人與企業皆可免費使用與再散布本軟體執行檔及公開介面套件，無需付費或申請商業授權。**

* **授權方式**：本軟體發行檔（`GoDOCXEDIT.exe`）、說明手冊與 `interfaces/` AI 介面套件依 **[Apache License 2.0](./LICENSE)** 條款釋出（原始碼保留於私有開發倉，不在本倉庫公開）。
* **再散布時必留檔案**：請一併保留 [`LICENSE`](./LICENSE)、[`NOTICE`](./NOTICE) 與第三方元件致謝清單 [`THIRD_PARTY_NOTICES.txt`](./THIRD_PARTY_NOTICES.txt)。
* **商標與免責**：`GoDOCXEDIT` 與 `GoXEDIT` 名稱及標誌歸原作者保留（詳見 [`NOTICE`](./NOTICE)）；本軟體依 Apache-2.0 條款按現狀（AS IS）提供，批次處理或自動更新文件前請先備份原檔。

---

## English Overview

Single-file, 100% offline OpenXML `.docx` editor with a built-in CLI and MCP server (`GoDOCXEDIT.exe`, `v2.1.0`) — no Office install, no macros, and no cloud upload. It supports deterministic in-place template slot binding (`bind-slots`) and optional Microsoft Word and Google Docs intersection checks (`--profile mainstream | strict-intersection`).

* **Download Latest Portable Executable**: [GitHub Releases](https://github.com/Lung2478/GoDOCXEDIT/releases/latest)
* **Quick Start Manuals**: [Traditional Chinese](./Quick_Start_Manual_zh-TW.md) | [English](./Quick_Start_Manual_en.md)
* **AI Automation Interface, Skill & Built-in MCP Config**: [`interfaces/AI_INTERFACE.md`](./interfaces/AI_INTERFACE.md) | [`interfaces/skills/godocxedit-operator/SKILL.md`](./interfaces/skills/godocxedit-operator/SKILL.md) | [`interfaces/mcp/mcp_config_example.json`](./interfaces/mcp/mcp_config_example.json)
* **License**: Distributed as a portable binary and public AI interface bundle under **[Apache License 2.0](./LICENSE)** (free for personal and commercial use and redistribution, provided AS IS; source code is maintained privately). Retain [`LICENSE`](./LICENSE), [`NOTICE`](./NOTICE), and [`THIRD_PARTY_NOTICES.txt`](./THIRD_PARTY_NOTICES.txt) when redistributing.
