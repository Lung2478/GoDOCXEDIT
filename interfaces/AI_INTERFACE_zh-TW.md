# GoDOCXEDIT AI 自動化介面規格書

> **語言切換**：[English](./AI_INTERFACE_en.md) | **繁體中文**  
> **適用版本**：`GoDOCXEDIT v2.1.0`（契約版號 `contractVersion: "1.5"`）  
> **授權條款**：`Apache License 2.0`（釋出單一執行檔與本套件；個人與企業皆可免費使用與再散布，原始碼保留於私有開發倉）

**同一支離線單檔 `GoDOCXEDIT.exe` 同時內建模型上下文協議（MCP）伺服器與無頭命令列（CLI），不需安裝 Python，即可讓外部 AI 安全讀寫本機 `.docx` 並防範覆寫風險。**

---

## 一、 單一執行檔三種啟動模式

`GoDOCXEDIT.exe` 會依傳入參數自動分流。執行 MCP 與 CLI 時絕不載入桌面視窗元件，也不會彈出畫面：

| 呼叫方式 | 模式 | 行為說明 |
| :--- | :--- | :--- |
| `GoDOCXEDIT.exe mcp` | 內建 MCP | 啟動行程內標準輸入輸出（`stdio`）JSON-RPC 2.0 伺服器（協定 `2024-11-05`），提供 6 個工具與 4 KB 出口外溢保護。 |
| `GoDOCXEDIT.exe <info\|audit\|check\|convert\|batch\|bind-slots> ...` | 無頭 CLI | 背景執行並輸出標準 UTF-8 JSON 信封與統一退出碼（`0 / 1 / 2`）。 |
| `GoDOCXEDIT.exe` 或 `GoDOCXEDIT.exe <file>` | 桌面介面 | 開啟離線多頁編輯視窗，採隨機驗證權杖（`authToken`）與 4 位元組長度前綴之本機跨行程通訊（IPC）。 |

---

## 二、 安全鐵律、檔案指紋鎖與退出碼

1. **禁止覆寫來源檔**：
   * 單檔寫入（`convert`、`bind-slots`）禁止輸出路徑與來源檔相同（允許同資料夾另存不同檔名，如 `W50_report_r02.docx`）。
   * 資料夾批次（`batch`）禁止輸出目錄等於或位於來源目錄內部。
   * 違反時一律回傳退出碼 **`2`** 與 `"code": "NON_OVERWRITE_VIOLATION"`（同時附 `"errorCode"`）。
2. **禁止覆寫人工修改過的目標檔**：
   * `bind-slots` 若要更新已存在的 `--output` 檔案，必須同時提供 `--allow-update-target`（MCP 參數 `allow_update_target: true`）與相符的檔案指紋（SHA-256，`--expected-sha256` / `expected_sha256`）。
   * 系統會在進場與原子替換前做雙階段核對；只要雜湊不符，立即拒寫並回傳退出碼 **`2`**、`"code": "CONFLICT"` 與磁碟最新指紋 `"actualSha256"`。
3. **鎖檔偵測與原子寫入**：
   * 所有檔案寫入皆先寫至同目錄唯一隨機暫存檔 `<target>.<pid>.<hex>.godocxedit.tmp`，再以 `os.replace()` 原子替換，並於結束時清理殘檔。
   * 遇到作業系統鎖檔（`PermissionError`）回傳退出碼 **`2`**、`"code": "FILE_LOCKED"` 與 `"retryable": true`。
4. **本機交換夾沙箱與 4 KB MCP 回應上限**：
   * 交換夾預設為 `%TEMP%/goxedit_bus/<run_id>/`（可用環境變數 `GOXEDIT_BUS_DIR` 覆寫，逾 24 小時自動清理）。
   * `run_id` 僅允許 `^[A-Za-z0-9._-]{1,64}$`；讀取 `chart-v1` 的 `pngPath` 強制為相對路徑且真實路徑必須落在 `assets/` 內，違反回 `BUS_PATH_VIOLATION`（退出碼 `2`）。
   * 單次 MCP 回傳硬上限為 `4,096` UTF-8 位元組；超標時會自動將完整報表原子寫入交換夾，並回傳 `truncated: true`、`fullReportPath` 與 `fullReportSha256`。
5. **統一退出碼**：
   * `0`：全部成功（`status: "ok"`）。
   * `1`：`check` 檢出阻斷問題（`status: "issues_found"`），或單檔／部分檔案處理失敗（`status: "error"` / `"partial_error"`）。
   * `2`：參數錯誤、路徑不存在、格式不支援，或觸發安全攔截（`NON_OVERWRITE_VIOLATION`、`CONFLICT`、`FILE_LOCKED`、`SLOT_NOT_FOUND`、`TABLE_SCHEMA_MISMATCH`、`BUS_PATH_VIOLATION`、`ZIP_LIMIT_EXCEEDED`）。

