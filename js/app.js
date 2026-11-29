/* 灵豆英语 — 少儿英语启蒙 PWA
 * 纯前端实现：路由 / 状态 / TTS / 跟读 / 词书 / 打卡 / 测验
 */
(function () {
  'use strict';

  /* ============================== 基础工具 ============================== */
  var appEl = document.getElementById('app');
  var sheetRoot = document.getElementById('sheet-root');
  var toastRoot = document.getElementById('toast-root');

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function todayISO(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function fmtTime(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    return Math.floor(sec / 60) + ':' + pad(sec % 60);
  }
  function uid() { return Math.random().toString(36).slice(2, 9); }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

  function toast(msg, ms) {
    var t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    toastRoot.appendChild(t);
    setTimeout(function () {
      t.style.transition = 'opacity .2s, transform .2s';
      t.style.opacity = '0';
      t.style.transform = 'translateY(6px)';
      setTimeout(function () { t.remove(); }, 220);
    }, ms || 1700);
  }

  function haptic() {
    try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) {}
  }

  function on(root, sel, evt, fn) {
    $$(sel, root).forEach(function (el) { el.addEventListener(evt, fn); });
  }

  /* ---------------------------- 声音 ---------------------------- */
  var audioCtx = null;
  function beep(freq, dur, type) {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var o = audioCtx.createOscillator();
      var g = audioCtx.createGain();
      o.type = type || 'sine';
      o.frequency.value = freq;
      g.gain.value = 0.0001;
      o.connect(g); g.connect(audioCtx.destination);
      var t = audioCtx.currentTime;
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (dur || 0.18));
      o.start(t); o.stop(t + (dur || 0.2) + 0.02);
    } catch (e) {}
  }
  function sfxOk() { beep(660, 0.12); setTimeout(function () { beep(990, 0.16); }, 110); }
  function sfxBad() { beep(220, 0.22, 'sawtooth'); }

  var voiceCache = [];
  function loadVoices() {
    try { voiceCache = window.speechSynthesis ? speechSynthesis.getVoices() : []; } catch (e) { voiceCache = []; }
  }
  if (window.speechSynthesis) {
    loadVoices();
    speechSynthesis.onvoiceschanged = loadVoices;
  }
  function speak(text, opts) {
    opts = opts || {};
    if (!window.speechSynthesis) { toast('当前浏览器不支持语音朗读'); return; }
    var s = String(text || '').trim();
    if (!s) return;
    try {
      var accent = opts.accent || store.get().settings.accent || 'en-US';
      var u = new SpeechSynthesisUtterance(s);
      u.lang = accent;
      u.rate = opts.rate || store.get().settings.rate || 0.9;
      u.pitch = 1.03;
      u.volume = 1;
      var exact = voiceCache.filter(function (x) { return String(x.lang || '').replace('_', '-').toLowerCase() === accent.toLowerCase(); });
      var loose = exact.length ? exact : voiceCache.filter(function (x) { return String(x.lang || '').toLowerCase().indexOf(accent.slice(0, 2).toLowerCase()) === 0; });
      if (loose.length) u.voice = loose[0];
      // 先 resume，避免 Chrome 把语音队列挂起；正在朗读时才 cancel
      if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
      speechSynthesis.resume();
      speechSynthesis.speak(u);
    } catch (e) {}
  }

  // 首次触摸时解锁音频（WebAudio 与 TTS）
  var audioUnlocked = false;
  function unlockAudio() {
    if (audioUnlocked) return;
    audioUnlocked = true;
    try { if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume(); } catch (e) {}
    try { if (window.speechSynthesis) speechSynthesis.resume(); } catch (e) {}
  }
  document.addEventListener('pointerdown', unlockAudio, { passive: true });

  /* ---------------------------- 底部弹层 ---------------------------- */
  function openSheet(html, opts) {
    opts = opts || {};
    closeSheet();
    var mask = document.createElement('div');
    mask.className = 'sheet-mask';
    mask.innerHTML = '<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>' + html + '</div>';
    mask.addEventListener('click', function (e) { if (e.target === mask && opts.dismissible !== false) closeSheet(); });
    sheetRoot.appendChild(mask);
    document.body.style.overflow = 'hidden';
    return mask;
  }
  function closeSheet() {
    sheetRoot.innerHTML = '';
    document.body.style.overflow = '';
  }
  window.addEventListener('hashchange', closeSheet);

  /* ============================== 本地状态 ============================== */
  var KEY = 'lingokid.state.v1';
  var defaultState = function () {
    return {
      v: 1,
      profile: { nick: '小豆芽', avatar: '🫘', levelId: 'l1', vip: false, joined: todayISO() },
      settings: { accent: 'en-US', rate: 0.9, autoplay: true, zhSub: true, dailyGoal: 15 },
      streak: { days: {}, last: null },
      epProgress: {},
      unitProgress: {},
      wordbook: [],
      favorites: [],
      history: [],
      quizResults: {},
      mistakes: [],
      minutes: 0
    };
  };

  var store = (function () {
    var s = defaultState();
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (p && typeof p === 'object') s = Object.assign(defaultState(), p);
      }
    } catch (e) {}
    var timer = null;
    function save() {
      clearTimeout(timer);
      timer = setTimeout(function () {
        try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
      }, 120);
    }
    return {
      get: function () { return s; },
      save: save,
      reset: function () { s = defaultState(); save(); },
      addMinutes: function (m) {
        s.minutes = (s.minutes || 0) + m;
        var d = todayISO();
        s.streak.days[d] = (s.streak.days[d] || 0) + m;
        s.streak.last = d;
        save();
      },
      markDay: function () {
        var d = todayISO();
        if (!s.streak.days[d]) { s.streak.days[d] = 1; s.streak.last = d; save(); }
      },
      streakDays: function () {
        var n = 0, d = new Date();
        for (var i = 0; i < 400; i++) {
          var k = todayISO(d);
          if (s.streak.days[k]) { n++; d.setDate(d.getDate() - 1); }
          else if (i === 0) { d.setDate(d.getDate() - 1); }
          else break;
        }
        return n;
      },
      wordCount: function () { return s.wordbook.length; },
      inWordbook: function (w) { return s.wordbook.some(function (x) { return x.w === w; }); },
      toggleWord: function (w, from) {
        var i = -1;
        s.wordbook.forEach(function (x, idx) { if (x.w === w.w) i = idx; });
        if (i >= 0) { s.wordbook.splice(i, 1); save(); return false; }
        s.wordbook.unshift({ w: w.w, ipa: w.ipa || '', zh: w.zh || '', eg: w.eg || '', egZh: w.egZh || '', from: from || '', at: Date.now() });
        save(); return true;
      },
      isFav: function (t, id) { return s.favorites.some(function (x) { return x.type === t && x.id === id; }); },
      toggleFav: function (t, id, title, extra) {
        var i = -1;
        s.favorites.forEach(function (x, idx) { if (x.type === t && x.id === id) i = idx; });
        if (i >= 0) { s.favorites.splice(i, 1); save(); return false; }
        s.favorites.unshift(Object.assign({ type: t, id: id, title: title, at: Date.now() }, extra || {}));
        save(); return true;
      },
      pushHistory: function (t, id, title, extra) {
        s.history = s.history.filter(function (x) { return !(x.type === t && x.id === id); });
        s.history.unshift(Object.assign({ type: t, id: id, title: title, at: Date.now() }, extra || {}));
        if (s.history.length > 60) s.history.length = 60;
        save();
      },
      unit: function (id) {
        if (!s.unitProgress[id]) s.unitProgress[id] = { words: [], done: false, quiz: null };
        return s.unitProgress[id];
      },
      ep: function (id) {
        if (!s.epProgress[id]) s.epProgress[id] = { pos: 0, done: false, at: 0 };
        return s.epProgress[id];
      },
      addMistake: function (m) {
        if (!m || !m.answer) return;
        var key = m.type + '|' + String(m.answer).toLowerCase();
        var i = -1;
        s.mistakes.forEach(function (x, idx) { if (x.key === key) i = idx; });
        var rec = {
          id: 'm' + Date.now() + Math.floor(Math.random() * 1000),
          key: key, type: m.type, prompt: m.prompt || '', answer: m.answer,
          your: m.your || '', source: m.source || '', at: Date.now(), tries: 1
        };
        if (i >= 0) { rec.id = s.mistakes[i].id; rec.tries = (s.mistakes[i].tries || 1) + 1; s.mistakes.splice(i, 1); }
        s.mistakes.unshift(rec);
        if (s.mistakes.length > 200) s.mistakes.length = 200;
        save();
      },
      removeMistake: function (id) {
        s.mistakes = s.mistakes.filter(function (x) { return x.id !== id; });
        save();
      },
      clearMistakes: function () { s.mistakes = []; save(); }
    };
  })();

  /* ============================== 数据 ============================== */
  var LG = window.LG || {};
  var kids = LG.kids || { levels: [], series: [] };
  var textbook = LG.textbook || { edition: '人教版（PEP）', books: [] };
  var CAT_NAMES = { song: '儿歌', cartoon: '动画', picture: '绘本', phonics: '自然拼读', graded: '分级阅读', daily: '亲子口语' };

  function levels() { return kids.levels || []; }
  function allSeries() { return kids.series || []; }
  function seriesById(id) { return allSeries().filter(function (s) { return s.id === id; })[0]; }
  function epById(id) {
    var found = null;
    allSeries().forEach(function (s) { (s.episodes || []).forEach(function (e) { if (e.id === id) found = { s: s, e: e }; }); });
    return found;
  }
  function bookById(id) { return (textbook.books || []).filter(function (b) { return b.id === id; })[0]; }
  function unitById(bookId, unitId) {
    var b = bookById(bookId); if (!b) return null;
    var a = b.units || [];
    for (var i = 0; i < a.length; i++) if (a[i].id === unitId) return { book: b, unit: a[i], index: i };
    return null;
  }
  function levelName(id) {
    var l = levels().filter(function (x) { return x.id === id; })[0];
    return l ? l.name : '';
  }
  function levelColor(id) {
    var l = levels().filter(function (x) { return x.id === id; })[0];
    return l ? l.color : '#FFB03A';
  }

  /* ============================== 通用组件 ============================== */
  function nav(active) {
    var items = [
      { id: 'kids', icon: '🧸', label: '少儿', href: '#/kids' },
      { id: 'books', icon: '📚', label: '教材同步', href: '#/books' },
      { id: 'me', icon: '🌈', label: '我的', href: '#/me' }
    ];
    return '<nav class="nav">' + items.map(function (it) {
      return '<button class="' + (active === it.id ? 'on' : '') + '" data-nav="' + it.href + '">' +
        '<span class="ni">' + it.icon + '</span><span>' + it.label + '</span></button>';
    }).join('') + '</nav>';
  }

  function topbar(title, opts) {
    opts = opts || {};
    var back = opts.back === false ? '<span class="spacer"></span>' :
      '<button class="icon-btn" data-back="' + (opts.back || '') + '" aria-label="返回">‹</button>';
    var right = opts.right || '<span class="spacer"></span>';
    return '<div class="topbar">' + back + '<div class="topbar-title">' + esc(title) + '</div>' + right + '</div>';
  }

  function ring(p) {
    return '<div class="progress-ring" style="--p:' + clamp(p, 0, 100) + '"><i>' + Math.round(p) + '%</i></div>';
  }

  function seriesCard(s) {
    var epCount = (s.episodes || []).length;
    var done = (s.episodes || []).filter(function (e) { return store.ep(e.id).done; }).length;
    var p = epCount ? Math.round(done / epCount * 100) : 0;
    var bg = s.cover
      ? 'background-image:url(' + esc(s.cover) + ');background-size:cover;background-position:center'
      : 'background:linear-gradient(135deg,' + esc(s.color || '#FFD166') + ',' + esc(s.color2 || s.color || '#FF9A5A') + ')';
    return '<button class="series-card" data-series="' + esc(s.id) + '">' +
      '<div class="cover' + (s.cover ? ' has-photo' : '') + '" style="' + bg + '">' +
      (s.cover ? '' : '<span>' + (s.emoji || '📺') + '</span>') +
      '<span class="badge">' + esc(levelName(s.levelId)) + '</span>' +
      (p > 0 ? '<span class="ep">' + p + '%</span>' : '<span class="ep">' + epCount + '集</span>') +
      '</div>' +
      '<div class="sc-body"><h4>' + esc(s.title) + '</h4><p>' + esc((s.tags || []).join(' · ') || s.enTitle || '') + '</p></div>' +
      '</button>';
  }

  function emptyBox(emoji, text) {
    return '<div class="empty"><div class="e">' + emoji + '</div><p>' + esc(text) + '</p></div>';
  }

  /* ============================== 少儿频道 ============================== */
  var kidsFilter = { levelId: 'l1', cat: 'all' };

  function viewKids() {
    var st = store.get();
    var lv = levels().filter(function (x) { return x.id === kidsFilter.levelId; })[0] || levels()[0] || { id: 'l1', name: '小阶1' };
    var list = allSeries().filter(function (s) { return s.levelId === lv.id; });
    if (kidsFilter.cat !== 'all') list = list.filter(function (s) { return s.category === kidsFilter.cat; });

    var continueItem = null;
    var hist = st.history.filter(function (h) { return h.type === 'ep'; })[0];
    if (hist) {
      var hit = epById(hist.id);
      if (hit) continueItem = hit;
    }
    if (!continueItem) {
      // 没有历史时，推荐当前阶段第一个未完成剧集
      for (var si = 0; si < list.length && !continueItem; si++) {
        var eps = list[si].episodes || [];
        for (var ei = 0; ei < eps.length; ei++) {
          if (!store.ep(eps[ei].id).done) { continueItem = { s: list[si], e: eps[ei] }; break; }
        }
      }
    }

    var videoSeries = allSeries().filter(function (x) {
      return (x.episodes || []).some(function (e) { return e.video; });
    })[0];
    var banners = allSeries().slice(0, 4);
    if (videoSeries && banners.indexOf(videoSeries) < 0) banners = [videoSeries].concat(banners.slice(0, 3));

    var html = '<div class="screen">' +
      '<div class="home-head">' +
        '<div class="avatar">' + esc(st.profile.avatar) + '</div>' +
        '<div><div class="hi">你好，小小英语家</div><div class="name">' + esc(st.profile.nick) + '</div></div>' +
        '<button class="icon-btn" data-search style="margin-left:auto">🔍</button>' +
        '<div class="streak" style="margin-left:8px">🔥 ' + store.streakDays() + ' 天</div>' +
      '</div>';

    html += '<div class="levels">' + levels().map(function (l) {
      return '<button class="level-pill ' + (l.id === lv.id ? 'on' : '') + '" data-level="' + esc(l.id) + '">' + esc(l.name) + '</button>';
    }).join('') + '</div>';

    if (banners.length) {
      html += '<div class="banner-wrap"><div class="banners" id="banners">' + banners.map(function (s, i) {
        return '<div class="banner" data-series="' + esc(s.id) + '" style="background:linear-gradient(135deg,' + esc(s.color || '#FFB03A') + ',' + esc(s.color2 || '#FF7A45') + ')">' +
          '<div class="b-emoji">' + (s.emoji || '📺') + '</div>' +
          '<div><div class="b-kicker">' + esc(levelName(s.levelId)) + ' · ' + esc(CAT_NAMES[s.category] || '精选') + '</div>' +
          '<div class="b-title">' + esc(s.title) + '</div>' +
          '<div class="b-sub">' + esc((s.desc || '').slice(0, 22)) + '</div></div>' +
          '<span class="b-go">去观看</span></div>';
      }).join('') + '</div><div class="dots" id="dots">' + banners.map(function (_, i) {
        return '<i class="dot ' + (i === 0 ? 'on' : '') + '"></i>';
      }).join('') + '</div></div>';
    }

    if (continueItem) {
      var ep = continueItem.e, se = continueItem.s;
      var pr = store.ep(ep.id);
      var total = (se.episodes || []).length || 1;
      var pct = Math.round((pr.done ? 1 : clamp(pr.pos + 1, 0, (ep.lines || []).length) / ((ep.lines || []).length || 1)) * 100);
      html += '<button class="continue" data-ep="' + esc(ep.id) + '" style="width:calc(100% - 36px)">' +
        '<div class="cv">' + (se.emoji || '📺') + '</div>' +
        '<div class="ct"><h4>继续学习 · ' + esc(ep.title) + '</h4>' +
        '<p>' + esc(se.title) + ' · 第 ' + (ep.no || 1) + ' 集</p>' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div></div>' +
        '<div class="play">▶</div></button>';
    }

    html += '<div class="section"><div class="section-head"><div class="section-title">' + esc(lv.name) + '<small>' + esc(lv.age || '') + ' · ' + esc(lv.desc || '') + '</small></div>' +
      '<span class="link-more">共 ' + list.length + ' 个系列</span></div>';

    html += '<div class="chips">' + [{ id: 'all', name: '全部' }].concat(Object.keys(CAT_NAMES).map(function (k) { return { id: k, name: CAT_NAMES[k] }; })).map(function (c) {
      return '<button class="chip ' + (kidsFilter.cat === c.id ? 'on' : '') + '" data-cat="' + c.id + '">' + c.name + '</button>';
    }).join('') + '</div>';

    html += '<div class="grid-2 mt16">' + (list.length ? list.map(seriesCard).join('') : '') + '</div>';
    if (!list.length) html += emptyBox('🌱', '这个阶段的内容正在准备中，先看看其他阶段吧');

    html += '<div class="mascot-bubble"><div class="mascot">🫘</div><div class="bubble">每天 <b>15 分钟</b>，先听再看，跟着字幕大声读出来，耳朵和嘴巴一起学英语～</div></div>';

    html += '</div>' + nav('kids');
    render(html);
    hookKids();
  }

  function hookKids() {
    on(appEl, '[data-level]', 'click', function () {
      kidsFilter.levelId = this.getAttribute('data-level');
      haptic(); viewKids();
    });
    on(appEl, '[data-cat]', 'click', function () {
      kidsFilter.cat = this.getAttribute('data-cat');
      haptic(); viewKids();
    });
    on(appEl, '[data-series]', 'click', function () { go('#/kids/series/' + this.getAttribute('data-series')); });
    on(appEl, '[data-ep]', 'click', function () { go('#/play/' + this.getAttribute('data-ep')); });
    on(appEl, '[data-search]', 'click', function () { go('#/kids/search'); });
    var wrap = $('#banners'), dots = $('#dots');
    if (wrap && dots) {
      wrap.addEventListener('scroll', function () {
        var i = Math.round(wrap.scrollLeft / (wrap.firstElementChild ? wrap.firstElementChild.offsetWidth + 14 : 1));
        $$('.dot', dots).forEach(function (d, idx) { d.className = 'dot' + (idx === i ? ' on' : ''); });
      });
    }
  }

  function viewSeries(id) {
    var s = seriesById(id);
    if (!s) { go('#/kids'); return; }
    store.pushHistory('series', s.id, s.title, { emoji: s.emoji });
    var eps = s.episodes || [];
    var done = eps.filter(function (e) { return store.ep(e.id).done; }).length;
    var html = '<div class="screen">' +
      topbar(s.title, { back: '#/kids', right: '<button class="icon-btn" data-fav-series="' + esc(s.id) + '">' + (store.isFav('series', s.id) ? '♥' : '♡') + '</button>' }) +
      '<div class="pad"><div class="cover' + (s.cover ? ' has-photo' : '') + '" style="height:180px;border-radius:24px;' +
      (s.cover ? 'background-image:url(' + esc(s.cover) + ');background-size:cover;background-position:center' : 'background:linear-gradient(135deg,' + esc(s.color || '#FFD166') + ',' + esc(s.color2 || '#FF9A5A') + ');font-size:74px') + '">' +
      (s.cover ? '' : (s.emoji || '📺')) + '</div></div>' +
      '<div class="pad mt16"><h2 style="font-size:20px;font-weight:900">' + esc(s.title) + '</h2>' +
      '<div class="pill-row"><span class="pill">' + esc(levelName(s.levelId)) + '</span><span class="pill">' + esc(CAT_NAMES[s.category] || '精选') + '</span>' +
      (s.tags || []).map(function (t) { return '<span class="pill">' + esc(t) + '</span>'; }).join('') + '</div>' +
      '<p style="font-size:13px;color:var(--ink-2);line-height:1.65;margin-top:12px">' + esc(s.desc || '') + '</p>' +
      '<div class="bar" style="margin-top:14px"><i style="width:' + (eps.length ? Math.round(done / eps.length * 100) : 0) + '%"></i></div>' +
      '<div style="font-size:11.5px;color:var(--muted);margin-top:6px">已学 ' + done + ' / ' + eps.length + ' 集</div></div>';

    html += '<div class="section"><div class="section-head"><div class="section-title">全部剧集</div></div><div class="list">' +
      eps.map(function (e, i) {
        var pr = store.ep(e.id);
        return '<button class="row" data-ep="' + esc(e.id) + '">' +
          '<div class="ri" style="background:' + esc(s.color || '#FFE0C2') + '33">' + (pr.done ? '✅' : (i + 1)) + '</div>' +
          '<div class="rt"><h4>' + esc(e.title) + ' <span style="font-weight:600;color:var(--muted);font-size:11px">' + esc(e.en || '') + '</span></h4>' +
          '<p>' + fmtTime(e.duration || 0) + ' · ' + (e.lines || []).length + ' 句台词 · ' + (e.words || []).length + ' 个生词</p></div>' +
          '<div class="rv">' + (pr.pos > 0 && !pr.done ? '继续' : (pr.done ? '已学' : '▶')) + '</div></button>';
      }).join('') + '</div></div>';

    html += '</div>' + nav('kids');
    render(html);
    on(appEl, '[data-ep]', 'click', function () { go('#/play/' + this.getAttribute('data-ep')); });
    on(appEl, '[data-fav-series]', 'click', function () {
      var added = store.toggleFav('series', s.id, s.title, { emoji: s.emoji });
      toast(added ? '已收藏' : '已取消收藏');
      viewSeries(id);
    });
  }

  function viewLevel(id) {
    var lv = levels().filter(function (x) { return x.id === id; })[0];
    if (!lv) { go('#/kids'); return; }
    var list = allSeries().filter(function (s) { return s.levelId === id; });
    var html = '<div class="screen">' + topbar(lv.name, { back: '#/kids' }) +
      '<div class="pad"><div class="bubble" style="border-radius:18px;background:#fff;box-shadow:var(--shadow);padding:16px">' +
      '<div style="font-size:12px;color:var(--muted);font-weight:800">' + esc(lv.age) + '</div>' +
      '<div style="font-size:15px;font-weight:800;margin-top:4px">' + esc(lv.desc) + '</div></div></div>' +
      '<div class="grid-2 mt16">' + list.map(seriesCard).join('') + '</div></div>' + nav('kids');
    render(html);
    on(appEl, '[data-series]', 'click', function () { go('#/kids/series/' + this.getAttribute('data-series')); });
  }

  function viewSearch() {
    var kw = '';
    var html = '<div class="screen">' + topbar('搜索', { back: '#/kids' }) +
      '<div class="search-box"><span>🔍</span><input id="q" placeholder="搜系列、单词，如：颜色 / colour" autocomplete="off"></div>' +
      '<div id="results"><div class="result-hint">输入关键词试试看</div></div></div>' + nav('kids');
    render(html);
    var q = $('#q');
    q.focus();
    q.addEventListener('input', function () {
      kw = q.value.trim().toLowerCase();
      var box = $('#results');
      if (!kw) { box.innerHTML = '<div class="result-hint">输入关键词试试看</div>'; return; }
      var hitSeries = allSeries().filter(function (s) {
        return (s.title + ' ' + (s.enTitle || '') + ' ' + (s.desc || '') + ' ' + (s.tags || []).join(' ')).toLowerCase().indexOf(kw) >= 0;
      });
      var hitWords = [];
      (textbook.books || []).forEach(function (b) {
        (b.units || []).forEach(function (u) {
          (u.words || []).forEach(function (w) {
            if (w.w.toLowerCase().indexOf(kw) === 0 || String(w.zh).indexOf(kw) >= 0) hitWords.push({ w: w, book: b, unit: u });
          });
        });
      });
      var out = '';
      if (hitSeries.length) {
        out += '<div class="section-head" style="margin-top:14px"><div class="section-title">系列</div></div><div class="grid-2">' + hitSeries.slice(0, 6).map(seriesCard).join('') + '</div>';
      }
      if (hitWords.length) {
        out += '<div class="section-head" style="margin-top:18px"><div class="section-title">单词</div></div><div class="list">' + hitWords.slice(0, 12).map(function (x) {
          return '<button class="row" data-word="' + esc(x.w.w) + '"><div class="ri">🔤</div><div class="rt"><h4>' + esc(x.w.w) + ' <span style="font-size:11px;color:var(--muted)">' + esc(x.w.ipa) + '</span></h4><p>' + esc(x.w.zh) + ' · ' + esc(x.book.title) + '</p></div><div class="chev">›</div></button>';
        }).join('') + '</div>';
      }
      if (!out) out = emptyBox('🔎', '没有找到「' + kw + '」，换个词试试');
      box.innerHTML = out;
      on(box, '[data-series]', 'click', function () { go('#/kids/series/' + this.getAttribute('data-series')); });
      on(box, '[data-word]', 'click', function () {
        var row = hitWords.filter(function (x) { return x.w.w === this.getAttribute('data-word'); }.bind(this))[0];
        if (row) wordSheet(row.w, row.book.title + ' · ' + row.unit.title);
      });
    });
  }

  /* ============================== 播放器 ============================== */
  var playerTimer = null;
  function viewPlayer(epId) {
    var hit = epById(epId);
    if (!hit) { go('#/kids'); return; }
    var s = hit.s, e = hit.e;
    var lines = e.lines || [];
    var pr = store.ep(e.id);
    var idx = clamp(pr.pos || 0, 0, Math.max(0, lines.length - 1));
    var playing = false;
    var learned = {};

    store.pushHistory('ep', e.id, e.title, { emoji: s.emoji, series: s.title });

    function draw() {
      var cur = lines[idx] || { en: '', zh: '' };
      var html = '<div class="player">' +
        '<div class="topbar">' +
          '<button class="icon-btn" data-back="#/kids/series/' + esc(s.id) + '">‹</button>' +
          '<div class="topbar-title">' + esc(e.title) + '</div>' +
          '<button class="icon-btn" data-fav-ep="' + esc(e.id) + '">' + (store.isFav('series', s.id) ? '♥' : '♡') + '</button>' +
        '</div>' +
        '<div class="stage" style="background:linear-gradient(160deg,' + esc(s.color || '#6C5CE7') + ',' + esc(s.color2 || '#2D1B4E') + ')">' +
          '<div class="stage-emoji">' + (s.emoji || '📺') + '</div>' +
          '<div class="kicker">' + esc(s.title) + ' · 第 ' + (e.no || 1) + ' 集</div>' +
          '<div class="sub"><span id="stage-en">' + highlightWords(cur.en) + '</span><small id="stage-zh">' + esc(store.get().settings.zhSub ? cur.zh : '') + '</small></div>' +
        '</div>' +
        '<div class="controls">' +
          '<button class="ctrl" data-prev>⏮</button>' +
          '<button class="ctrl main" data-toggle>' + (playing ? '⏸' : '▶') + '</button>' +
          '<button class="ctrl" data-next>⏭</button>' +
        '</div>' +
        '<div class="pad mt16" style="display:flex;align-items:center;gap:10px">' +
          '<div class="bar" style="flex:1"><i id="pbar" style="width:' + (lines.length ? Math.round((idx + 1) / lines.length * 100) : 0) + '%"></i></div>' +
          '<div style="font-size:11px;opacity:.6;font-variant-numeric:tabular-nums">' + (idx + 1) + ' / ' + lines.length + '</div>' +
        '</div>' +
        '<div class="pad mt10" style="display:flex;gap:10px">' +
          '<button class="btn ghost" data-repeat style="background:rgba(255,255,255,.08);color:#fff;border:0">🔁 单句循环</button>' +
          '<button class="btn ghost" data-follow style="background:rgba(255,255,255,.08);color:#fff;border:0">🎙 跟读</button>' +
          '<button class="btn ghost" data-done style="background:' + (pr.done ? 'rgba(63,196,107,.25)' : 'rgba(255,255,255,.08)') + ';color:#fff;border:0">' + (pr.done ? '✓ 已学完' : '完成') + '</button>' +
        '</div>';

      html += '<div class="subs" id="subs">' + lines.map(function (l, i) {
        return '<button class="sub-row ' + (i === idx ? 'on' : '') + '" data-line="' + i + '">' +
          '<span class="t">' + fmtTime(l.t) + '</span>' +
          '<span style="flex:1"><span class="s-en">' + highlightWords(l.en) + '</span>' +
          '<span class="s-zh">' + (store.get().settings.zhSub ? esc(l.zh) : '') + '</span></span></button>';
      }).join('') + '</div>';

      if ((e.words || []).length) {
        html += '<div class="section"><div class="section-head"><div class="section-title" style="color:#fff;font-size:15px">本集生词</div></div>' +
          '<div style="display:flex;gap:10px;overflow-x:auto;padding:0 16px 8px">' + e.words.map(function (w) {
            return '<button data-word="' + esc(w.w) + '" style="flex:none;background:rgba(255,255,255,.1);color:#fff;border-radius:14px;padding:10px 14px;text-align:left">' +
              '<div style="font-size:14px;font-weight:800">' + esc(w.w) + '</div><div style="font-size:10.5px;opacity:.65">' + esc(w.zh) + '</div></button>';
          }).join('') + '</div></div>';
      }
      html += '</div>';
      render(html);
      hookPlayer();
    }

    function highlightWords(text) {
      return esc(text).replace(/([A-Za-z][A-Za-z'’-]*)/g, '<span class="tap-word" data-tap="$1">$1</span>');
    }

    function hookPlayer() {
      on(appEl, '[data-line]', 'click', function () {
        idx = parseInt(this.getAttribute('data-line'), 10) || 0;
        stop(); draw(); speakLine();
      });
      on(appEl, '[data-prev]', 'click', function () { idx = clamp(idx - 1, 0, lines.length - 1); stop(); draw(); });
      on(appEl, '[data-next]', 'click', function () { idx = clamp(idx + 1, 0, lines.length - 1); stop(); draw(); });
      on(appEl, '[data-toggle]', 'click', function () { playing ? stop() : play(); });
      on(appEl, '[data-repeat]', 'click', function () { speakLine(); toast('循环播放这一句'); });
      on(appEl, '[data-done]', 'click', function () { markDone(); });
      on(appEl, '[data-follow]', 'click', function () { followRead(lines[idx] ? lines[idx].en : ''); });
      on(appEl, '[data-fav-ep]', 'click', function () {
        var added = store.toggleFav('series', s.id, s.title, { emoji: s.emoji });
        toast(added ? '已收藏系列' : '已取消收藏'); draw();
      });
      on(appEl, '[data-tap]', 'click', function (ev) {
        ev.stopPropagation();
        var w = this.getAttribute('data-tap');
        var found = (e.words || []).filter(function (x) { return x.w.toLowerCase() === w.toLowerCase(); })[0];
        wordSheet(found || { w: w, ipa: '', zh: '文中单词' }, s.title);
      });
      on(appEl, '[data-word]', 'click', function () {
        var wname = this.getAttribute('data-word');
        var found = (e.words || []).filter(function (x) { return x.w === wname; })[0];
        if (found) wordSheet(found, s.title);
      });
      var subs = $('#subs');
      if (subs) {
        var active = subs.querySelector('.sub-row.on');
        if (active) active.scrollIntoView({ block: 'center' });
      }
    }

    function speakLine() {
      var l = lines[idx]; if (!l) return;
      speak(l.en, { rate: 0.85 });
    }
    function play() {
      playing = true;
      var btn = $('[data-toggle]'); if (btn) btn.textContent = '⏸';
      speakLine();
      playerTimer = setInterval(function () {
        if (idx >= lines.length - 1) { stop(); markDone(); return; }
        idx++;
        var pr2 = store.ep(e.id); pr2.pos = idx; pr2.at = Date.now(); store.save();
        draw(); speakLine();
      }, 2600);
    }
    function stop() {
      playing = false;
      clearInterval(playerTimer); playerTimer = null;
      if (window.speechSynthesis) speechSynthesis.cancel();
      var btn = $('[data-toggle]'); if (btn) btn.textContent = '▶';
    }
    function markDone() {
      var p = store.ep(e.id); p.done = true; p.pos = lines.length - 1; p.at = Date.now(); store.save();
      store.addMinutes(3); store.markDay(); sfxOk();
      toast('完成啦！+3 分钟学习时长');
      draw();
    }

    draw();
    window.__playerStop = stop;
  }

  function followRead(text) {
    if (window.LGPlayer && window.LGPlayer.follow) return window.LGPlayer.follow(text);
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      openSheet('<h3>跟读练习</h3><p style="color:var(--muted);font-size:13px;margin-top:10px">当前浏览器不支持语音识别（建议用 Chrome / Edge）。先听一遍标准发音，再跟着读：</p>' +
        '<div class="eg" style="margin-top:14px">' + esc(text) + '</div>' +
        '<div class="sheet-actions"><button class="btn primary" data-listen>听发音</button><button class="btn" data-close>知道了</button></div>');
      on(sheetRoot, '[data-listen]', 'click', function () { speak(text, { rate: 0.8 }); });
      on(sheetRoot, '[data-close]', 'click', closeSheet);
      return;
    }
    var rec = new SR();
    rec.lang = store.get().settings.accent;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    openSheet('<h3>请跟读</h3><div class="eg" style="margin-top:12px">' + esc(text) + '</div>' +
      '<div class="center mt16" style="font-size:44px" id="mic">🎙</div>' +
      '<div class="center" style="font-size:13px;color:var(--muted)" id="mic-state">正在听…请大声读出来</div>' +
      '<div class="sheet-actions"><button class="btn" data-close>取消</button></div>');
    on(sheetRoot, '[data-close]', 'click', function () { try { rec.stop(); } catch (e) {} closeSheet(); });
    rec.onresult = function (ev) {
      var said = ev.results[0][0].transcript;
      var score = similarity(text, said);
      var box = $('#mic-state');
      if (box) {
        box.innerHTML = '识别到：<b>' + esc(said) + '</b><br>相似度 ' + score + ' 分 ' + (score >= 75 ? '🎉 很棒！' : '再试一次会更棒');
      }
      if (score >= 75) { sfxOk(); store.addMinutes(1); } else sfxBad();
    };
    rec.onerror = function () {
      var box = $('#mic-state'); if (box) box.textContent = '没有听清，请再试一次';
    };
    try { rec.start(); } catch (e) { toast('麦克风启动失败'); }
  }

  function similarity(a, b) {
    a = String(a).toLowerCase().replace(/[^a-z ]/g, '').trim();
    b = String(b).toLowerCase().replace(/[^a-z ]/g, '').trim();
    if (!a) return 0;
    var aw = a.split(/\s+/), bw = b.split(/\s+/);
    var hit = aw.filter(function (w) { return bw.indexOf(w) >= 0; }).length;
    return Math.round(hit / aw.length * 100);
  }

  function wordSheet(w, from) {
    var inBook = store.inWordbook(w.w);
    openSheet('<h3>' + esc(w.w) + '</h3><div class="ipa">' + esc(w.ipa || '') + '</div>' +
      '<div class="zh">' + esc(w.zh || '') + '</div>' +
      (w.eg ? '<div class="eg"><b>' + esc(w.eg) + '</b><br><span style="color:var(--muted)">' + esc(w.egZh || '') + '</span></div>' : '') +
      '<div class="sheet-actions"><button class="btn primary" data-say>🔊 读一遍</button>' +
      '<button class="btn ' + (inBook ? '' : 'ghost') + '" data-collect>' + (inBook ? '✓ 已在单词本' : '＋ 加入单词本') + '</button></div>' +
      (from ? '<div style="font-size:11px;color:var(--muted);margin-top:12px;text-align:center">来自 ' + esc(from) + '</div>' : ''));
    on(sheetRoot, '[data-say]', 'click', function () { speak(w.w, { rate: 0.8 }); });
    on(sheetRoot, '[data-collect]', 'click', function () {
      var added = store.toggleWord(w, from || '');
      toast(added ? '已加入单词本' : '已移出单词本');
      closeSheet();
    });
  }

  /* ============================== 教材同步 ============================== */
  var bookFilter = { edition: 'pep' };

  function viewBooks() {
    var books = textbook.books || [];
    var cur = books[0];
    var html = '<div class="screen">' +
      '<div class="topbar" style="padding-top:calc(14px + env(safe-area-inset-top,0px))"><div class="topbar-title" style="text-align:left;font-size:20px">教材同步</div>' +
      '<button class="icon-btn" data-search>🔍</button></div>' +
      '<div class="pad"><p style="font-size:12.5px;color:var(--muted);line-height:1.6">跟着课本学，单词、句型、跟读一次练到位。当前版本：<b style="color:var(--brand)">' + esc(textbook.edition || '人教版（PEP）') + '</b></p></div>' +
      '<div class="chips mt10">' +
        '<button class="chip on">人教版（PEP）</button>' +
        '<button class="chip" data-soon>外研版</button>' +
        '<button class="chip" data-soon>译林版</button>' +
        '<button class="chip" data-soon>牛津版</button>' +
      '</div>';

    if (!books.length) {
      html += emptyBox('📚', '教材数据正在准备中');
      html += '</div>' + nav('books'); render(html); return;
    }

    html += '<div class="section"><div class="section-head"><div class="section-title">选择年级</div><span class="link-more">共 ' + books.length + ' 册</span></div>' +
      '<div class="grade-grid">' + books.map(function (b) {
        var total = (b.units || []).length;
        var learned = (b.units || []).filter(function (u) { return store.unit(u.id).done; }).length;
        return '<button class="grade-card" data-book="' + esc(b.id) + '">' +
          '<div class="g-top"><div class="g-num">' + b.grade + '</div><div class="g-t">' + esc(b.title) + '</div></div>' +
          '<div class="g-meta"><span>' + total + ' 单元</span><span>' + learned + '/' + total + ' 已学</span></div></button>';
      }).join('') + '</div></div>';

    if (cur) {
      html += '<div class="section"><div class="section-head"><div class="section-title">' + esc(cur.title) + '<small>Unit 1 起</small></div>' +
        '<span class="link-more" data-book="' + esc(cur.id) + '">全部单元 ›</span></div>';
      html += (cur.units || []).slice(0, 3).map(function (u) { return unitCard(cur, u); }).join('');
      html += '</div>';
    }
    html += '</div>' + nav('books');
    render(html);
    on(appEl, '[data-book]', 'click', function () { go('#/books/' + this.getAttribute('data-book')); });
    on(appEl, '[data-soon]', 'click', function () { toast('该版本正在接入中'); });
    on(appEl, '[data-search]', 'click', function () { go('#/kids/search'); });
  }

  function unitCard(book, u) {
    var prog = store.unit(u.id);
    var pct = (u.words || []).length ? Math.round(prog.words.length / u.words.length * 100) : 0;
    return '<button class="unit-card" data-unit="' + esc(u.id) + '" data-book-id="' + esc(book.id) + '">' +
      '<div class="no">' + (u.no || '') + '</div>' +
      '<div class="uc"><h4>' + esc(u.title) + '</h4><p>' + esc(u.topic || '') + ' · ' + (u.words || []).length + ' 词</p>' +
      '<div class="bar" style="margin-top:7px"><i style="width:' + pct + '%"></i></div></div>' +
      '<div class="prog">' + (prog.done ? '✓' : pct + '%') + '</div></button>';
  }

  function viewBook(bookId) {
    var b = bookById(bookId);
    if (!b) { go('#/books'); return; }
    var html = '<div class="screen">' + topbar(b.title, { back: '#/books' }) +
      '<div class="pad"><div class="bubble" style="border-radius:18px;background:#fff;box-shadow:var(--shadow);padding:16px;display:flex;align-items:center;gap:12px">' +
      '<div style="font-size:34px">📘</div><div><div style="font-size:14px;font-weight:800">' + esc(textbook.edition) + '</div>' +
      '<div style="font-size:11.5px;color:var(--muted);margin-top:3px">' + b.grade + ' 年级 · ' + (b.units || []).length + ' 个单元 · 建议每周 2 个单元</div></div></div></div>' +
      '<div class="section"><div class="section-head"><div class="section-title">单元列表</div></div>' +
      (b.units || []).map(function (u) { return unitCard(b, u); }).join('') +
      '<div class="pad mt16" style="padding-bottom:10px"><button class="btn" data-review style="width:100%">📚 期中 / 期末复习</button></div></div></div>' + nav('books');
    render(html);
    on(appEl, '[data-unit]', 'click', function () { go('#/books/' + b.id + '/' + this.getAttribute('data-unit')); });
    on(appEl, '[data-review]', 'click', function () { go('#/books/' + b.id + '/review'); });
  }

  function viewUnit(bookId, unitId) {
    var hit = unitById(bookId, unitId);
    if (!hit) { go('#/books'); return; }
    var b = hit.book, u = hit.unit;
    var prog = store.unit(u.id);
    store.pushHistory('unit', u.id, b.title + ' · ' + u.title, { emoji: '📘' });

    var html = '<div class="screen">' + topbar(u.title, { back: '#/books/' + b.id, right: '<button class="icon-btn" data-quiz>✏️</button>' }) +
      '<div class="pad"><div style="font-size:12px;color:var(--muted);font-weight:700">' + esc(b.title) + ' · Unit ' + (u.no || '') + '</div>' +
      '<h2 style="font-size:19px;font-weight:900;margin-top:4px">' + esc(u.topic || u.title) + '</h2>' +
      '<div class="pill-row">' + (u.phonics ? '<span class="pill">自然拼读：' + esc(u.phonics) + '</span>' : '') +
      '<span class="pill">' + (u.words || []).length + ' 个单词</span><span class="pill">' + (u.sentences || []).length + ' 组句型</span></div></div>';

    html += '<div class="tabs" id="tabs"><button class="on" data-tab="words">单词</button><button data-tab="sent">句型</button><button data-tab="text">课文</button><button data-tab="read">跟读</button></div>';
    html += '<div id="tab-body"></div>';

    html += '<div class="pad mt22" style="display:flex;gap:8px">' +
      '<button class="btn" data-dictation style="flex:1;font-size:13px">✍️ 听写</button>' +
      '<button class="btn" data-practice style="flex:1;font-size:13px">🧩 练习</button>' +
      '<button class="btn primary" data-quiz style="flex:1;font-size:13px">📝 小测</button></div>';
    html += '</div>' + nav('books');

    render(html);

    function drawWords() {
      return '<div class="list mt16">' + (u.words || []).map(function (w, i) {
        var got = prog.words.indexOf(w.w) >= 0;
        return '<div class="word-item">' +
          '<button class="spk" data-say="' + esc(w.w) + '">🔊</button>' +
          '<div class="w-main"><div><span class="w-en">' + esc(w.w) + '</span><span class="w-ipa">' + esc(w.ipa || '') + '</span></div>' +
          '<div class="w-zh">' + esc(w.zh) + (w.pos ? ' · ' + esc(w.pos) : '') + '</div></div>' +
          '<button class="star ' + (store.inWordbook(w.w) ? 'on' : '') + '" data-star="' + esc(w.w) + '">' + (store.inWordbook(w.w) ? '★' : '☆') + '</button>' +
          '<button class="btn" style="width:52px;height:34px;font-size:11px;' + (got ? 'background:#E9F9EE;color:#1E8E3E' : '') + '" data-learned="' + esc(w.w) + '">' + (got ? '已学' : '学会') + '</button>' +
          '</div>';
      }).join('') + '</div>';
    }

    function drawSent() {
      return '<div class="list mt16">' + (u.sentences || []).map(function (s) {
        return '<div class="sent"><div class="en">' + esc(s.en) + ' <button class="spk" style="display:inline-grid;vertical-align:middle;width:26px;height:26px;font-size:12px" data-say="' + esc(s.en) + '">🔊</button></div>' +
          '<div class="zh">' + esc(s.zh) + '</div></div>';
      }).join('') + '</div>' + (u.tip ? '<div class="tip">💡 ' + esc(u.tip) + '</div>' : '');
    }

    function drawText() {
      var d = u.dialogue || [], ph = u.phrases || [], g = u.grammar;
      var out = '<div class="pad mt16">';
      if (d.length) {
        out += '<div class="section-title" style="font-size:15px;margin-bottom:8px">课文对话</div><div class="list">' +
          d.map(function (x) {
            return '<div class="sent"><div class="en"><b style="color:var(--brand);font-size:12px;margin-right:6px">' + esc(x.spk || '') + '</b>' + esc(x.en) +
              ' <button class="spk" style="display:inline-grid;vertical-align:middle;width:26px;height:26px;font-size:12px" data-say="' + esc(x.en) + '">🔊</button></div>' +
              '<div class="zh">' + esc(x.zh) + '</div></div>';
          }).join('') + '</div>';
      }
      if (ph.length) {
        out += '<div class="section-title" style="font-size:15px;margin:18px 0 8px">常用短语</div><div class="list">' +
          ph.map(function (p) {
            return '<div class="word-item"><button class="spk" data-say="' + esc(p.en) + '">🔊</button>' +
              '<div class="w-main"><div><span class="w-en" style="font-size:14px">' + esc(p.en) + '</span></div>' +
              '<div class="w-zh">' + esc(p.zh) + '</div></div></div>';
          }).join('') + '</div>';
      }
      if (g) {
        out += '<div class="tip" style="margin:18px 0 0"><b style="display:block;margin-bottom:6px">语法小课堂 · ' + esc(g.title) + '</b>' +
          esc(g.desc) +
          (g.examples || []).map(function (ex) {
            return '<div style="margin-top:8px"><b style="color:var(--ink)">' + esc(ex.en) + '</b><span style="color:var(--muted)"> ' + esc(ex.zh) + '</span></div>';
          }).join('') + '</div>';
      }
      if (!d.length && !ph.length && !g) out += LGEmpty();
      out += '</div>';
      return out;
    }
    function LGEmpty() { return '<div class="empty"><div class="e">📝</div><p>本单元的课文拓展内容正在补充中</p></div>'; }

    function drawRead() {
      return '<div class="pad mt16"><p style="font-size:12.5px;color:var(--muted);line-height:1.6">点一句听标准发音，再点「跟读」让孩子大声读出来。跟读会调用浏览器语音识别，请在 Chrome / Edge 中打开。</p>' +
        '<div class="list mt10">' + (u.sentences || []).map(function (s) {
          return '<div class="sent"><div class="en">' + esc(s.en) + '</div><div class="zh">' + esc(s.zh) + '</div>' +
            '<div style="display:flex;gap:8px;margin-top:10px"><button class="btn" style="height:38px;font-size:12px" data-say="' + esc(s.en) + '">🔊 听</button>' +
            '<button class="btn primary" style="height:38px;font-size:12px" data-follow="' + esc(s.en) + '">🎙 跟读</button></div></div>';
        }).join('') + '</div></div>';
    }

    function drawTab(tab) {
      var body = $('#tab-body');
      body.innerHTML = tab === 'words' ? drawWords() : tab === 'sent' ? drawSent() : tab === 'text' ? drawText() : drawRead();
      $$('#tabs button').forEach(function (x) { x.className = x.getAttribute('data-tab') === tab ? 'on' : ''; });
      on(body, '[data-say]', 'click', function () { speak(this.getAttribute('data-say')); });
      on(body, '[data-star]', 'click', function () {
        var name = this.getAttribute('data-star');
        var w = (u.words || []).filter(function (x) { return x.w === name; })[0];
        if (w) { store.toggleWord(w, b.title + ' · ' + u.title); drawTab('words'); toast(store.inWordbook(name) ? '已加入单词本' : '已移出单词本'); }
      });
      on(body, '[data-learned]', 'click', function () {
        var name = this.getAttribute('data-learned');
        var i = prog.words.indexOf(name);
        if (i >= 0) prog.words.splice(i, 1); else { prog.words.push(name); sfxOk(); }
        if (prog.words.length >= (u.words || []).length) { prog.done = true; store.addMinutes(2); store.markDay(); toast('本单元单词全部学会！'); }
        store.save(); drawTab('words');
      });
      on(body, '[data-follow]', 'click', function () { followRead(this.getAttribute('data-follow')); });
    }

    drawTab('words');
    on(appEl, '#tabs button', 'click', function () { drawTab(this.getAttribute('data-tab')); });
    on(appEl, '[data-quiz]', 'click', function () { go('#/books/' + b.id + '/' + u.id + '/quiz'); });
    on(appEl, '[data-dictation]', 'click', function () { go('#/books/' + b.id + '/' + u.id + '/dictation'); });
    on(appEl, '[data-practice]', 'click', function () { go('#/books/' + b.id + '/' + u.id + '/practice'); });
  }

  /* ------------------------------ 小测 ------------------------------ */
  function viewQuiz(bookId, unitId) {
    var hit = unitById(bookId, unitId);
    if (!hit) { go('#/books'); return; }
    var u = hit.unit, b = hit.book;
    var words = (u.words || []).slice();
    if (words.length < 4) { toast('单词太少，无法测验'); go('#/books/' + b.id + '/' + u.id); return; }

    var qs = [];
    var pool = words.slice();
    shuffle(pool);
    pool.slice(0, Math.min(6, pool.length)).forEach(function (w, i) {
      var type = i % 3;
      var others = words.filter(function (x) { return x.w !== w.w; });
      shuffle(others);
      var opts = [w].concat(others.slice(0, 3));
      shuffle(opts);
      qs.push({ type: type, word: w, options: opts });
    });

    var cur = 0, score = 0, locked = false;

    function draw() {
      var q = qs[cur];
      var prompt, sub, optsHtml;
      if (q.type === 0) {
        prompt = '🔊 听一听，选中文';
        sub = '点击喇叭再听一次';
        optsHtml = q.options.map(function (o) { return '<button class="opt" data-ans="' + esc(o.w) + '"><span class="k">' + 'ABCD'[q.options.indexOf(o)] + '</span>' + esc(o.zh) + '</button>'; }).join('');
      } else if (q.type === 1) {
        prompt = q.word.w;
        sub = (q.word.ipa || '') + ' — 选出正确的中文意思';
        optsHtml = q.options.map(function (o) { return '<button class="opt" data-ans="' + esc(o.w) + '"><span class="k">' + 'ABCD'[q.options.indexOf(o)] + '</span>' + esc(o.zh) + '</button>'; }).join('');
      } else {
        prompt = q.word.zh;
        sub = '选出对应的英文单词';
        optsHtml = q.options.map(function (o) { return '<button class="opt" data-ans="' + esc(o.w) + '"><span class="k">' + 'ABCD'[q.options.indexOf(o)] + '</span>' + esc(o.w) + '</button>'; }).join('');
      }
      var html = '<div class="screen no-nav">' + topbar('单元小测', { back: '#/books/' + b.id + '/' + u.id }) +
        '<div class="quiz-top"><div class="bar" style="flex:1"><i style="width:' + Math.round(cur / qs.length * 100) + '%"></i></div>' +
        '<div style="font-size:12px;font-weight:800;color:var(--muted)">' + (cur + 1) + '/' + qs.length + '</div></div>' +
        '<div class="quiz-q"><div class="q-label">' + (q.type === 0 ? 'LISTEN & CHOOSE' : q.type === 1 ? 'READ & CHOOSE' : 'MEANING & WORD') + '</div>' +
        '<div class="q-main">' + esc(prompt) + (q.type === 0 ? ' <button class="spk" style="display:inline-grid;width:38px;height:38px;vertical-align:middle" data-say="' + esc(q.word.w) + '">🔊</button>' : '') + '</div>' +
        '<div class="q-sub">' + esc(sub) + '</div></div>' +
        '<div class="options">' + optsHtml + '</div>' +
        '<div class="pad mt22"><button class="btn primary" style="width:100%;visibility:hidden" id="next">下一题</button></div>' +
        '</div>';
      render(html);
      if (q.type === 0) speak(q.word.w);
      on(appEl, '[data-say]', 'click', function (e) { e.stopPropagation(); speak(q.word.w); });
      on(appEl, '.opt', 'click', function () {
        if (locked) return;
        locked = true;
        var picked = this.getAttribute('data-ans');
        var ok = picked === q.word.w;
        $$('.opt').forEach(function (o) {
          if (o.getAttribute('data-ans') === q.word.w) o.classList.add('ok');
          else if (o === this) o.classList.add('bad');
        }.bind(this));
        if (ok) { score++; sfxOk(); } else {
          sfxBad();
          store.addMistake({ type: 'quiz', prompt: q.word.zh, answer: q.word.w, your: picked, source: b.title + ' · ' + u.title });
        }
        var nx = $('#next'); nx.style.visibility = 'visible'; nx.textContent = cur === qs.length - 1 ? '查看结果' : '下一题';
      });
      on(appEl, '#next', 'click', function () {
        locked = false;
        if (cur >= qs.length - 1) { finish(); return; }
        cur++; draw();
      });
    }

    function finish() {
      var pct = Math.round(score / qs.length * 100);
      var prog = store.unit(u.id);
      prog.quiz = Math.max(prog.quiz || 0, pct);
      if (pct >= 60) { prog.done = true; store.addMinutes(2); store.markDay(); }
      store.save();
      var msg = pct >= 90 ? '太棒了，几乎全对！' : pct >= 60 ? '不错，再复习一下就稳了' : '别灰心，回去再听一遍单词';
      var html = '<div class="screen no-nav">' + topbar('测验结果', { back: '#/books/' + b.id + '/' + u.id }) +
        '<div class="center" style="padding:40px 24px 0"><div style="font-size:64px">' + (pct >= 90 ? '🏆' : pct >= 60 ? '🎉' : '💪') + '</div>' +
        '<div style="font-size:44px;font-weight:900;color:var(--brand);margin-top:10px">' + pct + '<span style="font-size:18px">分</span></div>' +
        '<p style="font-size:14px;color:var(--ink-2);margin-top:8px">' + msg + '</p>' +
        '<p style="font-size:12px;color:var(--muted);margin-top:6px">答对 ' + score + ' / ' + qs.length + ' 题</p>' +
        '<div class="mt22" style="display:grid;gap:10px"><button class="btn primary" data-again>再测一次</button>' +
        '<button class="btn" data-back-unit>回到单元</button></div></div></div>';
      render(html);
      on(appEl, '[data-again]', 'click', function () { viewQuiz(b.id, u.id); });
      on(appEl, '[data-back-unit]', 'click', function () { go('#/books/' + b.id + '/' + u.id); });
    }

    draw();
  }

  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  /* ============================== 我的 ============================== */
  function viewMe() {
    var st = store.get();
    var learned = Object.keys(st.unitProgress).filter(function (k) { return st.unitProgress[k].done; }).length;
    var html = '<div class="screen">' +
      '<div class="me-head"><div class="me-card"><div class="u">' +
      '<div class="av">' + esc(st.profile.avatar) + '</div>' +
      '<div style="flex:1"><h3>' + esc(st.profile.nick) + '</h3><p>已加入 ' + daysSince(st.profile.joined) + ' 天 · ' + esc(levelName(st.profile.levelId) || '小阶1') + '</p>' +
      (st.profile.vip ? '<span class="vip-tag">👑 会员</span>' : '<span class="vip-tag" data-vip style="background:rgba(255,255,255,.25);color:#fff">开通会员 →</span>') + '</div>' +
      '<button class="icon-btn" style="background:rgba(255,255,255,.18);color:#fff;box-shadow:none" data-profile>✎</button>' +
      '</div><div class="stats">' +
      '<div><b>' + store.streakDays() + '</b><span>连续打卡</span></div>' +
      '<div><b>' + st.minutes + '</b><span>学习分钟</span></div>' +
      '<div><b>' + store.wordCount() + '</b><span>单词本</span></div>' +
      '<div><b>' + learned + '</b><span>完成单元</span></div>' +
      '</div></div></div>';

    html += '<div class="shortcuts">' +
      shortcut('⭐', '收藏', '#/me/favorites', '#FFF3D6') +
      shortcut('📖', '单词本', '#/me/wordbook', '#E8F4FF') +
      shortcut('🕘', '学习记录', '#/me/history', '#F0F0FF') +
      shortcut('📅', '打卡日历', '#/me/calendar', '#E9FBEF') +
      '</div>';

    html += '<div class="list">' +
      row('📅', '学习计划', '4 周任务表，按天推进', '#/me/plan') +
      row('👨‍👩‍👧', '家长端', '学习时长、进度与周报', '#/parent') +
      row('📕', '错题本', (st.mistakes || []).length ? (st.mistakes.length + ' 道待复习 · 答错自动收录') : '答错的题会自动收进来', '#/me/mistakes') +
      row('📊', '学习报告', '本周学习时长、正确率与建议', '#/me/report') +
      row('⬇️', '离线缓存', '缓存视频，断网也能看', '#/me/downloads') +
      row('👑', '会员中心', st.profile.vip ? '会员有效期至 2027-11-29' : '解锁全部教材与少儿内容', '#/me/vip') +
      row('🎁', '邀请好友', '一起学，各得 7 天会员', '#/me/invite') +
      row('⚙️', '设置', '发音口音、字幕、学习目标', '#/me/settings') +
      row('💬', '意见反馈', '问题和建议都可以告诉我们', '#/me/feedback') +
      row('ℹ️', '关于灵豆英语', '版本 1.0.0', '#/me/about') +
      '</div>';

    html += '<div class="center" style="padding:22px;font-size:11px;color:#C9C0D4">灵豆英语 · 让每个孩子爱上开口</div>';
    html += '</div>' + nav('me');
    render(html);
    on(appEl, '[data-vip]', 'click', function () { go('#/me/vip'); });
    on(appEl, '[data-profile]', 'click', function () { go('#/me/profile'); });
  }

  function daysSince(iso) {
    var d = new Date(iso + 'T00:00:00');
    return Math.max(1, Math.round((Date.now() - d.getTime()) / 86400000) + 1);
  }
  function shortcut(icon, label, href, bg) {
    return '<button class="shortcut" data-go="' + href + '"><div class="si" style="background:' + bg + '">' + icon + '</div><span>' + label + '</span></button>';
  }
  function row(icon, title, sub, href) {
    return '<button class="row" data-go="' + href + '"><div class="ri">' + icon + '</div><div class="rt"><h4>' + title + '</h4><p>' + sub + '</p></div><div class="chev">›</div></button>';
  }

  function viewWordbook() {
    var st = store.get();
    var html = '<div class="screen">' + topbar('我的单词本', { back: '#/me', right: '<span style="font-size:12px;color:var(--muted);padding-right:6px">' + st.wordbook.length + ' 词</span>' });
    if (!st.wordbook.length) {
      html += emptyBox('📖', '还没有收藏单词。在视频或教材里点单词卡片上的「加入单词本」即可。');
    } else {
      html += '<div class="pad"><p style="font-size:12px;color:var(--muted)">按艾宾浩斯节奏复习：先听发音，再回忆中文，最后看例句。</p></div>';
      html += '<div class="list mt16">' + st.wordbook.map(function (w) {
        return '<div class="word-item"><button class="spk" data-say="' + esc(w.w) + '">🔊</button>' +
          '<div class="w-main"><div><span class="w-en">' + esc(w.w) + '</span><span class="w-ipa">' + esc(w.ipa) + '</span></div>' +
          '<div class="w-zh">' + esc(w.zh) + '</div></div>' +
          '<button class="star on" data-del="' + esc(w.w) + '">★</button></div>';
      }).join('') + '</div>';
    }
    html += '</div>';
    render(html);
    on(appEl, '[data-say]', 'click', function () { speak(this.getAttribute('data-say')); });
    on(appEl, '[data-del]', 'click', function () {
      var n = this.getAttribute('data-del');
      store.get().wordbook = store.get().wordbook.filter(function (x) { return x.w !== n; });
      store.save(); viewWordbook(); toast('已移除');
    });
  }

  function viewFavorites() {
    var st = store.get();
    var html = '<div class="screen">' + topbar('我的收藏', { back: '#/me' });
    if (!st.favorites.length) html += emptyBox('⭐', '还没有收藏。在系列详情页点右上角的心形即可收藏。');
    else {
      html += '<div class="list mt16">' + st.favorites.map(function (f) {
        return '<button class="row" data-fav="' + esc(f.type) + ':' + esc(f.id) + '"><div class="ri">' + (f.emoji || '⭐') + '</div>' +
          '<div class="rt"><h4>' + esc(f.title) + '</h4><p>' + (f.type === 'series' ? '少儿系列' : '收藏') + '</p></div><div class="chev">›</div></button>';
      }).join('') + '</div>';
    }
    html += '</div>';
    render(html);
    on(appEl, '[data-fav]', 'click', function () {
      var v = this.getAttribute('data-fav').split(':');
      if (v[0] === 'series') go('#/kids/series/' + v[1]);
    });
  }

  function viewHistory() {
    var st = store.get();
    var html = '<div class="screen">' + topbar('学习记录', { back: '#/me' });
    if (!st.history.length) html += emptyBox('🕘', '还没有学习记录，去少儿频道看一集吧。');
    else {
      html += '<div class="list mt16">' + st.history.map(function (h) {
        return '<button class="row" data-hist="' + esc(h.type) + ':' + esc(h.id) + '"><div class="ri">' + (h.emoji || '📺') + '</div>' +
          '<div class="rt"><h4>' + esc(h.title) + '</h4><p>' + timeAgo(h.at) + ' · ' + (h.type === 'ep' ? '视频' : h.type === 'unit' ? '教材单元' : '系列') + '</p></div><div class="chev">›</div></button>';
      }).join('') + '</div>';
    }
    html += '</div>';
    render(html);
    on(appEl, '[data-hist]', 'click', function () {
      var v = this.getAttribute('data-hist').split(':');
      if (v[0] === 'ep') go('#/play/' + v[1]);
      else if (v[0] === 'unit') {
        var u = unitByIdByUnit(v[1]); if (u) go('#/books/' + u.book.id + '/' + u.unit.id);
      } else if (v[0] === 'series') go('#/kids/series/' + v[1]);
    });
  }

  function unitByIdByUnit(unitId) {
    var books = textbook.books || [];
    for (var i = 0; i < books.length; i++) {
      var units = books[i].units || [];
      for (var j = 0; j < units.length; j++) if (units[j].id === unitId) return { book: books[i], unit: units[j] };
    }
    return null;
  }

  function timeAgo(ts) {
    var d = Math.floor((Date.now() - ts) / 1000);
    if (d < 60) return '刚刚';
    if (d < 3600) return Math.floor(d / 60) + ' 分钟前';
    if (d < 86400) return Math.floor(d / 3600) + ' 小时前';
    return Math.floor(d / 86400) + ' 天前';
  }

  function viewCalendar() {
    var st = store.get();
    var now = new Date();
    var y = now.getFullYear(), m = now.getMonth();
    var first = new Date(y, m, 1);
    var startWd = (first.getDay() + 6) % 7; // Monday first
    var days = new Date(y, m + 1, 0).getDate();
    var cells = '';
    for (var i = 0; i < startWd; i++) cells += '<div class="cal-day empty"></div>';
    for (var d = 1; d <= days; d++) {
      var iso = y + '-' + pad(m + 1) + '-' + pad(d);
      var on = !!st.streak.days[iso];
      var today = iso === todayISO();
      cells += '<div class="cal-day ' + (on ? 'on ' : '') + (today ? 'today' : '') + '">' + d + '</div>';
    }
    var html = '<div class="screen">' + topbar('打卡日历', { back: '#/me' }) +
      '<div class="pad center"><div style="font-size:13px;color:var(--muted)">已连续打卡</div>' +
      '<div style="font-size:40px;font-weight:900;color:var(--brand)">' + store.streakDays() + '<span style="font-size:16px">天</span></div></div>' +
      '<div class="cal"><div class="cal-head"><div style="font-weight:900">' + y + ' 年 ' + (m + 1) + ' 月</div>' +
      '<div style="font-size:12px;color:var(--muted)">橙色 = 当天有学习</div></div>' +
      '<div class="cal-grid">' + ['一', '二', '三', '四', '五', '六', '日'].map(function (w) { return '<div class="wd">' + w + '</div>'; }).join('') + cells + '</div></div>' +
      '<div class="mascot-bubble"><div class="mascot">🫘</div><div class="bubble">连续打卡 <b>' + store.streakDays() + '</b> 天啦！每天哪怕只听 5 分钟，也算坚持哦。</div></div>' +
      '</div>';
    render(html);
  }

  function viewVip() {
    var st = store.get();
    var html = '<div class="screen">' + topbar('会员中心', { back: '#/me' }) +
      '<div class="pad"><div class="me-card" style="background:linear-gradient(135deg,#2B2440,#4B3B7A)">' +
      '<div style="font-size:12px;opacity:.8;font-weight:700">灵豆 VIP</div>' +
      '<div style="font-size:22px;font-weight:900;margin-top:6px">' + (st.profile.vip ? '会员已开通' : '解锁全部内容') + '</div>' +
      '<p style="font-size:12px;opacity:.8;margin-top:8px;line-height:1.6">少儿频道 9 个阶段全部剧集、人教版 1–6 年级全部单元、AI 跟读评分与单词本无限容量。</p></div></div>' +
      '<div class="list mt16">' +
      plan('连续包月', '¥18', '首月 ¥9.9', true) +
      plan('12 个月', '¥128', '相当于 ¥10.6/月', false) +
      plan('永久会员', '¥298', '一次买断，永久有效', false) +
      '</div>' +
      '<div class="pad mt16"><button class="btn primary" style="width:100%" data-buy>立即开通（演示）</button>' +
      '<p class="center" style="font-size:11px;color:var(--muted);margin-top:10px">演示版不接入支付，开通仅为界面演示</p></div></div>';
    render(html);
    on(appEl, '[data-buy]', 'click', function () {
      st.profile.vip = true; store.save(); sfxOk(); toast('已开通会员（演示）'); viewVip();
    });
  }
  function plan(name, price, sub, hot) {
    return '<div class="row"><div class="ri">' + (hot ? '🔥' : '💎') + '</div><div class="rt"><h4>' + name + ' <span style="font-size:13px;color:var(--brand)">' + price + '</span></h4><p>' + sub + '</p></div>' +
      (hot ? '<span class="pill">最超值</span>' : '') + '</div>';
  }

  function viewSettings() {
    var st = store.get();
    var s = st.settings;
    var html = '<div class="screen">' + topbar('设置', { back: '#/me' }) +
      '<div class="list mt16">' +
      '<div class="kv"><div class="k">发音口音</div><div class="v"><div class="seg" id="accent"><button data-accent="en-US" class="' + (s.accent === 'en-US' ? 'on' : '') + '">美音</button><button data-accent="en-GB" class="' + (s.accent === 'en-GB' ? 'on' : '') + '">英音</button></div></div></div>' +
      '<div class="kv"><div class="k">朗读速度</div><div class="v"><div class="seg" id="rate"><button data-rate="0.7" class="' + (s.rate === 0.7 ? 'on' : '') + '">慢</button><button data-rate="0.9" class="' + (s.rate === 0.9 ? 'on' : '') + '">正常</button><button data-rate="1.1" class="' + (s.rate === 1.1 ? 'on' : '') + '">快</button></div></div></div>' +
      '<div class="kv"><div class="k">显示中文字幕</div><button class="switch ' + (s.zhSub ? 'on' : '') + '" data-toggle="zhSub"><i></i></button></div>' +
      '<div class="kv"><div class="k">自动播放下一句</div><button class="switch ' + (s.autoplay ? 'on' : '') + '" data-toggle="autoplay"><i></i></button></div>' +
      '<div class="kv"><div class="k">每日目标</div><div class="v"><div class="seg" id="goal"><button data-goal="10" class="' + (s.dailyGoal === 10 ? 'on' : '') + '">10 分钟</button><button data-goal="15" class="' + (s.dailyGoal === 15 ? 'on' : '') + '">15 分钟</button><button data-goal="20" class="' + (s.dailyGoal === 20 ? 'on' : '') + '">20 分钟</button></div></div></div>' +
      '</div>' +
      '<div class="list mt16">' +
      row('🧹', '清除缓存', '只清除临时文件，不影响学习记录', '#/me/settings') +
      row('♻️', '重置学习数据', '清空进度、单词本和打卡（谨慎）', '#/me/settings') +
      '</div>' +
      '<div class="pad mt16"><p style="font-size:11px;color:var(--muted);line-height:1.6">提示：语音朗读使用系统 TTS，不同设备音色略有差异。跟读评分需要浏览器支持语音识别。</p></div>' +
      '</div>';
    render(html);
    on(appEl, '[data-accent]', 'click', function () { s.accent = this.getAttribute('data-accent'); store.save(); viewSettings(); toast('已切换发音口音'); });
    on(appEl, '[data-rate]', 'click', function () { s.rate = parseFloat(this.getAttribute('data-rate')); store.save(); viewSettings(); });
    on(appEl, '[data-goal]', 'click', function () { s.dailyGoal = parseInt(this.getAttribute('data-goal'), 10); store.save(); viewSettings(); });
    on(appEl, '[data-toggle]', 'click', function () {
      var k = this.getAttribute('data-toggle'); s[k] = !s[k]; store.save(); this.className = 'switch ' + (s[k] ? 'on' : '');
    });
    on(appEl, '.row', 'click', function () {
      var t = this.querySelector('h4').textContent;
      if (t.indexOf('清除缓存') >= 0) { toast('缓存已清除'); }
      if (t.indexOf('重置') >= 0) {
        openSheet('<h3>重置学习数据？</h3><p style="font-size:13px;color:var(--muted);margin-top:10px;line-height:1.6">将清空所有学习进度、单词本、收藏和打卡记录，且无法恢复。</p>' +
          '<div class="sheet-actions"><button class="btn" data-close>取消</button><button class="btn primary" data-reset>确认重置</button></div>');
        on(sheetRoot, '[data-close]', 'click', closeSheet);
        on(sheetRoot, '[data-reset]', 'click', function () { store.reset(); closeSheet(); toast('已重置'); go('#/me'); });
      }
    });
  }

  function viewInvite() {
    var html = '<div class="screen">' + topbar('邀请好友', { back: '#/me' }) +
      '<div class="pad center"><div style="font-size:60px">🎁</div>' +
      '<h2 style="font-size:20px;font-weight:900;margin-top:8px">邀请 1 位好友，各得 7 天会员</h2>' +
      '<p style="font-size:13px;color:var(--muted);margin-top:8px;line-height:1.6">好友通过你的邀请码注册并完成一次学习，奖励自动到账。</p></div>' +
      '<div class="list mt22"><div class="row"><div class="ri">🔑</div><div class="rt"><h4>我的邀请码</h4><p>LINGO-' + String(Math.floor(Math.random() * 9000) + 1000) + '</p></div>' +
      '<button class="btn" style="width:78px;height:36px;font-size:12px" data-copy>复制</button></div></div>' +
      '<div class="pad mt16"><button class="btn primary" style="width:100%" data-share>分享给好友</button></div></div>';
    render(html);
    on(appEl, '[data-copy]', 'click', function () { toast('邀请码已复制'); });
    on(appEl, '[data-share]', 'click', function () { toast('已调起系统分享（演示）'); });
  }

  function viewFeedback() {
    var html = '<div class="screen">' + topbar('意见反馈', { back: '#/me' }) +
      '<div class="pad mt16"><textarea id="fb" placeholder="说说你遇到的问题或想要的功能…" style="width:100%;height:150px;border-radius:16px;border:1px solid var(--line);padding:14px;font-family:inherit;font-size:14px;resize:none;outline:none"></textarea>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">' +
      ['内容建议', '发音问题', '闪退', '会员问题'].map(function (t) { return '<button class="chip" data-tag>' + t + '</button>'; }).join('') + '</div>' +
      '<button class="btn primary mt16" style="width:100%" data-send>提交反馈</button>' +
      '<p class="center" style="font-size:11px;color:var(--muted);margin-top:12px">我们会在 1 个工作日内回复到你的账号</p></div></div>';
    render(html);
    on(appEl, '[data-send]', 'click', function () {
      var v = $('#fb').value.trim();
      if (!v) { toast('先写点什么吧'); return; }
      $('#fb').value = ''; sfxOk(); toast('反馈已提交，谢谢你！');
    });
  }

  function viewAbout() {
    var html = '<div class="screen">' + topbar('关于', { back: '#/me' }) +
      '<div class="center" style="padding:34px 24px 0"><div style="font-size:72px">🫘</div>' +
      '<h2 style="font-size:22px;font-weight:900;margin-top:10px">灵豆英语</h2>' +
      '<p style="font-size:12px;color:var(--muted);margin-top:6px">版本 1.0.0 · PWA 演示版</p>' +
      '<p style="font-size:13px;color:var(--ink-2);line-height:1.8;margin-top:18px;text-align:left">灵豆英语是一款面向 3–12 岁孩子的英语启蒙应用，参考主流少儿英语产品的学习路径重新设计：<br><br>· <b>少儿频道</b>：小阶 1 到初阶 3，儿歌、动画、绘本、自然拼读、分级阅读、亲子口语<br>· <b>教材同步</b>：人教版（PEP）3–6 年级单词、句型、跟读与单元小测<br>· <b>我的</b>：单词本、收藏、学习记录、打卡日历、会员与设置</p>' +
      '<p style="font-size:11px;color:var(--muted);margin-top:20px;line-height:1.7">本应用为独立开发的学习产品，界面与内容均为原创，未使用任何第三方 IP 素材。教材词汇依据人教版 PEP 公开教学大纲整理。</p></div></div>';
    render(html);
  }

  function viewProfile() {
    var st = store.get();
    var avatars = ['🫘', '🐻', '🐰', '🦊', '🐼', '🐨', '🦁', '🐯', '🐸', '🐧', '🦄', '🐳'];
    var html = '<div class="screen">' + topbar('个人资料', { back: '#/me' }) +
      '<div class="pad center mt16"><div class="avatar" style="width:78px;height:78px;font-size:40px;margin:0 auto">' + esc(st.profile.avatar) + '</div>' +
      '<div class="mt16" style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center" id="avs">' + avatars.map(function (a) {
        return '<button class="chip ' + (a === st.profile.avatar ? 'on' : '') + '" data-av="' + a + '" style="font-size:20px">' + a + '</button>';
      }).join('') + '</div>' +
      '<div class="search-box mt22" style="text-align:left"><span>昵称</span><input id="nick" value="' + esc(st.profile.nick) + '" maxlength="12"></div>' +
      '<button class="btn primary mt16" style="width:100%" data-save>保存</button></div></div>';
    render(html);
    on(appEl, '[data-av]', 'click', function () { st.profile.avatar = this.getAttribute('data-av'); store.save(); viewProfile(); });
    on(appEl, '[data-save]', 'click', function () {
      var n = $('#nick').value.trim() || '小豆芽';
      st.profile.nick = n; store.save(); toast('已保存'); go('#/me');
    });
  }

  /* ============================== 路由 ============================== */
  function go(hash) {
    if (location.hash === hash) { route(); return; }
    location.hash = hash;
  }
  function render(html) {
    appEl.innerHTML = html;
    window.scrollTo(0, 0);
  }
  function handleBack(fallback) {
    var f = fallback || '';
    if (f && f !== '#/') go(f); else history.back();
  }

  function route() {
    if (window.__playerStop) { try { window.__playerStop(); } catch (e) {} window.__playerStop = null; }
    var h = location.hash.replace(/^#/, '') || '/kids';
    var p = h.split('/').filter(Boolean);
    var st = store.get();
    st.profile.levelId = st.profile.levelId || 'l1';

    if (p[0] === 'kids') {
      if (p[1] === 'series' && p[2]) return viewSeries(p[2]);
      if (p[1] === 'level' && p[2]) return viewLevel(p[2]);
      if (p[1] === 'search') return viewSearch();
      return viewKids();
    }
    if (p[0] === 'play' && p[1]) return window.LGPlayer ? window.LGPlayer.view(p[1]) : viewPlayer(p[1]);
    if (p[0] === 'books') {
      if (p[1] && p[2] === 'review') return window.LGPractice ? window.LGPractice.review(p[1]) : go('#/books/' + p[1]);
      if (p[1] && p[2] && p[3] === 'practice') return window.LGPractice ? window.LGPractice.view(p[1], p[2]) : viewUnit(p[1], p[2]);
      if (p[1] && p[2] && p[3] === 'quiz') return viewQuiz(p[1], p[2]);
      if (p[1] && p[2] && p[3] === 'dictation') return window.LGDictation ? window.LGDictation.view(p[1], p[2]) : viewUnit(p[1], p[2]);
      if (p[1] && p[2]) return viewUnit(p[1], p[2]);
      if (p[1]) return viewBook(p[1]);
      return viewBooks();
    }
    if (p[0] === 'parent') return window.LGParent ? window.LGParent.view() : viewMe();
    if (p[0] === 'me') {
      if (p[1] === 'plan') return window.LGPlan ? window.LGPlan.view() : viewMe();
      if (p[1] === 'mistakes') return window.LGMistakes ? window.LGMistakes.view() : viewMe();
      if (p[1] === 'report') return window.LGReport ? window.LGReport.view() : viewMe();
      if (p[1] === 'downloads') return window.LGDownloads ? window.LGDownloads.view() : viewMe();
      if (p[1] === 'wordbook') return viewWordbook();
      if (p[1] === 'favorites') return viewFavorites();
      if (p[1] === 'history') return viewHistory();
      if (p[1] === 'calendar') return viewCalendar();
      if (p[1] === 'vip') return viewVip();
      if (p[1] === 'settings') return viewSettings();
      if (p[1] === 'invite') return viewInvite();
      if (p[1] === 'feedback') return viewFeedback();
      if (p[1] === 'about') return viewAbout();
      if (p[1] === 'profile') return viewProfile();
      return viewMe();
    }
    go('#/kids');
  }

  /* 全局点击代理：导航 / 返回 / 通用跳转 */
  document.addEventListener('click', function (e) {
    var navBtn = e.target.closest && e.target.closest('[data-nav]');
    if (navBtn) { haptic(); go(navBtn.getAttribute('data-nav')); return; }
    var backBtn = e.target.closest && e.target.closest('[data-back]');
    if (backBtn) {
      var t = backBtn.getAttribute('data-back');
      if (t) go(t); else history.back();
      return;
    }
    var goBtn = e.target.closest && e.target.closest('[data-go]');
    if (goBtn) { go(goBtn.getAttribute('data-go')); return; }
  });

  window.addEventListener('hashchange', route);

  /* 首次进入：打卡 */
  store.markDay();
  if (!location.hash) location.hash = '#/kids';
  route();

  /* Service Worker（离线可用） */
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }

  window.__lingokid = { store: store, go: go, route: route };
  window.__lg = {
    store: store, go: go, speak: speak, esc: esc, $: $, $$: $$, on: on,
    toast: toast, openSheet: openSheet, closeSheet: closeSheet, haptic: haptic,
    sfxOk: sfxOk, sfxBad: sfxBad, topbar: topbar, render: render,
    epById: epById, seriesById: seriesById, unitById: unitById, levelName: levelName,
    clamp: clamp, fmtTime: fmtTime, wordSheet: wordSheet, followRead: followRead
  };
  // 播放器 / 听写脚本在本文件之后加载；直接打开深链接时重跑一次路由
  if (location.hash.indexOf('#/play/') === 0 || location.hash.indexOf('/dictation') >= 0) {
    setTimeout(route, 0);
  }
})();
