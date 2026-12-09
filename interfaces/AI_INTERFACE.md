# GoDOCXEDIT AI 自動化介面規格書（Built-in MCP ＋ Headless CLI）
# GoDOCXEDIT AI Interface Specification (Built-in MCP & Headless CLI)

> **適用版本**：`GoDOCXEDIT v2.0.0+`  
> **授權條款**：`Apache License 2.0`  
> **設計原則**：100% 離線單一執行檔、內建零依賴 `stdio` MCP Server（免裝 Python）、嚴格禁止覆寫原檔、原子寫入、標準 UTF-8 JSON 輸出。

---

## 一、 三模態單一執行檔入口 (Single-Executable Tri-Mode Entry)

同一支 `GoDOCXEDIT.exe` 依傳入參數自動分流，於 MCP 與 CLI 模式下絕不載入 `pywebview` 或彈出任何 GUI 視窗：

| 呼叫方式 | 模式 | 說明 |
| :--- | :---: | :--- |
| `GoDOCXEDIT.exe mcp` | **Built-in MCP** | 啟動行程內 `stdio` JSON-RPC 2.0 MCP Server（Protocol `2024-11-05`），毫秒級回應、免裝 Python。 |
| `GoDOCXEDIT.exe <info\|audit\|convert\|batch> ...` | **Headless CLI** | 無頭命令列執行並輸出結構化 JSON 與標準退出碼（`0 / 1 / 2`）。 |
| `GoDOCXEDIT.exe` 或 `GoDOCXEDIT.exe <file>` | **Desktop GUI** | 開啟離線多頁紙張桌面編輯視窗。 |

---

## 二、 四大不可違反安全鐵律與退出碼契約 (Mandatory Safety Guardrails)

1. **嚴禁覆寫原檔（Non-Overwrite Guardrail）**：`convert` 與 `batch` 一律強制要求獨立 `-o / --output` 路徑或資料夾；若目標檔等同來源檔，或目標資料夾等於／位於來源資料夾內部，立即拒絕執行並回傳退出碼 **`2`** 與 `"code": "NON_OVERWRITE_VIOLATION"`（MCP 回傳 `"isError": true`）。
2. **原子寫入（Atomic Write）**：所有輸出文件與 `--report <file.json>` 一律先寫入 `<target>.godocxedit.tmp` 再透過 `os.replace()` 原子替換。
3. **自動跳過鎖定與暫存檔**：目錄掃描自動忽略 `~$*` Office 鎖定檔、`*.tmp`、隱藏點檔／目錄以及 `.git` / `node_modules` / `.venv` / `venv` / `dist` / `build` / `__pycache__`。
4. **統一退出碼契約**：
   * `0`：全部成功（`status: "ok"`）。
   * `1`：部分或單一檔案讀取／轉換失敗（`status: "partial_error"` / `"error"`）。
   * `2`：參數錯誤、路徑不存在、不支援之字型或格式，或觸發 `NON_OVERWRITE_VIOLATION`。

---

## 三、 純內建單檔 MCP Server (`GoDOCXEDIT.exe mcp`)

### 1. 零 Python 掛載設定 (`interfaces/mcp/mcp_config_example.json`)

直接將下列設定加入 Antigravity、Claude Desktop、Cursor 或任何支援 `stdio` MCP 之客戶端：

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

### 2. 內建 4 大 MCP 工具定義

| 工具名稱 | 類型 | 必填參數 | 選填參數 | 用途說明 |
| :--- | :---: | :--- | :--- | :--- |
| **`godocxedit_info`** | 唯讀 | *(無)* | *(無)* | 查詢版本、Apache-2.0 授權、支援匯入／匯出格式、15 款安全字型與 14 款安全圖形。 |
| **`godocxedit_audit`** | 唯讀 | `input_path` | `recursive` (`true`), `extensions` | 唯讀盤點單檔或目錄，回傳 `summary` 與各檔 `notices[]`（絕不修改原檔）。 |
| **`godocxedit_convert`** | 安全寫入 | `input_file`, `output` | `format`, `cjk_font`, `latin_font`, `dry_run` (`false`) | 將單一文件正規化／轉檔至獨立 `output` 路徑，支援中英雙字型指定。 |
| **`godocxedit_batch`** | 安全寫入 | `input_dir`, `output` | `format` (`"docx"`), `recursive` (`true`), `extensions`, `cjk_font`, `latin_font`, `dry_run` (`false`) | 遞迴重製整個資料夾至獨立 `output` 目錄並鏡像子資料夾結構。 |