> **操作提醒**：請在 AI 執行 `bind-slots` 或 `convert` 更新既有成品前，先關閉桌面編輯器中開啟的該分頁，避免背景自動儲存覆蓋 AI 產出。

---

## 三、 內建 MCP 伺服器（`GoDOCXEDIT.exe mcp`）

### 1. 免裝 Python 的掛載設定（`interfaces/mcp/mcp_config_example.json`）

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

### 2. 六大內建工具清單

| 工具名稱 | 性質 | 必填參數 | 選填參數 | 用途說明 |
| :--- | :--- | :--- | :--- | :--- |
| **`godocxedit_info`** | 唯讀 | 無 | 無 | 查詢版號（`2.1.0`）、契約（`1.5`）、三層支援範圍、支援格式與 15 款安全字型。 |
| **`godocxedit_audit`** | 唯讀 | `input_path` | `profile`, `recursive`, `extensions`, `run_id` | 唯讀盤點相容性與 ZIP 第二、三層部件；掃描單一 `.docx` 時附回 `slots[]`。 |
| **`godocxedit_check`** | 唯讀門禁 | `input_path` | `profile`, `recursive`, `extensions`, `run_id` | 依 `--profile mainstream`（預設）或 `strict-intersection` 判定退出碼 `0` 或 `1`。 |
| **`godocxedit_convert`** | 安全寫入 | `input_file`, `output` | `format`, `cjk_font`, `latin_font`, `expected_sha256`, `allow_update_target`, `run_id`, `dry_run` | 單檔轉為雙平台交集相容格式並寫至獨立路徑。 |
| **`godocxedit_batch`** | 安全寫入 | `input_dir`, `output` | `format`, `recursive`, `extensions`, `cjk_font`, `latin_font`, `allow_update_target`, `run_id`, `dry_run` | 遞迴重製整個資料夾至獨立目標目錄並保留子目錄結構。 |
| **`godocxedit_bind_slots`** | 原地填值 | `template_file`, `output`, `bindings` | `expected_sha256`, `allow_update_target`, `run_id`, `strict_slots`, `dry_run` | 直接以 XML 原地替換正文文字、規則表格與 300 DPI 圖片槽位，完整保留第二層結構。 |

---

## 四、 槽位標記規範與 CLI 範例

### 1. 正文支援的三類槽位標記（`word/document.xml`）

1. **文字槽位（`kind: "text"`）**：優先配對內容控制項 `<w:sdtPr><w:tag w:val="goxedit:text=<id>"/>`；次選安全合併同格式文字區段替換 `{{goxedit:text=<id>}}`（自動忽略 `w:rsid*` 與 `<w:proofErr>`，遇超連結、書籤或欄位代碼即停）。
2. **規則表格槽位（`kind: "table"`）**：配對 `<w:tblPr><w:tblDescription w:val="goxedit:table=<id>"/>`（避開系統前綴 `GoDOCXEDIT_*`）。支援 `GoXEDIT_TRANSFER_V1` v1.0 內聯與 v1.1 `styles[]` 去重格式；保留 `<w:tblHeader/>` 表頭，欄數不符或資料列含垂直合併（`vMerge`）時原子中止並回傳 `TABLE_SCHEMA_MISMATCH`。
3. **圖片／圖表槽位（`kind: "chart"`）**：配對 `<wp:docPr descr="goxedit:chart=<id>"/>`（避開 `GoDOCXEDIT_DRAWING:`）。讀取 `chart-v1` 的受沙箱 `pngPath`，一律配置全新 `rId` 與唯一 `word/media/` PNG 檔名，並以整數 OpenXML 單位（EMUs）等比更新尺寸。

### 2. CLI 快速範例（PowerShell）

```powershell
# 探索單一範本內的槽位
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'audit','.\tpl.docx','--json','--report','.\audit.json' -Wait -PassThru

# 依主流模式或嚴格雙平台交集執行檢查
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'check','.\docs','--profile','mainstream','--json','--report','.\check.json' -Wait -PassThru
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'check','.\docs','--profile','strict-intersection','--json','--report','.\check_strict.json' -Wait -PassThru

# 原地填入槽位（更新既有檔案時必帶 --allow-update-target 與 --expected-sha256）
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'bind-slots','.\tpl.docx','--output','.\out\W50_report.docx','--bindings','.\bindings.json','--json','--report','.\bind.json' -Wait -PassThru
```

---

## 五、 15 款雙平台交集安全字型

| 語系分類 | 字型名稱（寫入 `.docx` 時使用之合法字型原名） |
| :--- | :--- |
| **繁體中文（3 款）** | `Microsoft JhengHei`（微軟正黑體）、`PMingLiU`（新細明體）、`DFKai-SB`（標楷體） |
| **西文無襯線（7 款）** | `Calibri`、`Arial`、`Arial Black`、`Verdana`、`Tahoma`、`Trebuchet MS`、`Impact` |
| **西文襯線（4 款）** | `Times New Roman`、`Georgia`、`Cambria`、`Garamond` |
| **西文等寬（1 款）** | `Courier New` |
