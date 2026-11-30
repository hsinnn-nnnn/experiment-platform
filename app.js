/* =========================================================
 * 實驗平台主程式
 * 網址參數：
 *   ?exp=1 / ?exp=2      指定實驗
 *   ?debug=1             測試模式：等待秒數縮為 2 秒、顯示條件、不留下「已完成」紀錄
 *   ?cond=E1-5           強制指定條件（搭配 debug 預覽各條件）
 *   ?reset=1             清除本機進度
 * ========================================================= */
(function () {
  "use strict";
  var C = window.EXP_CONFIG, T = window.EXP_CONTENT;
  var KEY = "yh_exp_state_v1", DONE = "yh_exp_done_v1", QUEUE = "yh_exp_queue_v1";
  var qs = new URLSearchParams(location.search);
  var DEBUG = qs.get("debug") === "1";
  if (qs.get("reset") === "1") { localStorage.removeItem(KEY); localStorage.removeItem(DONE); }

  var app = document.getElementById("app");
  var timers = [];
  var pageStart = 0;
  var S = null;

  /* ---------------- 工具 ---------------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function rand(a) { return a[Math.floor(Math.random() * a.length)]; }
  function uid() {
    return "P" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(S)); }
  function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }
  function every(ms, fn) { var id = setInterval(fn, ms); timers.push(id); return id; }
  function later(ms, fn) { var id = setTimeout(fn, ms); timers.push(id); return id; }
  function clearTimers() { timers.forEach(function (id) { clearInterval(id); clearTimeout(id); }); timers = []; }
  function dwell(sec) { return DEBUG ? Math.min(sec, 2) : sec; }
  function $(sel) { return app.querySelector(sel); }
  function $all(sel) { return Array.prototype.slice.call(app.querySelectorAll(sel)); }

  function toast(msg) {
    var t = document.getElementById("toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._id); toast._id = setTimeout(function () { t.classList.remove("show"); }, 3200);
  }

  function fetchTimeout(url, opts, ms) {
    var ctl = new AbortController();
    var id = setTimeout(function () { ctl.abort(); }, ms);
    opts = opts || {}; opts.signal = ctl.signal;
    return fetch(url, opts).finally(function () { clearTimeout(id); });
  }

  function cond() {
    return T.conditions[S.exp].filter(function (c) { return c.id === S.cond; })[0];
  }

  /* 只在頁面可見時累計秒數 */
  function visibleClock(onTick) {
    var last = Date.now();
    every(250, function () {
      var n = Date.now(), dt = (n - last) / 1000; last = n;
      onTick(document.hidden ? 0 : dt);
    });
  }

  /* 「下一步」按鈕最短停留倒數 */
  function holdButton(btn, sec, label) {
    var left = dwell(sec);
    btn.disabled = true;
    var orig = label || btn.textContent;
    btn.textContent = orig + "（" + Math.ceil(left) + "）";
    visibleClock(function (dt) {
      if (left <= 0) return;
      left -= dt;
      if (left <= 0) { btn.disabled = false; btn.textContent = orig; }
      else btn.textContent = orig + "（" + Math.ceil(left) + "）";
    });
  }

  /* ---------------- 題目元件 ---------------- */
  /* 滑桿題（SurveyCake 風格）：上方顯示數值、灰色填色到把手、空心圓把手；初始無把手，必須拖曳或點選才算作答 */
  function rangeField(name, text, min, max, lo, hi, midLabel, cls, aria) {
    var mid = (min + max) / 2;
    return '<fieldset class="q" data-q="' + name + '"><legend>' + esc(text) + "</legend>" +
      '<div class="sc-range">' +
      '<div class="sc-num" aria-live="polite">請拖曳或點選滑桿</div>' +
      '<input type="range" min="' + min + '" max="' + max + '" step="1" value="' + mid + '" class="untouched ' + (cls || "") +
      '" name="' + name + '" aria-label="' + esc(aria || text) + '">' +
      '<div class="sc-ends"><span><b>' + min + "</b>" + lo + "</span>" +
      (midLabel ? '<span class="sc-mid"><b>' + mid + "</b>" + midLabel + "</span>" : "") +
      "<span><b>" + max + "</b>" + hi + "</span></div></div></fieldset>";
  }
  function likert(name, q) {
    return rangeField(name, q.text, 1, 7, esc(q.lo), esc(q.hi), "", "lk-range", q.text + "，1 到 7 分");
  }
  function radios(name, q, extraHtml) {
    var opts = q.options.map(function (o, i) {
      return '<label class="opt"><input type="radio" name="' + name + '" value="' + (i + 1) + '"><span>' + esc(o) + "</span></label>";
    }).join("");
    return '<fieldset class="q" data-q="' + name + '"><legend>' + esc(q.text) + "</legend>" +
      (q.hint ? '<p class="hint">' + esc(q.hint) + "</p>" : "") +
      '<div class="opts">' + opts + "</div>" + (extraHtml || "") + "</fieldset>";
  }
  function slider(name, text) {
    return rangeField(name, text, 0, 100, "一定選 A（方○○）", "一定選 B（夏○○）", "兩人一樣", "",
      "錄取偏好，0 為一定選 A，100 為一定選 B");
  }
  function setFill(el) {
    var p = (el.value - el.min) / (el.max - el.min);
    el.style.setProperty("--fill", "calc(14px + (100% - 28px) * " + p.toFixed(4) + ")");
  }
  function wireSlider(name, onChange) {
    var el = $('input[name="' + name + '"]');
    var out = el.parentNode.querySelector(".sc-num");
    function touch() {
      el.classList.remove("untouched"); el.dataset.touched = "1";
      out.textContent = el.value; out.classList.add("has");
      setFill(el);
      if (onChange) onChange(+el.value);
    }
    el.addEventListener("input", touch);
    el.addEventListener("change", touch);
  }
  function sliderVal(name) {
    var el = $('input[name="' + name + '"]');
    return el.dataset.touched ? +el.value : null;
  }
  function radioVal(name) {
    var el = $('input[name="' + name + '"]:checked');
    if (el) return +el.value;
    var r = $('input[type=range][name="' + name + '"]');   // 李克特滑桿
    return r && r.dataset.touched ? +r.value : null;
  }
  function requireAll(names) {
    var missing = names.filter(function (n) { return n.v === null || n.v === "" || n.v === undefined; });
    $all(".q").forEach(function (f) { f.classList.remove("err"); });
    missing.forEach(function (n) {
      var f = $('[data-q="' + n.name + '"]'); if (f) f.classList.add("err");
    });
    if (missing.length) {
      var f0 = $('[data-q="' + missing[0].name + '"]');
      if (f0) f0.scrollIntoView({ behavior: "smooth", block: "center" });
      toast("還有題目尚未作答，請完成標示的題目。");
      return false;
    }
    return true;
  }

  /* ---------------- 頁面框架 ---------------- */
  function page(html, btnLabel) {
    app.innerHTML = '<section class="card">' + html + "</section>" +
      (btnLabel ? '<div class="nav"><button class="btn primary" id="next">' + btnLabel + "</button></div>" : "");
    return $("#next");
  }
  function instr(paras) {
    return '<div class="instr">' + paras.map(function (p) { return "<p>" + p + "</p>"; }).join("") + "</div>";
  }

  function steps() {
    var s = ["consent", "scenario", "resumes", "attention", "pre", "persuasion", "post"];
    if (C.pilotFeedback) s.push("recall");
    s.push("eval");
    if (S.exp === "2") s.push("manip");
    s.push("background");
    if (C.pilotFeedback) s.push("pilot");
    return s.concat(["submit", "debrief"]);
  }
  function render() {
    clearTimers();
    pageStart = Date.now();
    window.scrollTo(0, 0);
    var name = steps()[S.step];
    document.body.className = "step-" + name;
    app.style.height = "";
    PAGES[name]();
    $all("input.lk-range").forEach(function (el) { wireSlider(el.name); });
    markRequired();
    addBackButton(name);
    var total = steps().length - 2;
    var pct = Math.min(100, Math.round((S.step / total) * 100));
    document.getElementById("progress").style.width = pct + "%";
    debugBar();
  }
  /* 題目標示「必填」／「選填」 */
  function markRequired() {
    $all("fieldset.q > legend").forEach(function (lg) {
      if (lg.querySelector(".req")) return;
      var opt = lg.parentNode.classList.contains("optional");
      var tag = document.createElement("span");
      tag.className = "req" + (opt ? " req-opt" : "");
      tag.textContent = opt ? "（選填）" : "*";
      if (!opt) tag.setAttribute("aria-label", "必填");
      lg.appendChild(tag);
    });
  }

  /* 測試用「上一步」按鈕（config.allowBack） */
  function addBackButton(name) {
    if (!C.allowBack || S.step === 0 || name === "submit" || name === "debrief") return;
    var nav = app.querySelector(".nav");
    if (!nav) return;
    var b = document.createElement("button");
    b.className = "btn ghost"; b.type = "button"; b.textContent = "上一步";
    b.onclick = function () { S.step--; save(); render(); };
    nav.insertBefore(b, nav.firstChild);
    nav.classList.add("has-back");
  }
  function next() {
    var name = steps()[S.step];
    S.dwell[name] = Math.round((Date.now() - pageStart) / 100) / 10;
    S.step++; save(); render();
  }
  function debugBar() {
    var b = document.getElementById("debugbar");
    if (!DEBUG) { b.hidden = true; return; }
    b.hidden = false;
    b.textContent = "測試模式｜實驗 " + S.exp + "｜條件 " + (S.cond || "未分派") +
      (S.swap ? "（已對調）" : "") + "｜步驟 " + steps()[S.step] + "｜" + S.pid;
  }

  /* ---------------- 頭像 ---------------- */
  var ICON = {
    ai: '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="10" y="15" width="28" height="22" rx="6" fill="none" stroke="currentColor" stroke-width="2.5"/><circle cx="19" cy="26" r="2.6" fill="currentColor"/><circle cx="29" cy="26" r="2.6" fill="currentColor"/><line x1="24" y1="15" x2="24" y2="9" stroke="currentColor" stroke-width="2.5"/><circle cx="24" cy="7.5" r="2.5" fill="currentColor"/><line x1="5.5" y1="26" x2="10" y2="26" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><line x1="38" y1="26" x2="42.5" y2="26" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>',
    human: '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="17" r="7.5" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M9.5 40c1.6-8.5 7.4-12.5 14.5-12.5S36.9 31.5 38.5 40" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>'
  };

  /* ---------------- 實驗二：獨立性動畫 ---------------- */
  function animHtml(cards, mode) {
    function agent(c, cls) {
      var s = T.sources[c.src];
      return '<div class="agent ' + cls + '"><div class="avatar">' + ICON[s.type] + '</div>' +
        '<div class="agent-name">' + esc(s.name) + '</div>' +
        '<div class="paper"><i></i><i></i><i></i></div><div class="bar"><b></b></div></div>';
    }
    return '<div class="anim ' + mode + '">' +
      '<div class="stage">' + agent(cards[0], "a1") + agent(cards[1], "a2") +
      '<div class="mid"><span class="wall"></span><span class="swap">⇄</span></div>' +
      '<div class="fly f1"></div><div class="fly f2"></div>' +
      '<div class="org">園方</div></div>' +
      '<div class="caption" aria-live="polite"></div>' +
      '<button type="button" class="btn ghost small replay" hidden>重新播放</button></div>';
  }
  function playAnim(mode, done) {
    var root = $(".anim"), cap = root.querySelector(".caption");
    var bars = root.querySelectorAll(".bar b"), papers = root.querySelectorAll(".paper");
    var f1 = root.querySelector(".f1"), f2 = root.querySelector(".f2"), org = root.querySelector(".org");
    var steps = T.independence[mode].steps;
    var ids = [];
    function at(ms, fn) { ids.push(later(ms, fn)); }
    function setBars(pct, sec) {
      Array.prototype.forEach.call(bars, function (b) { b.style.transition = "width " + sec + "s linear"; b.style.width = pct + "%"; });
      Array.prototype.forEach.call(papers, function (p) { p.dataset.fill = pct >= 100 ? "3" : pct >= 50 ? "2" : "1"; });
    }
    function place(el, x, y, animate) {
      el.style.transition = animate ? "left 1.3s ease-in-out, top 1.3s ease-in-out, opacity .3s" : "none";
      el.style.left = x + "%"; el.style.top = y + "px";
      if (!animate) void el.offsetWidth;
    }
    function caption(t) { cap.textContent = t; cap.classList.remove("pop"); void cap.offsetWidth; cap.classList.add("pop"); }
    function reset() {
      root.className = "anim " + mode;
      Array.prototype.forEach.call(bars, function (b) { b.style.transition = "none"; b.style.width = "0"; });
      Array.prototype.forEach.call(papers, function (p) { p.dataset.fill = "0"; });
      [f1, f2].forEach(function (f) { f.style.opacity = 0; });
      org.classList.remove("got"); cap.textContent = "";
      root.querySelector(".replay").hidden = true;
    }
    function toOrg(t0) {
      at(t0, function () {
        place(f1, 18, 96, false); place(f2, 82, 96, false);
        f1.style.opacity = 1; f2.style.opacity = 1;
        place(f1, 46, 206, true); place(f2, 54, 206, true);
      });
      at(t0 + 1400, function () { org.classList.add("got"); f1.style.opacity = 0; f2.style.opacity = 0; });
    }
    function run() {
      reset();
      if (mode === "independent") {
        at(200, function () { root.classList.add("working"); caption(steps[0]); setBars(100, 3.2); });
        at(3700, function () { caption(steps[1]); });
        toOrg(3700);
        at(5600, finish);
      } else {
        at(200, function () { caption(steps[0]); setBars(50, 2); });
        at(2600, function () {
          caption(steps[1]); root.classList.add("exchanging");
          place(f1, 18, 96, false); place(f2, 82, 96, false);
          f1.style.opacity = 1; f2.style.opacity = 1;
          place(f1, 82, 96, true); place(f2, 18, 96, true);
        });
        at(4200, function () { f1.style.opacity = 0; f2.style.opacity = 0; root.classList.remove("exchanging"); });
        at(4500, function () { caption(steps[2]); setBars(100, 2); });
        at(6800, function () { caption(steps[3]); });
        toOrg(6800);
        at(8700, finish);
      }
    }
    var first = true;
    function finish() {
      root.querySelector(".replay").hidden = false;
      if (first) { first = false; done(); }
    }
    root.querySelector(".replay").addEventListener("click", function () {
      ids.forEach(clearTimeout); ids = []; run();
      S.d.anim_replays = (S.d.anim_replays || 0) + 1;
    });
    run();
  }

  /* ---------------- 說服訊息：對話介面 ---------------- */
  function chatPage(cards, args, intro) {
    var CH = T.chat;
    var btn = page(instr([esc(intro), esc(CH.hint)]) +
      '<div class="chat" aria-live="polite">' +
      '<div class="chat-head"><div class="chat-title">' + esc(CH.title) + '</div>' +
      '<div class="chat-members">' + cards.map(function (x) {
        var s = T.sources[x.src];
        return '<span class="member"><span class="avatar xs">' + ICON[s.type] + "</span>" + esc(s.name) + "</span>";
      }).join("") + "</div></div>" +
      '<div class="chat-body" id="chatbody"><div class="chat-start">' +
      '<button type="button" class="btn primary" id="startchat">' + esc(CH.startButton) + "</button></div></div>" +
      '<div class="chat-input"><span>' + esc(CH.inputPlaceholder) + '</span><span class="send">➤</span></div>' +
      "</div>", "下一步");
    btn.disabled = true;
    btn.textContent = "請先完成與顧問的對話";
    var body = $("#chatbody");

    function add(html, cls) {
      var el = document.createElement("div");
      el.className = "msg " + cls; el.innerHTML = html;
      body.appendChild(el);
      var r = el.getBoundingClientRect();
      if (r.bottom > window.innerHeight - 20) window.scrollBy({ top: r.bottom - window.innerHeight + 90, behavior: "smooth" });
      return el;
    }
    function advisorRow(src, inner) {
      var s = T.sources[src];
      return '<div class="avatar sm">' + ICON[s.type] + '</div><div class="bubble-wrap"><div class="who">' + esc(s.name) +
        "</div>" + inner + "</div>";
    }
    // 依序建立事件：顧問加入 → 受試者提問 → 顧問（輸入中…）→ 訊息
    var seq = [];
    var seen = {};
    cards.forEach(function (x) {
      if (seen[x.src]) return; seen[x.src] = 1;
      var s = T.sources[x.src];
      seq.push({ wait: C.chat.joinGapMs, run: function () {
        add('<span class="sys">' + esc(s.name) + " 已加入對話</span>" +
          '<span class="sys-bio">' + esc(s.bio) + "</span>", "system");
      } });
    });
    // 每位顧問送出「一則」訊息：單一來源＝同一則訊息內含兩則理由；雙來源＝每位顧問各一則
    // 「輸入中…」時間依理由數加倍，讓單一與雙來源條件的總等待時間相近
    cards.forEach(function (x) {
      var typing;
      seq.push({ wait: C.chat.messageGapMs, run: function () {
        typing = add(advisorRow(x.src, '<div class="bubble typing"><i></i><i></i><i></i></div>'), "them");
      } });
      seq.push({ wait: C.chat.typingMs * x.args.length, run: function () {
        var text = x.args.map(function (i) { return args[i].text; }).join("");
        typing.querySelector(".bubble").outerHTML = '<div class="bubble">' + esc(text) + "</div>";
      } });
    });

    $("#startchat").onclick = function () {
      var startedAt = Date.now();
      S.d.chat_start_delay_sec = Math.round((startedAt - pageStart) / 100) / 10;
      body.innerHTML = "";
      var k = 0;
      (function step() {
        if (k >= seq.length) {
          S.d.chat_duration_sec = Math.round((Date.now() - startedAt) / 100) / 10;
          add('<span class="sys">' + esc(CH.endNotice) + "</span>", "system");
          var remain = dwell(C.minDwell.persuasion) - (Date.now() - startedAt) / 1000;
          btn.textContent = "下一步";
          if (remain > 0) holdButton(btn, DEBUG ? remain : remain, "下一步"); else btn.disabled = false;
          return;
        }
        var e = seq[k++];
        later(e.wait, function () { e.run(); step(); });
      })();
    };
    btn.onclick = function () {
      S.d.persuasion_sec = Math.round((Date.now() - pageStart) / 100) / 10;
      next();
    };
  }

  /* ---------------- 各頁 ---------------- */
  var PAGES = {
    consent: function () {
      var paras = T.consent.map(function (p) { return esc(p).replace("{contact}", esc(C.researcherContact)); });
      app.innerHTML = '<section class="card"><h1>研究參與說明</h1>' + instr(paras) + "</section>" +
        '<div class="nav two"><button class="btn ghost" id="no">不同意</button>' +
        '<button class="btn primary" id="yes">同意，開始作答</button></div>';
      $("#no").onclick = function () {
        if (!confirm("確定不參與本研究嗎？")) return;
        sendEvent({ event: "declined" });
        localStorage.removeItem(KEY);
        app.innerHTML = '<section class="card center"><h1>感謝您的閱讀</h1><p>您已選擇不參與本研究，可以直接關閉此頁面。</p></section>';
        document.getElementById("progress").style.width = "0";
      };
      $("#yes").onclick = function () {
        var b = this; b.disabled = true; b.textContent = "準備中…";
        S.d.consent = "agree";
        assign().then(next);
      };
    },

    scenario: function () {
      var jd = T.jd;
      var btn = page(instr(T.scenario.map(esc)) +
        '<div class="doc"><h2>' + esc(jd.title) + "</h2><p>" + esc(jd.intro) + "</p>" +
        "<h3>" + esc(jd.dutiesTitle) + "</h3><ul>" + jd.duties.map(function (d) { return "<li>" + esc(d) + "</li>"; }).join("") + "</ul></div>",
        "下一步：閱讀履歷");
      btn.onclick = next;
    },

    resumes: function () {
      var order = S.resumeOrder, cur = order[0];
      var acc = { A: 0, B: 0 }, viewed = { A: false, B: false }, switches = 0;
      function resumeHtml(k) {
        var r = T.resumes[k];
        return '<p class="lead">' + esc(r.intro) + '<span class="lead-hint">兩份都閱讀後即可進入下一步，可點選上方標籤切換</span></p>' +
          '<div class="doc resume"><h2 class="rtitle">' + esc(r.label) + "</h2>" +
          '<dl class="meta">' + r.meta.map(function (m) { return "<div><dt>" + esc(m[0]) + "</dt><dd>" + esc(m[1]) + "</dd></div>"; }).join("") + "</dl>" +
          '<div class="rcols"><section class="rsec"><h3>工作經歷</h3>' + r.jobs.map(function (j) {
            return '<div class="job"><div class="job-h"><strong>' + esc(j.org) + '</strong><span>' + esc(j.period) + "</span></div><ul>" +
              j.items.map(function (i) { return "<li>" + esc(i) + "</li>"; }).join("") + "</ul></div>";
          }).join("") + "</section>" +
          '<section class="rsec"><h3>自傳</h3>' + r.bio.map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("") + "</section></div></div>";
      }
      app.innerHTML = '<section class="card rcard"><p class="hint">請閱讀兩份履歷。閱讀期間可以點選上方標籤，在兩份履歷之間自由切換。</p>' +
        '<div class="tabs" role="tablist">' + order.map(function (k) {
          return '<button class="tab" role="tab" data-k="' + k + '">' + esc(T.resumes[k].label + "（" + T.resumes[k].name + "）") +
            '<small data-t="' + k + '"></small></button>';
        }).join("") + "</div>" +
        '<div id="rbody"></div></section>' +
        '<div class="nav two"><button class="btn ghost" id="other"></button><button class="btn primary" id="next" disabled>下一步</button></div>';
      var other = $("#other");
      var fontPx = null;
      // 讓履歷剛好放進視窗：兩份履歷使用相同字級（取兩份都放得下的最大字級）
      function layout() {
        var main = document.getElementById("app");
        var narrow = window.innerWidth < 820 || window.innerHeight < 520;
        document.body.classList.toggle("fit-off", narrow);
        if (narrow) { main.style.height = ""; fontPx = null; return; }
        var top = document.querySelector(".topbar").offsetHeight;
        var db = document.getElementById("debugbar"); if (!db.hidden) top += db.offsetHeight;
        main.style.height = (window.innerHeight - top) + "px";
        var rb = $("#rbody");
        // 每條工作項目最多幾行
        function maxLines(el) {
          var m = 1;
          Array.prototype.forEach.call(el.querySelectorAll("li"), function (li) {
            var lh = parseFloat(getComputedStyle(li).lineHeight) || parseFloat(getComputedStyle(li).fontSize) * 1.55;
            m = Math.max(m, Math.round(li.getBoundingClientRect().height / lh));
          });
          return m;
        }
        // 找出兩份履歷都「放得進視窗」且「每條不超過 limit 行」的最大字級
        function fit(limit) {
          var best = 18;
          ["A", "B"].forEach(function (k) {
            rb.innerHTML = resumeHtml(k);
            var el = rb.querySelector(".resume"), lo = 10, hi = 18;
            for (var i = 0; i < 10; i++) {
              var mid = (lo + hi) / 2; el.style.fontSize = mid + "px";
              if (el.scrollHeight <= el.clientHeight + 1 && maxLines(el) <= limit) lo = mid; else hi = mid;
            }
            best = Math.min(best, lo);
          });
          return Math.floor(best * 4) / 4;
        }
        // 優先每條一行；若因此字級小於 14px，放寬為最多兩行
        var f = fit(1);
        if (f < 14) f = Math.max(f, fit(2));
        // 字級下限 14px：仍放不下時，改為履歷框內可捲動，不再縮字
        fontPx = Math.max(14, f);
        rb.innerHTML = resumeHtml(cur);
        rb.querySelector(".resume").style.fontSize = fontPx + "px";
      }
      function onResize() { if (steps()[S.step] !== "resumes") return window.removeEventListener("resize", onResize); layout(); }
      window.addEventListener("resize", onResize);
      function show(k) {
        if (k !== cur) switches++;
        cur = k;
        $("#rbody").innerHTML = resumeHtml(k);
        if (fontPx) $("#rbody .resume").style.fontSize = fontPx + "px";
        $all(".tab").forEach(function (t) { t.setAttribute("aria-selected", t.dataset.k === k ? "true" : "false"); });
        var o = k === "A" ? "B" : "A";
        other.textContent = "切換到" + T.resumes[o].label;
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      $all(".tab").forEach(function (t) { t.onclick = function () { show(t.dataset.k); }; });
      other.onclick = function () { show(cur === "A" ? "B" : "A"); };
      show(cur);
      layout();
      switches = 0;
      visibleClock(function (dt) {
        // 不規定閱讀秒數：點開過即算已閱讀（閱讀秒數仍在背景記錄）
        acc[cur] += dt;
        viewed[cur] = true;
        ["A", "B"].forEach(function (k) {
          var el = $('[data-t="' + k + '"]');
          el.textContent = viewed[k] ? "✓ 已閱讀" : "";
          el.className = viewed[k] ? "ok" : "";
        });
        $("#next").disabled = !(viewed.A && viewed.B);
      });
      $("#next").onclick = function () {
        S.d.resume_order = order.join("");
        S.d.resume_A_sec = Math.round(acc.A); S.d.resume_B_sec = Math.round(acc.B);
        S.d.resume_switches = switches;
        next();
      };
    },

    attention: function () {
      var btn = page(instr([esc(T.q.attentionIntro)]) + radios("q1_1", T.q.q1_1), "下一步");
      btn.onclick = function () {
        var v = radioVal("q1_1");
        if (!requireAll([{ name: "q1_1", v: v }])) return;
        S.d.q1_1 = v; S.d.attn_pass = v === T.q.q1_1.correct ? 1 : 0;
        next();
      };
    },

    pre: function () {
      var tieHtml = C.tieRule === "forced"
        ? '<div id="tiebox" hidden>' + radios("tie", T.q.tie) + "</div>" : "";
      var btn = page(slider("q1_2", T.q.q1_2) + tieHtml + likert("q1_3", T.q.q1_3), "下一步");
      wireSlider("q1_2", function (v) {
        var tb = $("#tiebox"); if (tb) tb.hidden = v !== 50;
      });
      btn.onclick = function () {
        var v = sliderVal("q1_2"), c = radioVal("q1_3");
        var checks = [{ name: "q1_2", v: v }, { name: "q1_3", v: c }];
        var tie = null;
        if (v === 50 && C.tieRule === "forced") { tie = radioVal("tie"); checks.push({ name: "tie", v: tie }); }
        if (!requireAll(checks)) return;
        S.d.q1_2 = v; S.d.q1_3 = c;
        var pref;
        if (v < 50) pref = "A";
        else if (v > 50) pref = "B";
        else if (C.tieRule === "forced") { pref = tie === 1 ? "A" : "B"; S.d.tie_forced_choice = pref; }
        else { pref = rand(["A", "B"]); S.d.tie_random_assign = pref; }
        S.d.initial_pref = pref;
        S.d.persuasion_target = pref === "A" ? "B" : "A";
        next();
      };
    },

    persuasion: function () {
      var c = cond(), target = S.d.persuasion_target, args = T.args[target];
      var cards = c.cards.map(function (x) { return { src: x.src, args: x.args.slice() }; });
      if (S.swap) {
        if (C.aiHumanSwapMode === "sources") { var s0 = cards[0].src; cards[0].src = cards[1].src; cards[1].src = s0; }
        else cards.reverse();
      }
      S.d.source_order = cards.map(function (x) { return x.src; }).join(">");
      S.d.args_order = cards.map(function (x) { return x.args.map(function (i) { return args[i].id; }).join("+"); }).join(">");

      var cardHtml = cards.map(function (x) {
        var s = T.sources[x.src];
        return '<article class="advice"><header class="advisor"><div class="avatar">' + ICON[s.type] + "</div><div>" +
          '<div class="adv-name">' + esc(s.name) + '</div><div class="adv-bio">' + esc(s.bio) + "</div></div></header>" +
          '<div class="reasons">' + x.args.map(function (i) { return "<p>" + esc(args[i].text) + "</p>"; }).join("") + "</div></article>";
      }).join("");

      var intro = c.nSources === 1 ? T.persuasionIntro.single : T.persuasionIntro.multi;
      var indep = c.independence;
      if (C.chatMode && !indep) return chatPage(cards, args, intro);
      var html = instr([esc(intro)]) +
        (indep ? '<p class="indep">' + esc(T.independence[indep].text) + "</p>" + animHtml(cards, indep) : "") +
        '<div class="advices' + (cards.length === 1 ? " single" : "") + (indep ? " waiting" : "") + '">' + cardHtml + "</div>";
      var btn = page(html, "下一步");
      holdButton(btn, C.minDwell.persuasion, "下一步");
      if (indep) {
        playAnim(indep, function () {
          var a = $(".advices"); a.classList.remove("waiting"); a.classList.add("reveal");
        });
      }
      btn.onclick = function () {
        S.d.persuasion_sec = Math.round((Date.now() - pageStart) / 100) / 10;
        next();
      };
    },

    post: function () {
      var btn = page(slider("q1_4", T.q.q1_4) + likert("q1_5", T.q.q1_5), "下一步");
      wireSlider("q1_4");
      btn.onclick = function () {
        var v = sliderVal("q1_4"), c = radioVal("q1_5");
        if (!requireAll([{ name: "q1_4", v: v }, { name: "q1_5", v: c }])) return;
        S.d.q1_4 = v; S.d.q1_5 = c;
        S.d.pref_change_raw = v - S.d.q1_2;
        S.d.change_toward_target = S.d.persuasion_target === "B" ? v - S.d.q1_2 : S.d.q1_2 - v;
        S.d.conf_change = c - S.d.q1_3;
        next();
      };
    },

    recall: function () {
      var btn = page(radios("fb_recall", T.recall), "下一步");
      btn.onclick = function () {
        var v = radioVal("fb_recall");
        if (!requireAll([{ name: "fb_recall", v: v }])) return;
        var correct = { "AI": 1, "Human": 2, "AI-AI": 3, "Human-Human": 4, "AI-Human": 5 }[cond().composition];
        S.d.fb_recall = v; S.d.fb_recall_correct = v === correct ? 1 : 0;
        next();
      };
    },

    eval: function () {
      var q = T.q;
      // 依說服頁的呈現順序列出顧問（已含 AI–人類的隨機對調）
      var srcs = (S.d.source_order || cond().cards.map(function (x) { return x.src; }).join(">")).split(">");
      var reminder = '<div class="src-reminder"><span class="lbl">' + esc(q.evalReminder) + "</span>" +
        srcs.map(function (id) {
          var s = T.sources[id];
          return '<span class="member"><span class="avatar xs">' + ICON[s.type] + "</span>" + esc(s.name) + "</span>";
        }).join("") + "</div>";
      var fill = function (t, name) { return { text: t.text.replace("{name}", name), lo: t.lo, hi: t.hi }; };
      var perSource = srcs.map(function (id) {
        var s = T.sources[id];
        return '<div class="adv-rate"><div class="adv-rate-h"><span class="avatar sm">' + ICON[s.type] + "</span>" + esc(s.name) + "</div>" +
          likert("q2_2_" + id, fill(q.q2_2_src, s.name)) + likert("q2_4_" + id, fill(q.q2_4_src, s.name)) + "</div>";
      }).join("");
      var btn = page(instr([esc(q.evalIntro)]) + reminder +
        likert("q2_1", q.q2_1) + likert("q2_3", q.q2_3) +
        (srcs.length > 1 ? '<p class="sub-intro">' + esc(q.perSourceIntro) + "</p>" : "") + perSource +
        '<fieldset class="q" data-q="q2_5"><legend>' + esc(q.q2_5.text) + '</legend><p class="hint">' + esc(q.q2_5.hint) +
        '</p><textarea name="q2_5" rows="5" maxlength="2000"></textarea></fieldset>', "下一步");
      btn.onclick = function () {
        var vals = { q2_1: radioVal("q2_1"), q2_3: radioVal("q2_3") };
        srcs.forEach(function (id) { vals["q2_2_" + id] = radioVal("q2_2_" + id); vals["q2_4_" + id] = radioVal("q2_4_" + id); });
        vals.q2_5 = $('textarea[name="q2_5"]').value.trim();
        if (!requireAll(Object.keys(vals).map(function (k) { return { name: k, v: vals[k] }; }))) return;
        Object.keys(vals).forEach(function (k) { S.d[k] = vals[k]; });
        // 各顧問平均：維持與原本「整體」題目相同的欄位，方便跨條件比較
        var mean = function (pre) { return Math.round(srcs.reduce(function (a, id) { return a + vals[pre + id]; }, 0) / srcs.length * 100) / 100; };
        S.d.q2_2 = mean("q2_2_"); S.d.q2_4 = mean("q2_4_");
        next();
      };
    },

    manip: function () {
      var btn = page(likert("q2_6", T.q.q2_6), "下一步");
      btn.onclick = function () {
        var v = radioVal("q2_6");
        if (!requireAll([{ name: "q2_6", v: v }])) return;
        S.d.q2_6 = v; next();
      };
    },

    background: function () {
      var q = T.q;
      var btn = page(instr([esc(q.bgIntro)]) +
        '<fieldset class="q" data-q="q3_1"><legend>' + esc(q.q3_1) + '</legend><div class="inline"><input type="number" name="q3_1" min="15" max="99" inputmode="numeric"> 歲</div></fieldset>' +
        radios("q3_2", q.q3_2) + radios("q3_3", q.q3_3) + likert("q3_4", q.q3_4) + radios("q3_5", q.q3_5) +
        radios("q3_6", q.q3_6, '<input type="text" name="q3_6_text" class="detail" placeholder="' + esc(q.q3_6.detail) + '" hidden maxlength="300">') +
        (C.collectContact ?
          '<fieldset class="q" data-q="q3_7"><legend>' + esc(q.q3_7.text) + '</legend><p class="hint">' + esc(q.q3_7.hint) +
          '</p><input type="email" name="q3_7" autocomplete="email" placeholder="name@example.com"></fieldset>' +
          radios("q3_8", q.q3_8) : ""), C.pilotFeedback ? "下一步" : "送出問卷");
      $all('input[name="q3_6"]').forEach(function (r) {
        r.addEventListener("change", function () { $('input[name="q3_6_text"]').hidden = radioVal("q3_6") !== 1; });
      });
      btn.onclick = function () {
        var age = $('input[name="q3_1"]').value.trim();
        var email = C.collectContact ? $('input[name="q3_7"]').value.trim() : "";
        var ageOk = /^\d{1,2}$/.test(age) && +age >= 15 && +age <= 99;
        var emailOk = email === "" ? !C.emailRequired : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
        var vals = { q3_1: ageOk ? +age : null, q3_2: radioVal("q3_2"), q3_3: radioVal("q3_3"), q3_4: radioVal("q3_4"),
          q3_5: radioVal("q3_5"), q3_6: radioVal("q3_6") };
        if (C.collectContact) { vals.q3_7 = emailOk ? email : null; vals.q3_8 = radioVal("q3_8"); }
        if (!requireAll(Object.keys(vals).map(function (k) { return { name: k, v: vals[k] }; }))) {
          if (!ageOk && age !== "") toast("年齡請填寫 15–99 之間的整數。");
          else if (!emailOk && email !== "") toast("Email 格式似乎不正確，請再確認。");
          return;
        }
        Object.keys(vals).forEach(function (k) { S.d[k] = vals[k]; });
        S.d.q3_6_text = vals.q3_6 === 1 ? $('input[name="q3_6_text"]').value.trim() : "";
        next();
      };
    },

    pilot: function () {
      var P = T.pilot;
      function open(name, q, rows) {
        var optional = q.hint === "選填";
        return '<fieldset class="q' + (optional ? " optional" : "") + '" data-q="' + name + '"><legend>' + esc(q.text) + "</legend>" +
          (q.hint && !optional ? '<p class="hint">' + esc(q.hint) + "</p>" : "") +
          '<textarea name="' + name + '" rows="' + rows + '" maxlength="2000"></textarea></fieldset>';
      }
      // 只保留開放式問題（選擇題與量表題已移除）
      var btn = page(instr([esc(P.intro)]) +
        open("fb_other", P.other, 5), "送出");
      btn.onclick = function () {
        var txt = function (n) { return $('textarea[name="' + n + '"]').value.trim(); };
        var vals = { fb_other: txt("fb_other") };
        if (!requireAll(Object.keys(vals).map(function (k) { return { name: k, v: vals[k] }; }))) return;
        Object.keys(vals).forEach(function (k) { S.d[k] = vals[k]; });
        next();
      };
    },

    submit: function () {
      app.innerHTML = '<section class="card center"><div class="spinner"></div><h1>資料傳送中…</h1><p>請勿關閉此頁面。</p><div id="sendmsg"></div></section>';
      submitData();
    },

    debrief: function () {
      var extra = "";
      if (S.localOnly) {
        extra = '<div class="warn"><strong>測試提醒：</strong>config.js 尚未設定 backendUrl，資料沒有上傳。' +
          '<button class="btn ghost small" id="dl">下載這筆資料（JSON）</button><pre>' + esc(JSON.stringify(payload(), null, 2)) + "</pre></div>";
      }
      app.innerHTML = '<section class="card"><h1>感謝您的參與</h1>' + instr((C.collectContact ? T.debrief : T.debriefNoContact).map(esc)) +
        '<p class="pid">您的參與編號：<code>' + esc(S.pid) + "</code><br>如日後希望撤回您的資料，請來信研究者（" +
        esc(C.researcherContact) + "）並提供此編號。</p>" + extra + "</section>";
      document.getElementById("progress").style.width = "100%";
      var dl = $("#dl");
      if (dl) dl.onclick = function () {
        var blob = new Blob([JSON.stringify(payload(), null, 2)], { type: "application/json" });
        var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = S.pid + ".json"; a.click();
      };
      if (!DEBUG) localStorage.setItem(DONE, S.pid);
      localStorage.removeItem(KEY);
    }
  };

  /* ---------------- 分派條件 ---------------- */
  function assign() {
    var list = T.conditions[S.exp];
    var forced = qs.get("cond");
    var valid = function (id) { return list.some(function (c) { return c.id === id; }); };
    var p;
    if (forced && valid(forced)) {
      p = Promise.resolve({ c: forced, m: "url" });
    } else if (C.backendUrl) {
      p = fetchTimeout(C.backendUrl + "?action=assign&exp=" + encodeURIComponent(S.exp) + "&pid=" + encodeURIComponent(S.pid) + (DEBUG ? "&debug=1" : ""), {}, 8000)
        .then(function (r) { return r.json(); })
        .then(function (j) { return j.ok && valid(j.condition) ? { c: j.condition, m: "balanced" } : null; })
        .catch(function () { return null; });
    } else {
      p = Promise.resolve(null);
    }
    return p.then(function (r) {
      if (!r) r = { c: rand(list).id, m: "random" };
      S.cond = r.c; S.d.assign_method = r.m;
      S.swap = cond().swappable ? Math.random() < 0.5 : false;
      S.resumeOrder = C.randomizeResumeOrder && Math.random() < 0.5 ? ["B", "A"] : ["A", "B"];
      save();
    });
  }

  /* ---------------- 資料 ---------------- */
  function payload() {
    var c = cond() || {};
    var out = {
      type: "response",
      pid: S.pid, exp: S.exp, condition: S.cond, condition_label: c.label,
      composition: c.composition, independence: c.independence || "", n_sources: c.nSources,
      swapped: S.swap ? 1 : 0, swap_mode: S.swap ? C.aiHumanSwapMode : "",
      started_at: S.startedAt, finished_at: S.finishedAt,
      duration_sec: S.finishedAt ? Math.round((new Date(S.finishedAt) - new Date(S.startedAt)) / 1000) : "",
      debug: DEBUG ? 1 : 0, user_agent: navigator.userAgent, screen: screen.width + "x" + screen.height
    };
    Object.keys(S.d).forEach(function (k) { out[k] = S.d[k]; });
    Object.keys(S.dwell).forEach(function (k) { out["dwell_" + k] = S.dwell[k]; });
    return out;
  }

  function post(body) {
    return fetchTimeout(C.backendUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },  // 避免 CORS 預檢
      body: JSON.stringify(body)
    }, 15000).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.error || "backend error");
      return j;
    });
  }

  function sendEvent(e) {
    if (!C.backendUrl) return;
    e.type = "event"; e.pid = S ? S.pid : ""; e.exp = S ? S.exp : ""; e.at = new Date().toISOString(); e.debug = DEBUG ? 1 : 0;
    post(e).catch(function () {});
  }

  function submitData() {
    S.finishedAt = S.finishedAt || new Date().toISOString(); save();
    var data = payload();
    if (!C.backendUrl) {
      S.localOnly = true; console.warn("[實驗平台] 未設定 backendUrl，資料未上傳：", data);
      return next();
    }
    var tries = 0;
    (function attempt() {
      tries++;
      post(data).then(function () { next(); }).catch(function () {
        if (tries < 3) return later(1500 * tries, attempt);
        queue(data);
        var m = document.getElementById("sendmsg");
        m.innerHTML = '<div class="warn">資料暫時無法送出，可能是網路不穩定。您的填答已暫存在此裝置。<br>' +
          '請確認網路連線後按「重新送出」。若仍無法送出，請聯絡研究者並提供參與編號：<code>' + esc(S.pid) + "</code></div>" +
          '<button class="btn primary" id="retry">重新送出</button>';
        document.getElementById("retry").onclick = function () { m.innerHTML = ""; tries = 0; attempt(); };
      });
    })();
  }

  function queue(data) {
    var q = []; try { q = JSON.parse(localStorage.getItem(QUEUE)) || []; } catch (e) {}
    if (!q.some(function (x) { return x.pid === data.pid; })) q.push(data);
    localStorage.setItem(QUEUE, JSON.stringify(q));
  }
  function flushQueue() {
    if (!C.backendUrl) return;
    var q = []; try { q = JSON.parse(localStorage.getItem(QUEUE)) || []; } catch (e) {}
    if (!q.length) return;
    q.forEach(function (d) {
      post(d).then(function () {
        var rest = (JSON.parse(localStorage.getItem(QUEUE)) || []).filter(function (x) { return x.pid !== d.pid; });
        localStorage.setItem(QUEUE, JSON.stringify(rest));
      }).catch(function () {});
    });
  }

  /* ---------------- 啟動 ---------------- */
  function init() {
    flushQueue();
    if (!DEBUG && localStorage.getItem(DONE)) {
      app.innerHTML = '<section class="card center"><h1>您已完成本研究</h1><p>感謝您的參與！每位參與者僅能填答一次。</p></section>';
      return;
    }
    var exp = qs.get("exp") || C.defaultExperiment;
    if (!T.conditions[exp] || C.enabledExperiments.indexOf(exp) === -1) exp = C.enabledExperiments[0];
    S = load();
    if (!S || S.exp !== exp || (DEBUG && qs.get("cond") && S.cond && S.cond !== qs.get("cond"))) {
      S = { pid: uid(), exp: exp, step: 0, d: {}, dwell: {}, startedAt: new Date().toISOString() };
      save();
    }
    // 若重新整理時停在「送出」頁，直接重送
    history.replaceState({ p: 0 }, "");
    history.pushState({ p: 1 }, "");
    window.addEventListener("popstate", function () {
      history.pushState({ p: 1 }, "");
      toast("本研究無法返回上一頁，請使用頁面上的按鈕繼續。");
    });
    window.addEventListener("beforeunload", function (e) {
      var n = steps()[S && S.step];
      if (S && S.step > 0 && n !== "debrief" && localStorage.getItem(KEY)) { e.preventDefault(); e.returnValue = ""; }
    });
    render();
  }

  init();
})();
