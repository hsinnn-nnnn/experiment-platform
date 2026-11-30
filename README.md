# 實驗平台：當 AI 成為說服者

> 目前只開放實驗一（`config.js` 的 `enabledExperiments`）。網址帶 `?exp=2` 也會進入實驗一。

純前端網站（HTML/CSS/JS，不需安裝任何套件）＋ Google Apps Script 後台（資料寫入 Google 試算表）。

```
experiment-platform/
├── index.html        頁面外框
├── config.js         ← 施測前要改的設定（後台網址、停留秒數、平手規則…）
├── content.js        ← 所有素材與題目文字（職缺、履歷、論點、顧問說明、題目）
├── app.js            流程與資料記錄
├── style.css         版面
└── backend/Code.gs   Google Apps Script 後台
```

## 一、本機預覽

```bash
cd experiment-platform
python3 serve.py   # 已關閉快取
```
開啟以下網址：

| 用途 | 網址 |
|---|---|
| 實驗一正式流程 | `http://localhost:8000/?exp=1` |
| 實驗二正式流程 | `http://localhost:8000/?exp=2` |
| 測試模式（等待縮為 2 秒、顯示條件） | 加上 `&debug=1` |
| 預覽指定條件 | `&debug=1&cond=E2-AH-D` |
| 清除本機進度重來 | 加上 `&reset=1` |

條件代碼：實驗一 `E1-1`～`E1-5`；實驗二 `E2-AA-I`、`E2-AA-D`、`E2-HH-I`、`E2-HH-D`、`E2-AH-I`、`E2-AH-D`（I＝獨立，D＝相依）。

## 二、架設後台（Google 試算表，約 10 分鐘）

1. 新增一份 Google 試算表（例如「實驗資料」）。
2. 試算表選單「擴充功能」→「Apps Script」，把 `backend/Code.gs` 全部貼上，儲存。
3. 右上「部署」→「新增部署作業」→ 齒輪選「網頁應用程式」
   - 執行身分：**我**
   - 誰可以存取：**所有人**
4. 授權後複製「網頁應用程式網址」（`https://script.google.com/macros/s/…/exec`）。
5. 貼到 `config.js` 的 `backendUrl`。
6. 用 `?exp=1&debug=1` 走一次，確認試算表出現 `responses`、`contacts`、`assignments` 工作表。

> 之後若修改 Code.gs，要「部署」→「管理部署作業」→ 編輯 →「新版本」，網址才會更新程式。

**工作表說明**
- `responses`：每位受試者一列，含條件、所有作答、各頁停留秒數、偏好改變量 `change_toward_target`。**不含 Email**。
- `contacts`：Email、訪談意願，只以 `pid` 對應（寄禮券／研究說明與撤回資料用）。建議只有研究者能看。
- `assignments`：條件分派紀錄。後台會把新受試者分到「已完成＋30 分鐘內進行中」人數最少的條件，讓各組人數平衡。
- `events`：不同意參與等事件。
- 測試模式的資料 `debug=1`，分析前請篩掉；測試資料不會影響分派平衡。

## 三、網站上線（擇一）

- **GitHub Pages**（推薦，免費）：建立 repo → 上傳本資料夾（不含 backend 也可）→ Settings → Pages → 選 main 分支。網址如 `https://帳號.github.io/repo/?exp=1`。
- **Netlify Drop**：到 app.netlify.com/drop 把資料夾拖進去即可。

發給受試者的連結請帶 `?exp=1` 或 `?exp=2`，不要帶 `debug`。

## 四、已內建的實驗控制

- 知情同意：不同意直接結束；同意後才分派條件（不同意者不占名額）。
- 履歷：A/B 可自由切換，每份需累計閱讀 30 秒（只計算畫面在前景的時間）。
- 滑桿：初始沒有把手，必須自己拖曳或點選才算作答；後測不顯示前測分數。
- Q1-2＝50：依 `config.tieRule` 追加強迫選擇題或隨機分派，並記錄。
- 說服頁（實驗一）：以「與顧問對話」介面呈現。受試者按「開始與顧問對話」→ 顧問加入（附身分說明）→ 顧問「輸入中…」→ 逐則出現回覆。AI 與人類顧問的節奏、版面完全相同，只有名稱、頭像與身分說明不同。所有訊息出現且距按下按鈕滿 20 秒才能下一步。對話文字在 `content.js` 的 `chat`，輸入中時間在 `config.js` 的 `chat.typingMs`。
- 說服頁（實驗二，目前關閉）：先播獨立／相依動畫，再顯示兩則建議。
- AI–人類條件：隨機對調來源順序，記錄於 `source_order`、`args_order`。
- 不可返回：瀏覽器上一頁被攔下；重新整理會停在原頁，條件不變。
- 每台裝置只能完成一次（localStorage 標記）。
- 結束頁顯示參與編號，作為撤回資料的依據。
- 網路失敗會自動重試 3 次，仍失敗則暫存在裝置並提供「重新送出」。

## 五、施測前待確認（對應 Google 文件「待確認事項」）

- [ ] `content.js` 的 AI／人類顧問身分說明定稿（目前為等長草稿）
- [ ] `config.js` 研究者聯絡方式
- [ ] Q1-2＝50 規則（目前：強迫選擇）
- [ ] 履歷是否隨機順序（目前：固定 A→B）
- [ ] AI–人類對調方式（目前：來源連同論點一起對調）
- [ ] 最短停留秒數（前測後調整）
- [ ] `config.js` 的 `collectContact` 改成 `true`（恢復 Email 與訪談意願題）
- [ ] `config.js` 的 `pilotFeedback` 改成 `false`（正式施測不需 pilot 回饋頁）
- [ ] `config.js` 的 `allowBack` 改成 `false`（關閉測試用「上一步」）
- [ ] 注意力檢核排除標準（平台只記錄 `attn_pass`，不會擋人）
