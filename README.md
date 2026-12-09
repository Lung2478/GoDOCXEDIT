# GoDOCXEDIT — 離線商務文件編輯器與 AI 批次轉換引擎 (Offline Word & Google Docs Compatible Document Editor)

> **語言導覽 / Language**：[繁體中文介紹](#一核心特色與下載) | [English Overview](#english-overview) | [快速入門手冊 (繁體中文)](./Quick_Start_Manual_zh-TW.md) | [Quick Start (English)](./Quick_Start_Manual_en.md) | [AI 自動化與內建 MCP (AI Interface)](./interfaces/AI_INTERFACE.md) | [從原始碼建置](#三從原始碼建置與測試-build-from-source) | [授權條款 (Apache-2.0)](./LICENSE)

**GoDOCXEDIT** 是 **GoXEDIT** 離線生產力工具家族旗下的開源單一執行檔商務文件編輯器，採 **Python PyWebView (Edge WebView2) + React 19 + TypeScript + Vite** 打造。本軟體嚴格鎖定 **Microsoft Word 與 Google Docs 的雙平台交集**，確保編修或重製完成的 `.docx` 文件於雙平台來回開啟皆維持字型、版面、表格、目錄、浮水印與向量繪圖一致。**免安裝、100% 離線運作、零雲端遙測**，並在單一執行檔內直接內建 **無頭命令列接口（Headless CLI）** 與 **零依賴 `stdio` MCP Server（`GoDOCXEDIT.exe mcp`）**，讓個人、團隊與 AI 代理免裝 Python 即可安全盤點與批次轉換 Office 文件。

---

## 一、 核心特色與下載

### 直接下載執行檔（Windows 10 / 11）
* 前往本倉庫 **[Releases 頁面](https://github.com/Lung2478/GoDOCXEDIT/releases/latest)** 下載最新版 **`GoDOCXEDIT.exe`**（免安裝單一執行檔，雙擊即用）。
* 發行包隨附 `Quick_Start_Manual_zh-TW.docx`、`Quick_Start_Manual_en.docx`、`Quick_Start_Manual_zh-TW.md`、`Quick_Start_Manual_en.md`、`LICENSE`、`NOTICE`、`THIRD_PARTY_NOTICES.txt`、`interfaces/`（AI 規格書、Skill、MCP 設定與範例腳本）與 `SHA256SUMS.txt` 校驗檔。

### 核心亮點
1. **15 款雙平台交集安全字型 ＋ 中英雙語系自動切分**：
   * 內建 3 款繁體中文字型（`Microsoft JhengHei` 微軟正黑體、`PMingLiU` 新細明體、`DFKai-SB` 標楷體）與 12 款跨平台西文字型（`Calibri`、`Arial`、`Arial Black`、`Verdana`、`Tahoma`、`Trebuchet MS`、`Impact`、`Times New Roman`、`Georgia`、`Cambria`、`Garamond`、`Courier New`）。
   * 中英混排自動依語系切分文字區段並寫入完整四重字型槽位綁定，徹底消除 Word 與 Google Docs 間的字型跳號。
2. **七大格式雙向互通與 1:1 實體紙張排版**：
   * 預設儲存標準 `.docx`；支援開啟／匯入與另存／匯出 `.docx`、`.odt`、`.rtf`、`.html`、`.md`、`.txt`，以及 `Ctrl + P` 1:1 零誤差預覽列印與 `.pdf` 匯出。
   * 支援整頁模式（`A3`~`A5`、`B4`~`B5`、`Letter`、`Legal`）與無分頁模式（`Pageless`）切換、同檔多節獨立直向／橫向混排、1~3 欄版面、頁首頁尾與首頁不同、萬段長文視窗虛擬化與跨頁自動續接。
3. **吸頂互動式水平尺規與高階商務元件**：
   * 內建吸頂公分（`cm`）互動水平尺規：支援拖曳左右頁邊界、Google Docs 風格醒目藍四向段落縮排（首行／左縮排／凸排／右縮排，支援 `Ctrl + A` 全選批次套用）、表格相鄰欄寬互補拖曳、`0.25 cm` 格點吸附／`Alt` 自由微調與貫穿紙張垂直虛線對齊線。
   * 完整支援原生互動目錄（保留原頁碼超連結或動態大綱）、跨欄跨列合併與巢狀表格、文字／圖片浮水印、單格底色提示框、300 DPI `.png` 圖片正規化，以及 14 款幾何圖形 ＋ 4 種磁吸連結線／箭頭之嵌入式向量繪圖畫布。
4. **AI-Ready 單檔內建 MCP 與無頭 CLI（全面防覆寫原檔）**：
   * **內建 MCP (`GoDOCXEDIT.exe mcp`)**：免裝 Python，直接於 Antigravity / Claude Desktop / Cursor 掛載 4 個工具（`godocxedit_info`、`godocxedit_audit`、`godocxedit_convert`、`godocxedit_batch`）。
   * **統一 Headless CLI**：直接呼叫 `info` / `audit` / `convert` / `batch`，強制要求獨立 `--output` 嚴禁覆寫原檔（`NON_OVERWRITE_VIOLATION`，退出碼 `2`），自動略過 `~$*` 與 `*.tmp` 並輸出標準 UTF-8 JSON。

---

## 二、 給 AI 模型與自動化工作流的官方入口 (`interfaces/`)

* **完整 CLI 與 MCP 技術規格書**：[`interfaces/AI_INTERFACE.md`](./interfaces/AI_INTERFACE.md)
* **AI 代理人標準技能檔（Skill）**：[`interfaces/skills/godocxedit-operator/SKILL.md`](./interfaces/skills/godocxedit-operator/SKILL.md)
* **零 Python 單檔 MCP 掛載設定範例**：[`interfaces/mcp/mcp_config_example.json`](./interfaces/mcp/mcp_config_example.json)
* **安全批次重製範例腳本**：[`interfaces/examples/batch_rebuild.ps1`](./interfaces/examples/batch_rebuild.ps1) | [`interfaces/examples/batch_rebuild.py`](./interfaces/examples/batch_rebuild.py)

```powershell
# 1. 查詢版本、授權、支援格式與 15 款安全字型
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'info','--json','--report','.\info.json' -Wait -PassThru
Get-Content -Encoding UTF8 .\info.json

# 2. 唯讀盤點資料夾相容性風險（不改動任何檔案）
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'audit','.\legacy_docs','--json','--report','.\audit.json' -Wait -PassThru

# 3. 一站式安全批次重製至獨立輸出目錄（絕不覆寫原檔）
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'batch','.\legacy_docs','--output','.\rebuilt_clean','--cjk-font','Microsoft JhengHei','--latin-font','Calibri','--json','--report','.\batch.json' -Wait -PassThru
```

---

## 三、 從原始碼建置與測試 (Build from Source)

### 環境需求
* **Windows 10 / 11**（內建 Edge WebView2 Runtime）
* **Node.js 20+**（建議 22+）
* **Python 3.12+**

### 建置、測試與單檔打包指令

```powershell
# 1. 安裝前端相依套件並編譯離線靜態包 (frontend/dist)
npm ci --prefix .\frontend
npm run build --prefix .\frontend

# 2. 建立 Python 虛擬環境並安裝相依套件
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# 3. 執行自動化驗證測試套件（含 CLI 防覆寫與內建 MCP stdio 聯測）
.\.venv\Scripts\python.exe .\_scripts_and_tool\Testing_and_Debugging\test_suite.py

# 4. 直接從原始碼啟動開發視窗
.\.venv\Scripts\python.exe .\backend_shell\main.py

# 5. 打包單一執行檔與發行隨附檔至 dist/GoDOCXEDIT.exe
.\.venv\Scripts\python.exe .\_scripts_and_tool\Build_and_Packaging\build_exe.py
```

### 專案目錄結構
* `backend_shell/`：Python PyWebView 桌面殼層（`main.py`、`api.py`）、OpenXML 雙向轉換引擎（`docx_engine.py`、`openxml_compat.py`、`manual_builder.py`）、統一無頭 CLI（`cli_runner.py`）、內建 `stdio` MCP Server（`mcp_server.py`）與品牌圖示。
* `frontend/`：React 19 + TypeScript + Vite 前端多頁紙張編輯器、吸頂互動水平尺規與嵌入式向量繪圖核心。
* `interfaces/`：統一 AI 介面套件（`AI_INTERFACE.md`、`mcp/mcp_config_example.json`、`skills/godocxedit-operator/SKILL.md`、`examples/`）。
* `_scripts_and_tool/`：單檔打包（`build_exe.py`）、圖示生成（`icon_gen.py`）與自動化測試套件（`test_suite.py`）。

---

## 四、 授權條款 (License)

本專案採用 **[Apache License 2.0](./LICENSE)** 開源授權釋出，詳細版權與商標聲明見 [`NOTICE`](./NOTICE)，內嵌之第三方開源元件致謝清單見 [`THIRD_PARTY_NOTICES.txt`](./THIRD_PARTY_NOTICES.txt)。

---

## English Overview

**GoDOCXEDIT** is an open-source, portable, single-file, **offline** business document editor built with **Python PyWebView (Edge WebView2) + React 19 + TypeScript + Vite**. Strictly designed around the **Microsoft Word and Google Docs mutual intersection**, it guarantees consistent typography, multi-section portrait/landscape layouts, complex merged tables, native TOCs, watermarks, interactive horizontal ruler indents, and vector drawings across both platforms — while embedding both a **Headless CLI** (with strict non-overwrite `--output` guardrails) and a **built-in zero-dependency `stdio` MCP Server (`GoDOCXEDIT.exe mcp`)** directly inside the single executable.

* **Download Latest Portable Executable**: [GitHub Releases](https://github.com/Lung2478/GoDOCXEDIT/releases/latest)
* **Quick Start Manuals**: [Traditional Chinese](./Quick_Start_Manual_zh-TW.md) | [English](./Quick_Start_Manual_en.md)
* **AI Automation Interface, Skill & Built-in MCP Config**: [`interfaces/AI_INTERFACE.md`](./interfaces/AI_INTERFACE.md) | [`interfaces/skills/godocxedit-operator/SKILL.md`](./interfaces/skills/godocxedit-operator/SKILL.md) | [`interfaces/mcp/mcp_config_example.json`](./interfaces/mcp/mcp_config_example.json)
* **License**: [Apache License 2.0](./LICENSE) | [`NOTICE`](./NOTICE) | [`THIRD_PARTY_NOTICES.txt`](./THIRD_PARTY_NOTICES.txt)

### Quick Build & Test (Windows)

```powershell
npm ci --prefix .\frontend
npm run build --prefix .\frontend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe .\_scripts_and_tool\Testing_and_Debugging\test_suite.py
.\.venv\Scripts\python.exe .\_scripts_and_tool\Build_and_Packaging\build_exe.py
```
