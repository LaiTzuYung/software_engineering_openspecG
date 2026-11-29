# 課堂搶答系統（OpenSpec 組）

NCU SE6005 2026 軟體工程期末專題「Vibe Coding 課堂搶答系統」OpenSpec 組實作。老師從線上 Google 試算表匯入 Guided Notes 題目，學生依組別即時搶答，活動結束後把各題成功組的答案透過 Google Sheets API 回寫原試算表，並可匯出 CSV、以大螢幕投影結果。

全部程式由 AI 代理（Codex）依 OpenSpec 流程（Explore → Propose → Apply → Verify → Sync → Archive）產生，開發者負責需求釐清、規格審查與人工驗證。本組為單人開發；兩組共用的需求以 [共同需求基準 v0.7](docs/共同需求基準.md) 為準。

- Demo 影片：https://youtu.be/dKB2q2zxHBE

## 功能

| 編號 | 功能 | 說明 |
|---|---|---|
| R1 | 老師／學生角色 | 老師頁需輸入 PIN；學生以 4 位數活動代碼加入並選擇組別，每個分頁各自保有身分，可「離開活動」重選 |
| R2、Q1～Q10 | 匯入 Guided Notes | 直接讀取線上 Google 試算表，動態定位表頭、題號、題組小題、標籤格與作答格，不寫死儲存格；預覽以表格顯示題號、類型與作答格位置，確認後才建立題目集；無效題號、題號前內容略過並警告，缺號警告 |
| R3、R11 | 開始／結束搶答 | 「準備中 → 搶答中 → 已結束」，所有頁面即時同步 |
| R4 | 老師檢視作答 | 即時表格顯示每題 × 每組的送出狀態、原始／最終順位、答案、成功組；顯示各組線上頁面數；可切換是否向學生顯示題目敘述 |
| R6、R7、E1、D3 | 學生依組作答 | 同組同題只收第一筆；題組須所有小題填完；答案上限 200 字、只去前後空白；已送出的題目可展開查看本組答案 |
| R9 | 結束前看不到他組 | 伺服器只送本組白名單資料；他組送出時本組不收到任何推播；結束前也不送本組順位與成敗 |
| R10、D4 | 最快者成功 | 依伺服器收到順序判定，每題各自排名 |
| R8 | 結束後檢視結果 | 每題顯示成功組與答案，其他組只顯示順位、不顯示答案；本組成功時標示「本組搶答成功！」 |
| R5、Q11～Q13 | 回寫原試算表 | 「回寫預覽 → 確認回寫」；只寫作答格、不動標籤與題目，沒有成功組的題目不寫；寫入前重新讀表比對，結構改變就中止；答案以文字（RAW）寫入 |
| Q12 | 備份與還原 | 同一活動回寫多次時，還原回到第一次回寫前的原值；「還原預覽 → 確認還原」，標示已被手動修改的格子；備份存於本機，重啟後仍可還原 |
| Q7 | 標籤格寫法 | 作答格退回標籤格時寫成「（1）答案」，還原時回到原標籤 |
| Q8 | `{{答}}` 標記 | 作答格含 `{{答}}` 時改以標記定位；回寫以答案取代標記並保留前後文字；回寫後仍可再次回寫與還原 |
| E2 | CSV 匯出 | 題號、小題、組別、答案、原始順位、最終順位、是否成功、送出時間（台灣時間，到秒）、說明；UTF-8 含 BOM；防止答案被 Excel 當成公式；無人送出的題目列「沒有組別送出」 |
| E3、D7 | 公平機制 | 「純速度」或「均分上限」（每組最多成功 ⌈題數 ÷ 組數⌉ 題，跨題依序號逐筆處理，達上限的組被跳過、由下一順位遞補）；準備中可改、開始後鎖定；說明文字與 SpecKit 組一致 |
| E4-3 | 大螢幕結果頁 | `/screen` 唯讀投影頁；搶答中每題只顯示已送出組數（不顯示答案、組別）；結束後顯示成功組答案與其他組順位 |
| D6 | 組別設定 | 預設 4 組，可自訂 2～10 組與組名 |
| D12 | 重啟保留 | 活動保存於本機，伺服器重新啟動後自動恢復原階段；學生重連回到原組，網路中斷時只顯示「連線中斷，重新連線中…」 |

依共同需求基準 v0.7，E4-1 判錯遞補、E4-2 倒數計時、E4-4 `.xlsx` 備援兩組皆延期，本次不實作。

## 環境需求

- Windows 10/11 + PowerShell（其他系統亦可，指令需自行對應）
- Node.js 22
- Chrome 最新版
- Google Cloud 服務帳戶（讀寫線上試算表用）

