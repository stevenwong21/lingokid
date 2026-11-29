/* 灵豆英语 · 错题本 / 学习报告 / 离线缓存 */
(function () {
  'use strict';
  var LG = window.__lg;
  if (!LG) return;
  var esc = LG.esc, store = LG.store, go = LG.go, speak = LG.speak;
  var $ = LG.$, $$ = LG.$$, toast = LG.toast, sfxOk = LG.sfxOk;

  var TYPE_NAMES = { dictation: '听写', practice: '练习', quiz: '小测', review: '复习' };

  /* ============================ 错题本 ============================ */
  function mistakes() {
    var st = store.get();
    var list = st.mistakes || [];
    var html = '<div class="screen">' + LG.topbar('错题本', { back: '#/me', right: '<span style="font-size:12px;color:var(--muted);padding-right:8px">' + list.length + ' 题</span>' });

    if (!list.length) {
      html += '<div class="empty" style="padding-top:70px"><div class="e">📕</div><p>还没有错题。<br>做听写、练习、小测时答错的内容会自动收进来。</p></div>';
      html += '</div>';
      LG.render(html);
      return;
    }

    html += '<div class="pad"><p style="font-size:12.5px;color:var(--muted);line-height:1.6">答错自动收录，按时间倒序。点「开始复习」用闪卡过一遍，记住的会自动移出。</p></div>';
    html += '<div class="pad mt16" style="display:flex;gap:10px"><button class="btn primary" data-review style="flex:1">开始复习（' + Math.min(20, list.length) + '）</button>' +
      '<button class="btn" data-clear style="width:88px">清空</button></div>';

    html += '<div class="list mt16">' + list.slice(0, 80).map(function (m) {
      return '<div class="row" data-mid="' + esc(m.id) + '">' +
        '<div class="ri" style="background:#FFE9E3">' + (TYPE_NAMES[m.type] || '错题') + '</div>' +
        '<div class="rt"><h4>' + esc(m.prompt || '—') + ' <span style="color:var(--brand);font-weight:800">→ ' + esc(m.answer) + '</span></h4>' +
        '<p>' + (m.your ? '你答：' + esc(m.your) + ' · ' : '') + esc(m.source || '') + ' · ' + timeAgo(m.at) + (m.tries > 1 ? ' · 错 ' + m.tries + ' 次' : '') + '</p></div>' +
        '<button class="star" data-del="' + esc(m.id) + '" style="font-size:16px">✕</button></div>';
    }).join('') + '</div>';
    html += '</div>';
    LG.render(html);

    $$('[data-del]').forEach(function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        store.removeMistake(this.getAttribute('data-del'));
        mistakes();
      });
    });
    var clear = $('[data-clear]');
    if (clear) clear.addEventListener('click', function () {
      LG.openSheet('<h3>清空错题本？</h3><p style="font-size:13px;color:var(--muted);margin-top:10px">将删除全部 ' + list.length + ' 道错题，无法恢复。</p>' +
        '<div class="sheet-actions"><button class="btn" data-cancel>取消</button><button class="btn primary" data-ok>确认清空</button></div>');
      onSheet('[data-cancel]', function () { LG.closeSheet(); });
      onSheet('[data-ok]', function () { store.clearMistakes(); LG.closeSheet(); mistakes(); });
    });
    $('[data-review]').addEventListener('click', function () { flashcards(list.slice(0, 20)); });
  }

  function flashcards(cards) {
    var i = 0, shown = false;
    function draw() {
      var m = cards[i];
      var html = '<div class="screen no-nav">' + LG.topbar('错题复习', { back: '#/me/mistakes' }) +
        '<div class="quiz-top"><div class="bar" style="flex:1"><i style="width:' + Math.round((i + 1) / cards.length * 100) + '%"></i></div>' +
        '<div style="font-size:12px;font-weight:800;color:var(--muted)">' + (i + 1) + '/' + cards.length + '</div></div>' +
        '<div class="dict-card" style="min-height:230px;display:flex;flex-direction:column;justify-content:center">' +
        '<div class="dict-label">' + (TYPE_NAMES[m.type] || '错题') + ' · ' + esc(m.source || '') + '</div>' +
        '<div style="font-size:22px;font-weight:900;margin-top:14px;line-height:1.5">' + esc(m.prompt || '看答案，回忆题目') + '</div>' +
        (m.your ? '<div style="font-size:12px;color:var(--muted);margin-top:8px">上次你答：' + esc(m.your) + '</div>' : '') +
        '<div id="fans" style="margin-top:18px;font-size:20px;font-weight:900;color:var(--brand);min-height:30px">' + (shown ? esc(m.answer) + ' <button class="spk" style="display:inline-grid;width:30px;height:30px;vertical-align:middle" data-say="' + esc(m.answer) + '">🔊</button>' : '') + '</div>' +
        '</div>' +
        '<div class="pad mt16" style="display:grid;gap:10px">' +
        (shown ? '<button class="btn primary" data-known>✓ 记住了</button><button class="btn" data-again>再看一次</button>' :
          '<button class="btn primary" data-show>显示答案</button>') +
        '</div></div>';
      LG.render(html);
      var show = $('[data-show]');
      if (show) show.addEventListener('click', function () { shown = true; draw(); });
      var known = $('[data-known]');
      if (known) known.addEventListener('click', function () {
        store.removeMistake(m.id); sfxOk(); next();
      });
      var again = $('[data-again]');
      if (again) again.addEventListener('click', function () { next(); });
      $$('[data-say]').forEach(function (b) { b.addEventListener('click', function () { speak(this.getAttribute('data-say')); }); });
    }
    function next() {
      shown = false;
      i++;
      if (i >= cards.length) {
        LG.render('<div class="screen no-nav">' + LG.topbar('错题复习', { back: '#/me/mistakes' }) +
          '<div class="center" style="padding:44px 24px 0"><div style="font-size:60px">🎉</div>' +
          '<p style="font-size:15px;font-weight:800;margin-top:10px">这一轮过完了</p>' +
          '<p style="font-size:12.5px;color:var(--muted);margin-top:6px">点「记住了」的题已从错题本移出</p>' +
          '<div class="mt22"><button class="btn primary" data-back style="width:100%">回到错题本</button></div></div></div>');
        $$('[data-back]').forEach(function (b) { b.addEventListener('click', function () { go('#/me/mistakes'); }); });
        return;
      }
      draw();
    }
    draw();
  }

  function timeAgo(ts) {
    var d = Math.floor((Date.now() - (ts || 0)) / 1000);
    if (d < 60) return '刚刚';
    if (d < 3600) return Math.floor(d / 60) + ' 分钟前';
    if (d < 86400) return Math.floor(d / 3600) + ' 小时前';
    return Math.floor(d / 86400) + ' 天前';
  }

  /* ============================ 学习报告 ============================ */
  function report() {
    var st = store.get();
    var days = [];
    var labels = ['日', '一', '二', '三', '四', '五', '六'];
    for (var i = 6; i >= 0; i--) {
      var d = new Date(); d.setDate(d.getDate() - i);
      var iso = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
      days.push({ iso: iso, label: labels[d.getDay()], minutes: st.streak.days[iso] || 0 });
    }
    var max = Math.max.apply(null, [10].concat(days.map(function (x) { return x.minutes; })));
    var weekMinutes = days.reduce(function (s, x) { return s + x.minutes; }, 0);
    var studyDays = days.filter(function (x) { return x.minutes > 0; }).length;

    var quizScores = Object.keys(st.unitProgress).map(function (k) { return st.unitProgress[k].quiz; }).filter(function (v) { return typeof v === 'number'; });
    var avgQuiz = quizScores.length ? Math.round(quizScores.reduce(function (a, b) { return a + b; }, 0) / quizScores.length) : 0;
    var unitsDone = Object.keys(st.unitProgress).filter(function (k) { return st.unitProgress[k].done; }).length;
    var mistakeCount = (st.mistakes || []).length;

    var tip;
    if (weekMinutes < 20) tip = '本周学习时间偏少，先定个小目标：每天 10 分钟，连续 5 天。';
    else if (mistakeCount > 12) tip = '错题有点多，建议先去错题本把「记住了」过一遍，再做一次单元练习。';
    else if (avgQuiz && avgQuiz < 70) tip = '小测平均分还有提升空间，可以回到课文对话跟读两遍再做小测。';
    else tip = '节奏保持得不错，可以尝试挑战下一个年级的单元。';

    var bars = days.map(function (x) {
      var h = Math.max(4, Math.round(x.minutes / max * 100));
      return '<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:6px">' +
        '<div style="font-size:10px;color:var(--muted)">' + (x.minutes ? x.minutes : '') + '</div>' +
        '<div style="width:100%;height:90px;display:flex;align-items:flex-end"><div style="width:100%;height:' + h + '%;border-radius:8px 8px 4px 4px;background:linear-gradient(180deg,#FFB03A,#FF7A45)"></div></div>' +
        '<div style="font-size:11px;color:var(--muted)">周' + x.label + '</div></div>';
    }).join('');

    var html = '<div class="screen">' + LG.topbar('学习报告', { back: '#/me' }) +
      '<div class="pad"><div class="me-card" style="background:linear-gradient(135deg,#FF8A5B,#FF7A45)">' +
      '<div style="font-size:12px;opacity:.85;font-weight:700">本周学习</div>' +
      '<div style="font-size:34px;font-weight:900;margin-top:4px">' + weekMinutes + '<span style="font-size:14px"> 分钟</span></div>' +
      '<p style="font-size:12px;opacity:.9;margin-top:6px">学习 ' + studyDays + ' 天 · 连续打卡 ' + store.streakDays() + ' 天</p>' +
      '</div></div>' +
      '<div class="cal"><div style="font-weight:900;margin-bottom:10px">最近 7 天</div>' +
      '<div style="display:flex;gap:8px;align-items:flex-end">' + bars + '</div></div>' +
      '<div class="stats stats-light">' +
      '<div><b>' + st.wordbook.length + '</b><span style="color:var(--muted)">单词本</span></div>' +
      '<div><b>' + unitsDone + '</b><span style="color:var(--muted)">完成单元</span></div>' +
      '<div><b>' + (avgQuiz || '—') + '</b><span style="color:var(--muted)">小测均分</span></div>' +
      '<div><b>' + mistakeCount + '</b><span style="color:var(--muted)">错题</span></div>' +
      '</div>' +
      '<div class="tip" style="margin:18px">💡 ' + tip + '</div>' +
      '<div class="pad" style="display:grid;gap:10px">' +
      '<button class="btn primary" data-copy>复制报告文字</button>' +
      '<button class="btn ghost" data-mistakes>去错题本</button></div>' +
      '<div style="height:20px"></div></div>';
    LG.render(html);

    $('[data-copy]').addEventListener('click', function () {
      var text = '灵豆英语 · 本周学习报告\n学习 ' + weekMinutes + ' 分钟 / ' + studyDays + ' 天\n连续打卡 ' + store.streakDays() + ' 天\n单词本 ' + st.wordbook.length + ' 词 · 完成单元 ' + unitsDone + ' 个 · 小测均分 ' + (avgQuiz || '—') + '\n错题 ' + mistakeCount + ' 道\n建议：' + tip;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { toast('已复制'); }).catch(function () { toast('复制失败'); });
      } else { toast('当前浏览器不支持复制'); }
    });
    $('[data-mistakes]').addEventListener('click', function () { go('#/me/mistakes'); });
  }

  /* ============================ 离线缓存 ============================ */
  var CACHE_NAME = 'lingokid-media';

  function cacheFiles(urls) {
    if (!('caches' in window)) return Promise.reject(new Error('当前浏览器不支持离线缓存'));
    return caches.open(CACHE_NAME).then(function (c) { return c.addAll(urls); });
  }

  function downloads() {
    var html = '<div class="screen">' + LG.topbar('离线缓存', { back: '#/me' }) +
      '<div class="pad"><p style="font-size:12.5px;color:var(--muted);line-height:1.6">把视频缓存到本机，断网也能看。缓存占用手机存储，可在下面删除。</p></div>' +
      '<div id="dl-list"><div class="empty"><div class="e">⏳</div><p>正在读取缓存…</p></div></div></div>';
    LG.render(html);

    if (!('caches' in window)) {
      $('#dl-list').innerHTML = '<div class="empty"><div class="e">📵</div><p>当前浏览器不支持离线缓存（需要 HTTPS 或 localhost）</p></div>';
      return;
    }
    caches.open(CACHE_NAME).then(function (c) {
      return c.keys().then(function (reqs) {
        if (!reqs.length) {
          $('#dl-list').innerHTML = '<div class="empty"><div class="e">📥</div><p>还没有缓存内容。<br>打开任意一集真实视频，点播放器里的「⬇ 缓存」。</p></div>';
          return;
        }
        var rows = reqs.map(function (r) {
          var url = new URL(r.url);
          return '<div class="row"><div class="ri">🎬</div><div class="rt"><h4>' + esc(decodeURIComponent(url.pathname.split('/').pop())) + '</h4>' +
            '<p id="sz-' + hash(url.href) + '">计算大小…</p></div>' +
            '<button class="btn" style="width:64px;height:32px;font-size:12px" data-del-url="' + esc(r.url) + '">删除</button></div>';
        }).join('');
        $('#dl-list').innerHTML = '<div class="list mt16">' + rows + '</div>' +
          '<div class="pad mt16"><button class="btn ghost" data-clear-cache style="width:100%">清空全部缓存</button></div>';

        reqs.forEach(function (r) {
          c.match(r).then(function (res) {
            var el = document.getElementById('sz-' + hash(r.url));
            if (!el) return;
            var len = res && res.headers.get('content-length');
            el.textContent = len ? (Math.round(parseInt(len, 10) / 1024 / 10) / 100) + ' MB' : '已缓存';
          }).catch(function () {});
        });

        $$('[data-del-url]').forEach(function (b) {
          b.addEventListener('click', function () {
            var u = this.getAttribute('data-del-url');
            c.delete(u).then(function () { downloads(); });
          });
        });
        var cc = $('[data-clear-cache]');
        if (cc) cc.addEventListener('click', function () {
          caches.delete(CACHE_NAME).then(function () { toast('已清空'); downloads(); });
        });
      });
    }).catch(function () {
      $('#dl-list').innerHTML = '<div class="empty"><div class="e">📵</div><p>无法读取缓存</p></div>';
    });
  }
  function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) { h = ((h << 5) - h + s.charCodeAt(i)) | 0; } return Math.abs(h); }

  function onSheet(sel, fn) { $$(sel, document.getElementById('sheet-root')).forEach(function (el) { el.addEventListener('click', fn); }); }

  window.LGMistakes = { view: mistakes };
  window.LGReport = { view: report };
  window.LGDownloads = { view: downloads, cache: cacheFiles, cacheName: CACHE_NAME };
})();
