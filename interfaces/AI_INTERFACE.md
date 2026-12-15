# GoDOCXEDIT AI 自動化介面規格書（Built-in MCP ＋ Headless CLI）
# GoDOCXEDIT AI Interface Specification (Built-in MCP & Headless CLI)

> **適用版本**：`GoDOCXEDIT v2.1.0`（契約版號 `contractVersion: "1.5"`）  
> **授權條款**：`Apache License 2.0`（發佈單一執行檔與本 `interfaces/` 套件；個人與企業皆可免費使用與再散布，原始碼保留於私有開發倉）  
> **設計原則**：100% 離線單一執行檔、內建零依賴 `stdio` MCP Server（免裝 Python）、雙階段檔案指紋防覆寫鎖、4 KB MCP 出口外溢保護、原地 XML 槽位填值與標準 UTF-8 JSON 輸出。

---

## 一、 三模態單一執行檔入口 (Single-Executable Tri-Mode Entry)

同一支 `GoDOCXEDIT.exe` 依傳入參數自動分流，於 MCP 與 CLI 模式下絕不載入 `pywebview` 或彈出任何視窗：

| 呼叫方式 | 模式 | 說明 |
| :--- | :---: | :--- |
| `GoDOCXEDIT.exe mcp` | **Built-in MCP** | 啟動行程內 `stdio` JSON-RPC 2.0 MCP Server（Protocol `2024-11-05`），提供 6 個工具與 4 KB 出口自動外溢保護。 |
| `GoDOCXEDIT.exe <info\|audit\|check\|convert\|batch\|bind-slots> ...` | **Headless CLI** | 無頭命令列執行並輸出統一信封 JSON 與標準退出碼（`0 / 1 / 2`）。 |
| `GoDOCXEDIT.exe` 或 `GoDOCXEDIT.exe <file>` | **Desktop GUI** | 開啟離線多頁紙張桌面編輯視窗（採 `authToken` 驗證之 4-byte 長度前綴本機 IPC）。 |

---

## 二、 安全鐵律、雙階段檔案指紋鎖與退出碼契約 (Mandatory Safety Guardrails)

1. **雙重防覆寫保護**：
   * **不覆寫來源檔**：單檔寫入（`convert`、`bind-slots`）禁止 `realpath(output) == realpath(input)`（允許於同資料夾另存不同檔名如 `W50_report_r02.docx`）；目錄批次（`batch`）禁止 `output` 等於或位於 `input_dir` 內部。違反一律回退出碼 **`2`** 與 `"code": "NON_OVERWRITE_VIOLATION"`（同時回 `"errorCode"`）。
   * **不覆寫人類改過的目標檔**：`bind-slots` 更新已存在的 `--output` 時，必須同時帶入 `--allow-update-target`（MCP：`allow_update_target: true`）與相符的 `--expected-sha256`（MCP：`expected_sha256`）。系統於進場與 `os.replace()` 前做雙階段雜湊核對，不符即回退出碼 **`2`**、`"code": "CONFLICT"` 與磁碟現有指紋 `"actualSha256"`。
2. **檔案鎖偵測與安全原子寫入**：所有寫入一律先寫同目錄唯一隨機暫存檔 `<target>.<pid>.<hex>.godocxedit.tmp` 再透過 `os.replace()` 原子替換並於 `finally` 清理；遇作業系統鎖檔（`PermissionError`）回傳退出碼 **`2`**、`"code": "FILE_LOCKED"`、`"retryable": true`。
3. **本機交換夾沙箱與 4 KB MCP 出口上限**：
   * 交換夾預設為 `%TEMP%/goxedit_bus/<run_id>/`（可用 `GOXEDIT_BUS_DIR` 覆寫，24 小時惰性自動清理）。`run_id` 限制 `^[A-Za-z0-9._-]{1,64}$`；讀取 `chart-v1` 的 `pngPath` 強制限制為相對路徑且真實路徑位於 `assets/` 內，違反回 `BUS_PATH_VIOLATION`（退出碼 `2`）。
   * 單次 MCP 工具回傳硬上限 `4,096` UTF-8 位元組；超標時自動把完整報告原子寫入交換夾並回傳 `truncated: true`、`fullReportPath`、`fullReportSha256`。
4. **統一退出碼契約**：
   * `0`：全部成功（`status: "ok"`）。
   * `1`：`check` 檢出阻斷問題（`status: "issues_found"`），或部分／單檔讀取轉換失敗（`status: "partial_error"` / `"error"`）。
   * `2`：參數錯誤、路徑不存在、格式不支援，或觸發 `NON_OVERWRITE_VIOLATION`、`CONFLICT`、`FILE_LOCKED`、`SLOT_NOT_FOUND`、`TABLE_SCHEMA_MISMATCH`、`BUS_PATH_VIOLATION`、`ZIP_LIMIT_EXCEEDED`。