```powershell
npm install
```

## Google 試算表設定

1. 在 Google Cloud 建立專案，啟用 **Google Sheets API**。
2. 建立**服務帳戶**，新增 JSON 金鑰並下載。**金鑰檔請放在 repo 以外的資料夾**（例如 `C:\Users\<你>\secrets\sa-key.json`），不要放進專案。
3. 打開要使用的 Guided Notes 試算表，按「共用」，加入服務帳戶的 email（金鑰 JSON 裡的 `client_email`）：
   - 只匯入：設為「**檢視者**」
   - 需要回寫答案：設為「**編輯者**」
4. 每次開新的 PowerShell 視窗，啟動前先設定金鑰路徑：

```powershell
$env:GOOGLE_SERVICE_ACCOUNT_KEY_FILE = "C:\Users\<你>\secrets\sa-key.json"
```

[`.env.example`](.env.example) 只列出變數名稱與假路徑，不含任何憑證。

## 啟動

```powershell
$env:GOOGLE_SERVICE_ACCOUNT_KEY_FILE = "C:\Users\<你>\secrets\sa-key.json"
npm start
```

終端機會印出老師頁、學生頁、大螢幕網址與老師 PIN（預設 `http://127.0.0.1:3000`）：

| 頁面 | 網址 |
|---|---|
| 老師 | `/teacher-login` |
| 學生 | `/student` |
| 大螢幕 | `/screen` |

未設定 `TEACHER_PIN` 時每次啟動隨機產生 PIN，伺服器重啟後老師需輸入新的 PIN；設定固定 PIN 時，重啟後老師頁會自動重新連線：

```powershell
$env:TEACHER_PIN = "your-local-teacher-pin"
npm start
```

本系統只在本機運作，以多個瀏覽器分頁模擬老師、各組學生與大螢幕。

## 操作流程

### 1. 匯入題目

1. 開啟老師頁，輸入 PIN。
2. 在「匯入題目集」貼上 Google 試算表網址（可含 `gid` 指定工作表），按「**預覽**」，以表格確認題數、題組、標籤格與作答格位置，以及定位方式（表頭或 `{{答}}` 標記）與警告。
3. 按「**確認匯入**」。題目集保存在 `data/guided-notes/`。

### 2. 建立活動與搶答

1. 在「建立活動」選擇題目集（選單顯示工作表名稱、題數、來源與匯入時間，預設最新一筆）；組名可自訂（每行一組，2～10 組，留白使用預設四組）；選擇排名規則「純速度」或「均分上限」。
2. 按「建立活動」，把 **4 位數活動代碼**告訴學生；投影用的大螢幕開啟 `/screen`。
3. 學生開啟學生頁，輸入活動代碼、選擇組別並加入；老師表格顯示各組線上頁面數。
4. 老師按「**開始搶答**」，所有頁面同步進入作答；排名規則從此鎖定。
5. 學生作答並送出；老師表格即時顯示各組送出狀態、順位與答案，大螢幕只顯示每題已送出組數。
6. 老師按「**結束活動**」，學生頁與大螢幕顯示每題成功組與答案。

### 3. 回寫試算表與匯出

1. 在「結果匯出」按「**回寫預覽**」，檢查每個作答格的座標、目前內容與預計寫入值。
2. 按「**確認回寫**」。系統會再讀一次試算表，結構有變（例如插入列）就中止且不寫入。
3. 要復原時按「**還原預覽**」檢查每格將還原成的原值，已被手動修改的格子會另外標示；按「**確認還原**」回到第一次回寫前。
4. 按「**下載 CSV**」取得活動結果。

## 測試

```powershell
npm test
```

執行型別檢查與全部自動測試（目前 178 項）。自動測試全部使用 mock 與作業系統暫存目錄，不連線 Google、不寫入 repo 的 `data/`；Socket.IO 與 HTTP 整合測試會啟動 localhost 測試伺服器，請在一般 PowerShell 執行。也可分開執行 `npm run typecheck`、`npm run test:unit`。

人工測試紀錄（含截圖，`docs/manual-tests/`）：

