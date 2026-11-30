/**
 * 實驗平台後台：Google Apps Script + Google 試算表
 *
 * 部署方式（詳見 README.md）：
 *  1. 建立一份新的 Google 試算表 →「擴充功能」→「Apps Script」
 *  2. 將本檔全部內容貼上，儲存
 *  3. 「部署」→「新增部署作業」→ 類型「網頁應用程式」
 *     執行身分：我；誰可以存取：所有人
 *  4. 複製 /exec 結尾的網址，貼到 config.js 的 backendUrl
 *
 * 會自動建立 4 個工作表：
 *  responses   每位受試者一列（不含 Email）
 *  contacts    Email 與訪談意願（與作答資料分開存放，只用參與編號對應）
 *  assignments 每次分派條件的紀錄（用來平衡各條件人數）
 *  events      其他事件（例如不同意參與）
 */

var CONDITIONS = {
  '1': ['E1-1', 'E1-2', 'E1-3', 'E1-4', 'E1-5'],
  '2': ['E2-AA-I', 'E2-AA-D', 'E2-HH-I', 'E2-HH-D', 'E2-AH-I', 'E2-AH-D']
};
var PENDING_MINUTES = 30;          // 已分派但尚未完成者，30 分鐘內仍計入該條件人數
var PII_FIELDS = ['q3_7'];          // 不寫入 responses 的個資欄位

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.action === 'assign') {
    return withLock_(function () { return assign_(String(p.exp || '1'), String(p.pid || ''), p.debug === '1'); });
  }
  return out_({ ok: true, msg: 'experiment backend running' });
}

function doPost(e) {
  return withLock_(function () {
    var data = JSON.parse(e.postData.contents);
    if (data.type === 'response') return saveResponse_(data);
    if (data.type === 'event') {
      delete data.type;
      appendObj_(sheet_('events'), merge_({ received_at: new Date() }, data));
      return { ok: true };
    }
    return { ok: false, error: 'unknown type' };
  });
}

function saveResponse_(d) {
  var sh = sheet_('responses');
  if (d.pid && columnHas_(sh, 'pid', d.pid)) return { ok: true, duplicate: true };
  var clean = merge_({}, d);
  delete clean.type;
  PII_FIELDS.forEach(function (k) { delete clean[k]; });
  appendObj_(sh, merge_({ received_at: new Date() }, clean));
  if (d.q3_7) {
    appendObj_(sheet_('contacts'), {
      received_at: new Date(), pid: d.pid, exp: d.exp, email: d.q3_7,
      interview_willing: d.q3_8 === 1 ? '有意願' : '沒有意願', debug: d.debug
    });
  }
  return { ok: true };
}

/** 平衡分派：選擇「已完成＋進行中」人數最少的條件（同分隨機） */
function assign_(exp, pid, debug) {
  var conds = CONDITIONS[exp];
  if (!conds) return { ok: false, error: 'bad exp' };
  if (debug) return { ok: true, condition: conds[Math.floor(Math.random() * conds.length)] };

  var counts = {}, done = {};
  conds.forEach(function (c) { counts[c] = 0; });
  readObjs_(sheet_('responses')).forEach(function (r) {
    if (String(r.exp) === exp && String(r.debug) !== '1' && counts.hasOwnProperty(r.condition)) {
      counts[r.condition]++; done[r.pid] = true;
    }
  });
  var cutoff = Date.now() - PENDING_MINUTES * 60000;
  readObjs_(sheet_('assignments')).forEach(function (a) {
    if (String(a.exp) === exp && !done[a.pid] && new Date(a.assigned_at).getTime() > cutoff &&
        counts.hasOwnProperty(a.condition)) counts[a.condition]++;
  });
  var min = Math.min.apply(null, conds.map(function (c) { return counts[c]; }));
  var cands = conds.filter(function (c) { return counts[c] === min; });
  var cond = cands[Math.floor(Math.random() * cands.length)];
  appendObj_(sheet_('assignments'), { assigned_at: new Date(), exp: exp, pid: pid, condition: cond });
  return { ok: true, condition: cond };
}

/* ---------------- 工具 ---------------- */
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    return out_(fn());
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function sheet_(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

function merge_(a, b) { for (var k in b) if (b.hasOwnProperty(k)) a[k] = b[k]; return a; }

/** 依欄位名稱寫入一列；遇到新欄位會自動加在最右側 */
function appendObj_(sh, obj) {
  var lastCol = sh.getLastColumn();
  var header = lastCol ? sh.getRange(1, 1, 1, lastCol).getValues()[0] : [];
  var missing = Object.keys(obj).filter(function (k) { return header.indexOf(k) === -1; });
  if (missing.length) {
    sh.getRange(1, header.length + 1, 1, missing.length).setValues([missing]);
    header = header.concat(missing);
    sh.setFrozenRows(1);
  }
  var row = header.map(function (h) { return safe_(obj.hasOwnProperty(h) ? obj[h] : ''); });
  sh.appendRow(row);
}

/** 防止開放填答被試算表當成公式執行 */
function safe_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object' && !(v instanceof Date)) v = JSON.stringify(v);
  if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v;
  return v;
}

function readObjs_(sh) {
  var lr = sh.getLastRow(), lc = sh.getLastColumn();
  if (lr < 2 || lc < 1) return [];
  var vals = sh.getRange(1, 1, lr, lc).getValues(), h = vals[0];
  return vals.slice(1).map(function (r) {
    var o = {}; h.forEach(function (k, i) { o[k] = r[i]; }); return o;
  });
}

function columnHas_(sh, col, value) {
  var lc = sh.getLastColumn(), lr = sh.getLastRow();
  if (lr < 2 || lc < 1) return false;
  var idx = sh.getRange(1, 1, 1, lc).getValues()[0].indexOf(col);
  if (idx === -1) return false;
  return sh.getRange(2, idx + 1, lr - 1, 1).createTextFinder(String(value)).matchEntireCell(true).findNext() !== null;
}