---

## 四、 Headless CLI 子指令完整規格

### 1. `info` — 查詢能力與安全字型白名單

```powershell
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'info','--json','--report','.\info.json' -Wait -PassThru
Get-Content -Encoding UTF8 .\info.json
```

關鍵回傳欄位：`app`、`version`、`license` (`"Apache-2.0"`)、`offline` (`true`)、`nonOverwriteGuardrail` (`true`)、`mcpCommand` (`["GoDOCXEDIT.exe", "mcp"]`)、`subcommands`、`supportedImportExtensions`、`supportedExportFormats`、`safeFonts`、`safeDrawingShapes`。

### 2. `audit` — 唯讀相容性盤點

```powershell
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'audit','.\legacy_docs','--json','--report','.\audit.json' -Wait -PassThru
```

參數：
- `input_path`：來源檔案或資料夾路徑。
- `--recursive` / `--no-recursive`：是否遞迴掃描子目錄（預設 `True`）。
- `--extensions`：逗號分隔副檔名過濾（如 `.docx,.odt,.rtf`）。
- `--json` / `--report <path>`：輸出結構化 JSON 與寫入原子報表檔。

### 3. `convert` — 單檔正規化與格式轉換

```powershell
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'convert','.\legacy.docx','--output','.\clean\legacy.docx','--cjk-font','Microsoft JhengHei','--latin-font','Calibri','--json','--report','.\convert.json' -Wait -PassThru
```

參數：
- `input_file`：來源檔案路徑（支援 `.docx`, `.odt`, `.rtf`, `.html`, `.htm`, `.txt`, `.md`）。
- `-o`, `--output` *(必填)*：獨立輸出檔案路徑或獨立資料夾（嚴禁與 `input_file` 相同）。
- `--format`：目標格式（`docx`, `odt`, `rtf`, `html`, `md`, `txt`；預設依輸出副檔名或 `docx`）。
- `--cjk-font` / `--latin-font`：可選指定 15 款雙平台交集安全字型。
- `--dry-run`：僅預覽轉換分析與檢查防覆寫，不實際寫出檔案。

### 4. `batch` — 資料夾遞迴安全批次重製

```powershell
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'batch','.\legacy_docs','--output','.\clean_docs','--format','docx','--cjk-font','Microsoft JhengHei','--latin-font','Calibri','--json','--report','.\batch.json' -Wait -PassThru
```

參數：
- `input_dir`：來源資料夾路徑。
- `-o`, `--output` *(必填)*：完全獨立於 `input_dir` 之外的目標輸出資料夾。
- `--format`：目標輸出格式（預設 `docx`）。
- `--recursive` / `--no-recursive`、`--extensions`、`--cjk-font`、`--latin-font`、`--dry-run`、`--json`、`--report`。

---

## 五、 15 款 Microsoft Word ∩ Google Docs 交集安全字型 (`SAFE_FONTS`)

| 語系分類 | 合法字型名稱 |
| :--- | :--- |
| **繁體中文 CJK (3)** | `Microsoft JhengHei`, `PMingLiU`, `DFKai-SB` |
| **西文無襯線 (7)** | `Calibri`, `Arial`, `Arial Black`, `Verdana`, `Tahoma`, `Trebuchet MS`, `Impact` |
| **西文襯線 (4)** | `Times New Roman`, `Georgia`, `Cambria`, `Garamond` |
| **西文等寬 (1)** | `Courier New` |

> **Windows PowerShell 同步執行提醒**：因 `GoDOCXEDIT.exe` 為 Windows GUI 單一執行檔（`--windowed`），於 PowerShell 呼叫 Headless CLI 時建議一律搭配 `Start-Process -Wait -PassThru`（或 Python `subprocess.run`）並指定 `--json --report <path.json>`，確保同步等待完成並穩定讀取完整 UTF-8 JSON 報告。