> **操作提醒**：請於 AI 執行 `bind-slots` 或 `convert` 更新既有成品檔前，先關閉在桌面畫面開啟中的該分頁，避免背景自動存檔覆寫成品。

---

## 三、 純內建單檔 MCP Server (`GoDOCXEDIT.exe mcp`)

### 1. 零 Python 掛載設定 (`interfaces/mcp/mcp_config_example.json`)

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

### 2. 內建 6 大 MCP 工具定義

| 工具名稱 | 類型 | 必填參數 | 選填參數 | 用途說明 |
| :--- | :---: | :--- | :--- | :--- |
| **`godocxedit_info`** | 唯讀 | *(無)* | *(無)* | 查詢版號 (`2.1.0`)、契約 (`1.5`)、三層能力摘要、支援格式與 15 款安全字型。 |
| **`godocxedit_audit`** | 唯讀 | `input_path` | `profile`, `recursive`, `extensions`, `run_id` | 唯讀盤點相容性與 ZIP 第二／三層部件；掃描單一 `.docx` 時回傳 `slots[]`。 |
| **`godocxedit_check`** | 唯讀門禁 | `input_path` | `profile`, `recursive`, `extensions`, `run_id` | 依 `--profile mainstream`（預設）或 `strict-intersection` 判定退出碼 `0`/`1`。 |
| **`godocxedit_convert`** | 安全寫入 | `input_file`, `output` | `format`, `cjk_font`, `latin_font`, `expected_sha256`, `allow_update_target`, `run_id`, `dry_run` | 單檔雙平台交集正規化與格式轉換至獨立路徑。 |
| **`godocxedit_batch`** | 安全寫入 | `input_dir`, `output` | `format`, `recursive`, `extensions`, `cjk_font`, `latin_font`, `allow_update_target`, `run_id`, `dry_run` | 遞迴重製資料夾至獨立目標目錄並鏡像結構。 |
| **`godocxedit_bind_slots`** | 原地填值 | `template_file`, `output`, `bindings` | `expected_sha256`, `allow_update_target`, `run_id`, `strict_slots`, `dry_run` | 純 `lxml` 原地替換正文文字、規則表格與 300 DPI 圖片槽位，完整保留第二層結構。 |

---

## 四、 `bind-slots` 槽位標記與 CLI 範例

### 1. 支援的三類正文槽位標記（`word/document.xml`）
1. **文字槽位（`kind: "text"`）**：優先配對內容控制項 `<w:sdtPr><w:tag w:val="goxedit:text=<id>"/>`；次選安全合併同格式 `<w:r>` 替換 `{{goxedit:text=<id>}}`（自動忽略 `w:rsid*` 與 `<w:proofErr>`，遇超連結／書籤／欄位代碼即停）。
2. **規則表格槽位（`kind: "table"`）**：配對 `<w:tblPr><w:tblDescription w:val="goxedit:table=<id>"/>`（避開系統前綴 `GoDOCXEDIT_*`）。支援 `GoXEDIT_TRANSFER_V1` v1.0 內聯與 v1.1 `styles[]` 去重格式；保留 `<w:tblHeader/>` 表頭，欄數不符或資料列含 `vMerge` 時原子中止回 `TABLE_SCHEMA_MISMATCH`。
3. **圖片／圖表槽位（`kind: "chart"`）**：配對 `<wp:docPr descr="goxedit:chart=<id>"/>`（避開 `GoDOCXEDIT_DRAWING:`）。讀取 `chart-v1` 的受沙箱 `pngPath`，一律配置全新 `rId` 與唯一 `word/media/` PNG 檔名並以整數 EMUs 等比更新尺寸。

### 2. CLI 快速範例

```powershell
# 探索單一範本槽位
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'audit','.\tpl.docx','--json','--report','.\audit.json' -Wait -PassThru

# 依主流模式或嚴格雙平台交集執行檢查
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'check','.\docs','--profile','mainstream','--json','--report','.\check.json' -Wait -PassThru
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'check','.\docs','--profile','strict-intersection','--json','--report','.\check_strict.json' -Wait -PassThru

# 原地填入槽位（更新既有檔案時必帶 --allow-update-target 與 --expected-sha256）
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'bind-slots','.\tpl.docx','--output','.\out\W50_report.docx','--bindings','.\bindings.json','--json','--report','.\bind.json' -Wait -PassThru
```

---

## 五、 15 款 Microsoft Word ∩ Google Docs 交集安全字型 (`SAFE_FONTS`)

| 語系分類 | 合法字型名稱 |
| :--- | :--- |
| **繁體中文 CJK (3)** | `Microsoft JhengHei`, `PMingLiU`, `DFKai-SB` |
| **西文無襯線 (7)** | `Calibri`, `Arial`, `Arial Black`, `Verdana`, `Tahoma`, `Trebuchet MS`, `Impact` |
| **西文襯線 (4)** | `Times New Roman`, `Georgia`, `Cambria`, `Garamond` |
| **西文等寬 (1)** | `Courier New` |
