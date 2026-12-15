# GoDOCXEDIT — 免裝 Office、完全離線的單檔文件編輯器與內建自動化引擎

> **語言切換**：[English](./README.md) | **繁體中文**  
> **快速連結**：[快速入門手冊](./Quick_Start_Manual_zh-TW.md) | [AI 自動化介面規格書](./interfaces/AI_INTERFACE_zh-TW.md) | [AI 操作技能檔](./interfaces/skills/godocxedit-operator/SKILL.md) | [授權條款](./LICENSE)

**GoDOCXEDIT（`v2.1.0`）是專為 Windows 設計的離線單檔 `.docx` 編輯器，免安裝 Office、完全不連網、也不含巨集。** 同一個執行檔直接內建無頭命令列（CLI）與零依賴的模型上下文協議（MCP）伺服器（`GoDOCXEDIT.exe mcp`），讓外部 AI 代理可在本機安全盤點文件、原地填入 Word 範本，並視需要開啟微軟 Word 與 Google Docs 雙平台交集檢查。

---

## 一、 下載與校驗（Windows 10 / 11）

1. 前往 **[最新發行頁](https://github.com/Lung2478/GoDOCXEDIT/releases/latest)** 下載 **`GoDOCXEDIT.exe`**，雙擊即可啟動，不需安裝。
2. 發行包隨附中英文快速入門手冊（`.docx` 與 `.md`）、授權與致謝檔（`LICENSE`、`NOTICE`、`THIRD_PARTY_NOTICES.txt`）、`interfaces/` AI 套件與檔案指紋（SHA-256）校驗檔 `SHA256SUMS.txt`。
3. 下載後可在 PowerShell 執行以下指令核對 SHA-256 校驗碼：

```powershell
Get-FileHash .\GoDOCXEDIT.exe -Algorithm SHA256
```

---

## 二、 支援範圍對照表

| 層級 | 支援範圍 | 實際行為 |
| :--- | :--- | :--- |
| **第一層（可編修核心）** | 現代 OpenXML `.docx` 文字與段落、15 款跨平台安全字型、7 種紙張與多節直橫混排、互動水平公分尺規、雙軌目錄、合併與巢狀表格、浮水印、每英吋 300 點（DPI）PNG 圖片、14 款向量圖形與磁吸箭頭、`.odt`/`.rtf`/`.html`/`.md`/`.txt` 雙向互轉與 1:1 列印 PDF | 桌面畫面與 `convert` / `batch` 指令完整支援雙向編修，並依微軟 Word 與 Google Docs 雙平台交集正規化。 |
| **第二層（原樣保留）** | 外部企業範本內的註解（`comments.xml`）、腳註、尾註、佈景主題、原生圖表等合法結構 | `bind-slots` 僅原地修補正文槽位，其餘部件位元級原樣保留；`audit` 會主動提示，避免誤用 `convert` 重製。 |
| **第三層（明文不做）** | VBA 巨集（`.docm`）、OLE 舊物件、舊式二進位 `.doc` 檔、SmartArt 結構編輯 | `audit` 與 `check` 立即標記為 `ERROR`，絕不執行巨集，也絕不覆寫原檔。 |

### 核心特色

1. **無頭範本槽位原地填值（`bind-slots` / `godocxedit_bind_slots`）**：不開視窗就能替換 `.docx` 正文文字槽、規則表格槽（支援 `GoXEDIT_TRANSFER_V1` v1.0 與 v1.1）與 300 DPI 圖片槽，保留原範本第二層結構。
2. **雙模式檢查與安全防線（契約 `v1.5`）**：`check` 與 `audit` 預設採 `--profile mainstream`（只抓真錯誤與第三層排除項）；需要嚴查雙平台交集時再加 `--profile strict-intersection`。內建 6 個 MCP 工具皆強制雙階段 SHA-256 防覆寫鎖（衝突回 `CONFLICT`，退出碼 `2`）、鎖檔偵測（`FILE_LOCKED`）與單次回傳 4,096 位元組自動外溢保護。
3. **1:1 實體紙張桌面編輯與七大格式互通**：內建 15 款安全字型（中英自動切分）、吸頂互動水平公分尺規、整頁與無分頁切換、長文視窗虛擬化，以及雙語互動快速入門手冊。

---

## 三、 AI 自動化與內建 MCP 入口（`interfaces/`）

* **CLI 與 MCP 技術規格書**：[`interfaces/AI_INTERFACE_zh-TW.md`](./interfaces/AI_INTERFACE_zh-TW.md)（[English](./interfaces/AI_INTERFACE_en.md)）
* **AI 代理人操作技能檔**：[`interfaces/skills/godocxedit-operator/SKILL.md`](./interfaces/skills/godocxedit-operator/SKILL.md)
* **免裝 Python 的單檔 MCP 設定範例**：[`interfaces/mcp/mcp_config_example.json`](./interfaces/mcp/mcp_config_example.json)
* **安全批次重製範例腳本**：[`interfaces/examples/batch_rebuild.ps1`](./interfaces/examples/batch_rebuild.ps1) | [`interfaces/examples/batch_rebuild.py`](./interfaces/examples/batch_rebuild.py)

### 四套 GoXEDIT 並掛 MCP 設定範例

可直接貼入 Antigravity、Claude Desktop 或 Cursor 設定檔，電腦不需安裝 Python：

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

### 常用無頭 CLI 指令範例（PowerShell）

```powershell
# 1. 查詢版本、契約能力、支援格式與 15 款安全字型
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'info','--json','--report','.\info.json' -Wait -PassThru
Get-Content -Encoding UTF8 .\info.json

# 2. 唯讀盤點並探索範本槽位（不改動任何檔案）
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'audit','.\template.docx','--json','--report','.\audit.json' -Wait -PassThru

# 3. 依嚴格雙平台交集執行檢查
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'check','.\legacy_docs','--profile','strict-intersection','--json','--report','.\check.json' -Wait -PassThru

# 4. 原地填入範本槽位並寫出至新檔案（保留原版型與第二層結構）
Start-Process -FilePath .\GoDOCXEDIT.exe -ArgumentList 'bind-slots','.\template.docx','--output','.\out\W50_report.docx','--bindings','.\bindings.json','--json','--report','.\bind.json' -Wait -PassThru
```

---

## 四、 授權條款

**個人與企業皆可免費使用與再散布 `GoDOCXEDIT.exe` 及公開 `interfaces/` 套件，包含商業用途，不需付費或申請授權。**

* **授權方式**：本執行檔、操作手冊與 `interfaces/` 套件依 **[Apache License 2.0](./LICENSE)** 條款釋出；原始碼保留於私有開發倉，不在本倉庫公開。
* **再散布必留檔案**：請一併保留 [`LICENSE`](./LICENSE)、[`NOTICE`](./NOTICE) 與第三方元件致謝清單 [`THIRD_PARTY_NOTICES.txt`](./THIRD_PARTY_NOTICES.txt)。
* **商標與免責**：`GoDOCXEDIT` 與 `GoXEDIT` 名稱及標誌歸原作者保留（詳見 [`NOTICE`](./NOTICE)）。本軟體依 Apache-2.0 條款按現狀提供，批次轉檔或自動更新既有文件前請先備份原檔。