| 紀錄 | 內容 |
|---|---|
| [import-guided-notes.md](docs/manual-tests/import-guided-notes.md) | T1～T5 線上試算表匯入 |
| [build-live-buzzer.md](docs/manual-tests/build-live-buzzer.md) | 搶答流程、同步、R9 隔離（DevTools WebSocket 證據） |
| [export-results.md](docs/manual-tests/export-results.md) | 權限錯誤、回寫、結構變更中止、還原、CSV |
| [ui-polish.md](docs/manual-tests/ui-polish.md) | 介面各階段畫面 |
| [align-baseline.md](docs/manual-tests/align-baseline.md) | 解析規則對齊、線上人數、CSV 防公式與時間格式 |
| [fair-ranking.md](docs/manual-tests/fair-ranking.md) | 均分上限、跳過與遞補、遞補組回寫 |
| [answer-marker.md](docs/manual-tests/answer-marker.md) | T6 `{{答}}` 標記匯入、回寫、再次回寫、還原 |
| [big-screen.md](docs/manual-tests/big-screen.md) | 大螢幕三階段與 WebSocket 內容、R8 學生結果 |
| [restore-first.md](docs/manual-tests/restore-first.md) | 多次回寫後還原到第一次前、手動修改標示 |
| [persistence.md](docs/manual-tests/persistence.md) | 伺服器重啟後恢復、重連、固定／隨機 PIN、重啟後還原 |
| [import-preview-error.md](docs/manual-tests/import-preview-error.md) | 匯入預覽失敗時顯示錯誤訊息（前端 bug 修正，非 change） |

CLI 匯入預覽（除錯用）：

```powershell
npm run import -- <Google 試算表網址>
```

`.xlsx` 路徑僅供離線測試（`tests/fixtures/guided-notes/` 的 T1～T6），主流程一律使用線上 Google 試算表；XLSX 題目集不能回寫，但可下載 CSV。

## 已知限制與設計決定

- **不判斷答案對錯**：依需求「最快搶答者為成功」，系統不比對標準答案；老師可在表格看到所有組的答案。
- **同時只有 1 個活動**：建立新活動會取代舊活動，舊活動的學生身分隨之失效。
- **本機資料**：活動快照 `data/live-buzzer-activity.json`、題目集 `data/guided-notes/`、回寫備份 `data/spreadsheet-export-backups/`。回寫與還原的「預覽」只存在記憶體，伺服器重啟後需重新按預覽。要清空所有活動與備份可刪除 `data/` 下的對應檔案。
- **活動代碼為 4 位數**：共同需求基準未規定代碼長度與同時活動數，兩組各自實作（SpecKit 組為 6 字元、可多活動）。
- **延期項目**：E4-1 判錯遞補、E4-2 倒數計時、E4-4 `.xlsx` 備援，依共同需求基準 v0.7 兩組皆不實作。

## OpenSpec 開發紀錄

主規格位於 `openspec/specs/`（guided-notes-import、live-buzzer、result-export、big-screen），十個 change 都已封存於 `openspec/changes/archive/`：

| # | change | 內容 |
|---|---|---|
| 1 | import-guided-notes | 線上 Google 試算表匯入與解析 |
| 2 | build-live-buzzer | 即時搶答、同步、R9 隔離 |
| 3 | export-results | 回寫試算表、備份還原、CSV |
| 4 | ui-polish | 介面改善、匯入預覽表格、本組答案 |
| 5 | align-baseline | 依共同需求基準 v0.6 對齊解析與 CSV 細節 |
| 6 | fair-ranking | E3／D7 公平機制 |
| 7 | answer-marker | Q8 `{{答}}` 標記 |
| 8 | big-screen | E4-3 大螢幕、R8 其他組順位 |
| 9 | restore-first | Q12 還原到第一次回寫前、Q7 標籤格寫法 |
| 10 | persistence | D12 伺服器重啟保留 |

每個 change 都使用獨立分支與 Pull Request 合併；人工測試中發現的問題與修正記錄在各份人工測試紀錄的「發現問題」一節。

## 專案結構

```
src/guided-notes/          試算表讀取、Guided Notes 解析、匯入與回寫比對
src/live-buzzer/           HTTP／Socket.IO 伺服器、活動模型與保存、排名規則、老師頁／學生頁／大螢幕、CSV
tests/                     自動測試與 T1～T6 fixtures
openspec/specs/            主規格
openspec/changes/archive/  已封存的 change（proposal、spec、design、tasks）
docs/共同需求基準.md        兩組共用需求（v0.7）
docs/manual-tests/         人工測試紀錄與截圖
docs/ai-logs/              AI 對話紀錄（scripts/export-codex-logs.mjs 轉出，金鑰已遮蔽）
docs/guided-notes-parser.md 解析器資料模型與規則說明
```

## 安全

- 服務帳戶金鑰放在 repo 外，以環境變數指定路徑。
- `.gitignore` 已排除 `secrets/`、`.env`、`*-key.json`、`service-account*.json`、`data/`。
- 學生 sessionToken 只存在本機 `data/` 與瀏覽器分頁，不進版控。
- AI 對話紀錄提交前皆掃描 `PRIVATE KEY`、`private_key` 等字串。
