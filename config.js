/* =========================================================
 * 實驗平台設定檔：施測前只需要改這個檔案
 * ========================================================= */
window.EXP_CONFIG = {
  // 1) Google Apps Script 部署後的 Web App 網址（以 /exec 結尾）。
  //    留空時資料不會上傳，只會在頁面最後顯示並可下載 JSON（測試用）。
  backendUrl: "https://script.google.com/macros/s/AKfycbxrtZbiO0K-zT-u0Jcm1pXzZzlS06d1Occ2Hj51ZE7gPrMlUPNRhrD03MIkzQoORJAB/exec",

  // 2) 預設實驗：網址沒有帶 ?exp= 時使用。
  //    建議兩個實驗分開招募：  index.html?exp=1   與   index.html?exp=2
  defaultExperiment: "1",

  // 2b) 目前開放的實驗：先只做實驗一。之後要開實驗二改成 ["1", "2"]
  enabledExperiments: ["1"],

  // 2c) 說服訊息以「與顧問對話」介面呈現
  chatMode: true,
  chat: {
    // 以下時間 AI 與人類顧問相同，避免干擾操弄；測試模式也不會縮短
    joinGapMs: 1200,     // 每位顧問「已加入對話」之間的間隔
    messageGapMs: 1800,  // 上一則訊息出現後，到下一則開始「輸入中…」的間隔
    typingMs: 4000       // 每則訊息「輸入中…」顯示的時間
  },

  // 2d) 測試用：每頁顯示「上一步」按鈕。正式施測前請改成 false
  allowBack: true,

  // 2e) Pilot 回饋問卷：背景資料之後多一頁實驗回饋。正式施測前改成 false
  pilotFeedback: true,

  // 3) 研究者聯絡方式（知情同意頁）
  researcherContact: "【姓名／Email】",

  // 4) 各頁最短停留秒數（前測後依實際閱讀時間調整）
  minDwell: {
    resumeEach: 0,    // 每份履歷：已取消最短秒數，兩份都點開過即可下一步（閱讀秒數仍會記錄）
    persuasion: 20    // 說服訊息頁（從按下「開始與顧問對話」起算，且需等所有訊息出現）
  },

  // 5) Q1-2 剛好等於 50 時的分派方式（待確認事項）
  //    "forced"：追加強迫選擇題「如果一定要選一位，您會選誰？」
  //    "random"：由系統隨機分派
  tieRule: "forced",

  // 6) 是否隨機對調兩份履歷的閱讀順序（待確認事項；會記錄 resume_order）
  randomizeResumeOrder: false,

  // 7) AI–人類條件的對調方式（文件：需隨機對調來源一與來源二，以及對應的論點）
  //    "pairs"：來源連同其論點一起對調位置（論點 2 會排到前面）
  //    "sources"：論點順序固定，只對調哪個來源說哪個論點
  aiHumanSwapMode: "pairs",

  // 8) 是否收集 Email 與訪談意願（Q3-7、Q3-8）。pilot 先關閉；正式施測改成 true
  collectContact: false,

  // 8b) 背景資料的 Email 是否必填（collectContact 為 true 時才有作用）
  emailRequired: true
};
