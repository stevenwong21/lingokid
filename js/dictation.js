/* 灵豆英语 · 听写（单词听写 / 句子听写） */
(function () {
  'use strict';
  var LG = window.__lg;
  if (!LG) return;

  var esc = LG.esc, store = LG.store, go = LG.go, speak = LG.speak;
  var $ = LG.$, $$ = LG.$$, toast = LG.toast, sfxOk = LG.sfxOk, sfxBad = LG.sfxBad;

  function norm(s) {
    return String(s || '').toLowerCase()
      .replace(/[’']/g, "'")
      .replace(/[^a-z0-9' ]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function view(bookId, unitId) {
    var hit = LG.unitById(bookId, unitId);
    if (!hit) { go('#/books'); return; }
    var b = hit.book, u = hit.unit;
    var prog = store.unit(u.id);
    var words = (u.words || []).slice();
    var sentences = (u.sentences || []).slice();
    if (words.length < 4) { toast('本单元单词太少'); go('#/books/' + b.id + '/' + u.id); return; }

    var mode = 'word';           // word | sentence
    var queue = [], cur = 0, wrong = [], answered = false, score = 0;

    function buildQueue() {
      var pool = mode === 'word' ? words.slice() : sentences.slice();
      shuffle(pool);
      queue = mode === 'word' ? pool.slice(0, Math.min(10, pool.length)) : pool.slice(0, Math.min(6, pool.length));
    }
    function answerOf(item) { return mode === 'word' ? item.w : item.en; }
    function hintOf(item) {
      var a = answerOf(item);
      if (mode === 'word') {
        return '首字母 ' + a.charAt(0).toUpperCase() + '，共 ' + a.replace(/\s/g, '').length + ' 个字母';
      }
      var ws = a.split(/\s+/);
      return '开头：' + ws.slice(0, 2).join(' ') + '…（共 ' + ws.length + ' 个单词）';
    }

    function start(m) {
      mode = m; cur = 0; wrong = []; score = 0; answered = false;
      buildQueue();
      draw();
      setTimeout(function () { speak(answerOf(queue[0]), { rate: mode === 'word' ? 0.85 : 0.9 }); }, 250);
    }

    function draw() {
      var item = queue[cur];
      var total = queue.length;
      var pct = Math.round(cur / total * 100);
      var html = '<div class="screen no-nav">' +
        LG.topbar(mode === 'word' ? '单词听写' : '句子听写', { back: '#/books/' + b.id + '/' + u.id }) +
        '<div class="quiz-top"><div class="bar" style="flex:1"><i style="width:' + pct + '%"></i></div>' +
        '<div style="font-size:12px;font-weight:800;color:var(--muted)">' + (cur + 1) + '/' + total + '</div></div>' +
        '<div class="dict-card">' +
        '<div class="dict-label">' + (mode === 'word' ? '听发音，写出单词' : '听句子，写出完整句子') + '</div>' +
        '<button class="dict-speak" data-say>🔊 再听一次</button>' +
        '<div class="dict-hint">' + hintOf(item) + '</div>' +
        '<input class="dict-input" id="din" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + (mode === 'word' ? '输入单词' : '输入整句') + '">' +
        '<button class="btn primary mt16" id="dsubmit" style="width:100%">提交</button>' +
        '<div id="dresult" style="margin-top:12px;font-size:13px;min-height:20px"></div>' +
        '</div>' +
        '<div class="pad mt16" style="display:flex;gap:10px">' +
        '<button class="btn" data-mode="' + (mode === 'word' ? 'sentence' : 'word') + '">切换到' + (mode === 'word' ? '句子听写' : '单词听写') + '</button>' +
        '<button class="btn ghost" id="dskip">跳过</button>' +
        '</div>' +
        '<div class="pad mt16"><p style="font-size:11px;color:var(--muted);text-align:center">听不清就点「再听一次」；提交后会显示正确答案</p></div>' +
        '</div>';
      LG.render(html);

      var input = document.getElementById('din');
      input.focus();
      document.querySelector('[data-say]').addEventListener('click', function () { speak(answerOf(item)); });
      document.getElementById('dskip').addEventListener('click', function () { submit(true); });
      document.querySelector('[data-mode]').addEventListener('click', function () {
        start(this.getAttribute('data-mode'));
      });
      document.getElementById('dsubmit').addEventListener('click', function () { submit(false); });
      input.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); submit(false); }
      });
    }

    function submit(skipped) {
      if (answered) { next(); return; }
      answered = true;
      var item = queue[cur];
      var input = document.getElementById('din');
      var val = norm(input.value);
      var ans = norm(answerOf(item));
      var ok = !skipped && val === ans;
      input.classList.add(ok ? 'ok' : 'bad');
      input.disabled = true;
      var box = document.getElementById('dresult');
      if (ok) {
        score++; sfxOk();
        box.innerHTML = '<span style="color:#1E8E3E;font-weight:800">✓ 正确！</span>';
      } else {
        sfxBad();
        if (!skipped) {
          wrong.push(item);
          store.addMistake({
            type: 'dictation',
            prompt: item.zh || '',
            answer: answerOf(item),
            your: input.value,
            source: b.title + ' · ' + u.title
          });
        }
        box.innerHTML = '<span style="color:#C2410C;font-weight:800">' + (skipped ? '已跳过' : '再想想') + '</span>' +
          '<div style="margin-top:6px">正确答案：<b>' + esc(answerOf(item)) + '</b></div>' +
          (mode === 'word' && item.zh ? '<div style="color:var(--muted);margin-top:2px">' + esc(item.zh) + '</div>' : '');
      }
      var btn = document.getElementById('dsubmit');
      btn.textContent = cur >= queue.length - 1 ? '查看结果' : '下一题';
      btn.className = 'btn ' + (ok ? '' : 'primary') + ' mt16';
      btn.style.width = '100%';
      speak(answerOf(item), { rate: 0.8 });
    }

    function next() {
      if (cur >= queue.length - 1) { finish(); return; }
      cur++; answered = false;
      draw();
      setTimeout(function () { speak(answerOf(queue[cur])); }, 200);
    }

    function finish() {
      var pct = Math.round(score / queue.length * 100);
      var old = prog.dictation || 0;
      prog.dictation = Math.max(old, pct);
      store.save();
      if (pct >= 60) { store.addMinutes(2); store.markDay(); }
      var html = '<div class="screen no-nav">' + LG.topbar('听写结果', { back: '#/books/' + b.id + '/' + u.id }) +
        '<div class="center" style="padding:36px 24px 0">' +
        '<div style="font-size:60px">' + (pct >= 90 ? '🏆' : pct >= 60 ? '🎉' : '💪') + '</div>' +
        '<div style="font-size:44px;font-weight:900;color:var(--brand);margin-top:8px">' + pct + '<span style="font-size:18px">分</span></div>' +
        '<p style="font-size:13px;color:var(--ink-2);margin-top:8px">' + (pct >= 90 ? '听写满分级别，太厉害了！' : pct >= 60 ? '不错，错的词再听两遍就记住了' : '先把错的词读三遍，再听写一次') + '</p>' +
        '<p style="font-size:12px;color:var(--muted);margin-top:4px">答对 ' + score + ' / ' + queue.length + ' 题 · 历史最高 ' + prog.dictation + ' 分</p>' +
        '</div>';
      if (wrong.length) {
        html += '<div class="section"><div class="section-head"><div class="section-title">需要复习</div></div><div class="list">' +
          wrong.map(function (it) {
            return '<div class="word-item"><div class="w-main"><div><span class="w-en">' + esc(answerOf(it)) + '</span>' +
              (mode === 'word' ? '<span class="w-ipa">' + esc(it.ipa || '') + '</span>' : '') + '</div>' +
              '<div class="w-zh">' + esc(mode === 'word' ? it.zh : it.zh) + '</div></div></div>';
          }).join('') + '</div></div>';
      }
      html += '<div class="pad mt22" style="display:grid;gap:10px">' +
        '<button class="btn primary" data-again>再听写一次</button>' +
        (wrong.length && mode === 'word' ? '<button class="btn" data-collect>把错词加入单词本</button>' : '') +
        '<button class="btn ghost" data-back>回到单元</button></div></div>';
      LG.render(html);
      document.querySelector('[data-again]').addEventListener('click', function () { start(mode); });
      document.querySelector('[data-back]').addEventListener('click', function () { go('#/books/' + b.id + '/' + u.id); });
      var collect = document.querySelector('[data-collect]');
      if (collect) collect.addEventListener('click', function () {
        wrong.forEach(function (w) { if (!store.inWordbook(w.w)) store.toggleWord(w, b.title + ' · ' + u.title); });
        toast('已加入 ' + wrong.length + ' 个单词');
      });
    }

    function shuffle(a) {
      for (var i = a.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = a[i]; a[i] = a[j]; a[j] = t;
      }
      return a;
    }

    start(mode);
  }

  window.LGDictation = { view: view };
})();
