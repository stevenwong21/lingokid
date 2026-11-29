/* 灵豆英语 · 单元练习（中译英 / 连词成句 / 选词填空）与期中期末复习 */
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
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function pick(arr, n) { return shuffle(arr.slice()).slice(0, n); }

  /* ---------------- 题目池 ---------------- */
  function poolFor(u) {
    var tr = [];
    (u.sentences || []).forEach(function (s) { tr.push({ en: s.en, zh: s.zh }); });
    (u.phrases || []).forEach(function (p) { tr.push({ en: p.en, zh: p.zh }); });
    (u.dialogue || []).forEach(function (d) { tr.push({ en: d.en, zh: d.zh }); });
    return tr;
  }

  function makeQuestions(u, mode) {
    var pool = poolFor(u);
    var qs = [];
    var types = mode === 'mix' ? ['translate', 'order', 'blank'] : [mode];

    types.forEach(function (type) {
      if (type === 'translate') {
        pick(pool, 6).forEach(function (p) {
          qs.push({ type: 'translate', prompt: p.zh, answer: p.en, hint: p.en.split(/\s+/).length + ' 个单词' });
        });
      }
      if (type === 'order') {
        pick(pool.filter(function (p) { return p.en.split(/\s+/).length >= 3; }), 6).forEach(function (p) {
          qs.push({ type: 'order', words: shuffle(p.en.replace(/[.?!]/g, '').split(/\s+/)), answer: p.en, zh: p.zh });
        });
      }
      if (type === 'blank') {
        pick(pool.filter(function (p) { return p.en.split(/\s+/).length >= 3; }), 6).forEach(function (p) {
          var ws = p.en.replace(/[.?!]/g, '').split(/\s+/);
          var cand = ws.filter(function (w) { return w.length >= 3; });
          if (!cand.length) return;
          var target = cand[Math.floor(Math.random() * cand.length)];
          var others = (u.words || []).map(function (w) { return w.w; }).filter(function (w) {
            return w.toLowerCase() !== target.toLowerCase() && w.indexOf(' ') < 0;
          });
          var opts = shuffle([target].concat(pick(others, 3)));
          qs.push({
            type: 'blank',
            sentence: p.en.replace(new RegExp('\\b' + target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b'), '____'),
            answer: target, options: opts, zh: p.zh
          });
        });
      }
    });
    return shuffle(qs).slice(0, 8);
  }

  /* ---------------- 通用外壳 ---------------- */
  function shell(title, back, inner) {
    LG.render('<div class="screen no-nav">' + LG.topbar(title, { back: back }) + inner + '</div>');
  }
  function progressRow(cur, total) {
    return '<div class="quiz-top"><div class="bar" style="flex:1"><i style="width:' + Math.round(cur / total * 100) + '%"></i></div>' +
      '<div style="font-size:12px;font-weight:800;color:var(--muted)">' + (cur + 1) + '/' + total + '</div></div>';
  }

  /* ---------------- 单元练习 ---------------- */
  function view(bookId, unitId) {
    var hit = LG.unitById(bookId, unitId);
    if (!hit) { go('#/books'); return; }
    var b = hit.book, u = hit.unit;
    var back = '#/books/' + b.id + '/' + u.id;
    var prog = store.unit(u.id);
    var qs = [], cur = 0, score = 0, wrong = [], answered = false, mode = 'mix';

    menu();

    function menu() {
      var html = '<div class="pad mt16"><h2 style="font-size:20px;font-weight:900">' + esc(u.title) + ' · 练习</h2>' +
        '<p style="font-size:12.5px;color:var(--muted);margin-top:6px">从三种题型里选一个，或直接混合练。</p></div>' +
        '<div class="list mt16">' +
        card('translate', '✍️', '中译英', '看中文，写出英文句子') +
        card('order', '🧩', '连词成句', '把打乱的单词排成正确句子') +
        card('blank', '🕳️', '选词填空', '从四个选项里选出正确的词') +
        card('mix', '🎲', '混合练习', '三种题型随机出现') +
        '</div>';
      shell('单元练习', back, html);
      on('[data-mode]', function () { start(this.getAttribute('data-mode')); });
    }
    function card(m, icon, title, sub) {
      return '<button class="row" data-mode="' + m + '"><div class="ri">' + icon + '</div>' +
        '<div class="rt"><h4>' + title + '</h4><p>' + sub + '</p></div><div class="chev">›</div></button>';
    }
    function on(sel, fn) {
      $$(sel).forEach(function (el) { el.addEventListener('click', fn); });
    }

    function start(m) {
      mode = m;
      qs = makeQuestions(u, m);
      if (!qs.length) { toast('本单元题目不足'); menu(); return; }
      cur = 0; score = 0; wrong = []; answered = false;
      draw();
    }

    function draw() {
      var q = qs[cur];
      var body = progressRow(cur, qs.length);
      if (q.type === 'translate') {
        body += '<div class="quiz-q"><div class="q-label">中译英</div><div class="q-main" style="font-size:24px">' + esc(q.prompt) + '</div>' +
          '<div class="q-sub">提示：' + esc(q.hint || '') + '</div></div>' +
          '<div class="pad mt16"><input class="dict-input" id="pin" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="输入英文句子" style="text-align:left;font-size:16px"></div>' +
          '<div class="pad mt16"><button class="btn primary" id="psubmit" style="width:100%">提交</button></div>';
      } else if (q.type === 'order') {
        body += '<div class="quiz-q"><div class="q-label">连词成句</div><div class="q-main" id="built" style="font-size:20px;min-height:30px;color:var(--muted)">点下面的单词组句</div>' +
          '<div class="q-sub">' + esc(q.zh || '') + '</div></div>' +
          '<div id="chips" style="display:flex;flex-wrap:wrap;gap:8px;padding:0 18px;margin-top:14px">' + q.words.map(function (w, i) {
            return '<button class="chip" data-word-chip="' + i + '" style="font-size:15px">' + esc(w) + '</button>';
          }).join('') + '</div>' +
          '<div class="pad mt16" style="display:flex;gap:10px"><button class="btn" id="undo">撤销</button><button class="btn ghost" id="clear">清空</button>' +
          '<button class="btn primary" id="psubmit">提交</button></div>';
      } else {
        body += '<div class="quiz-q"><div class="q-label">选词填空</div><div class="q-main" style="font-size:20px;line-height:1.5">' + esc(q.sentence) + '</div>' +
          '<div class="q-sub">' + esc(q.zh || '') + '</div></div>' +
          '<div class="options">' + q.options.map(function (o, i) {
            return '<button class="opt" data-blank="' + esc(o) + '"><span class="k">' + 'ABCD'[i] + '</span>' + esc(o) + '</button>';
          }).join('') + '</div>';
      }
      body += '<div id="presult" style="padding:0 18px;margin-top:14px;font-size:13px;text-align:center;min-height:20px"></div>';
      shell('单元练习', back, body);
      bind(q);
    }

    function bind(q) {
      var submit = $('#psubmit');
      if (q.type === 'translate') {
        var input = $('#pin');
        input.focus();
        input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); doSubmit(); } });
        submit.addEventListener('click', doSubmit);
      }
      if (q.type === 'order') {
        var chosen = [];
        var chips = $$('[data-word-chip]');
        chips.forEach(function (chip) {
          chip.addEventListener('click', function () {
            if (answered || chip.classList.contains('used')) return;
            chip.classList.add('used');
            chip.style.opacity = '.3';
            chosen.push({ i: +chip.getAttribute('data-word-chip'), w: chip.textContent });
            var built = $('#built');
            built.textContent = chosen.map(function (c) { return c.w; }).join(' ');
            built.style.color = 'var(--ink)';
          });
        });
        $('#undo').addEventListener('click', function () {
          if (answered || !chosen.length) return;
          var last = chosen.pop();
          var chip = chips[last.i];
          chip.classList.remove('used'); chip.style.opacity = '1';
          var built = $('#built');
          built.textContent = chosen.length ? chosen.map(function (c) { return c.w; }).join(' ') : '点下面的单词组句';
          built.style.color = chosen.length ? 'var(--ink)' : 'var(--muted)';
        });
        $('#clear').addEventListener('click', function () {
          if (answered) return;
          chosen = [];
          chips.forEach(function (c) { c.classList.remove('used'); c.style.opacity = '1'; });
          var built = $('#built'); built.textContent = '点下面的单词组句'; built.style.color = 'var(--muted)';
        });
        submit.addEventListener('click', function () {
          doSubmit(chosen.map(function (c) { return c.w; }).join(' '));
        });
        // 标记函数挂到闭包
        submit.__getAnswer = function () { return chosen.map(function (c) { return c.w; }).join(' '); };
        // 用闭包变量给 doSubmit 用
        bind.getChosen = function () { return chosen.map(function (c) { return c.w; }).join(' '); };
      }
      if (q.type === 'blank') {
        $$('[data-blank]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            if (answered) return;
            answered = true;
            var picked = this.getAttribute('data-blank');
            var ok = picked.toLowerCase() === q.answer.toLowerCase();
            $$('[data-blank]').forEach(function (o) {
              if (o.getAttribute('data-blank').toLowerCase() === q.answer.toLowerCase()) o.classList.add('ok');
              else if (o === this) o.classList.add('bad');
            }.bind(this));
            finishAnswer(ok, q.answer, ok ? '' : '正确答案：' + q.answer, q, picked);
          });
        });
      }
    }

    function doSubmit(value) {
      if (answered) return;
      answered = true;
      var q = qs[cur];
      var val;
      if (q.type === 'translate') val = $('#pin').value;
      else if (q.type === 'order') val = (typeof value === 'string') ? value : (bind.getChosen ? bind.getChosen() : '');
      var ok = norm(val) === norm(q.answer);
      if (q.type === 'translate') {
        var inp = $('#pin');
        inp.classList.add(ok ? 'ok' : 'bad'); inp.disabled = true;
      }
      finishAnswer(ok, q.answer, ok ? '' : '正确答案：' + q.answer, q, val);
    }

    function finishAnswer(ok, answer, extra, q, val) {
      var box = $('#presult');
      if (ok) { score++; sfxOk(); box.innerHTML = '<span style="color:#1E8E3E;font-weight:800">✓ 正确！</span>'; }
      else {
        sfxBad(); wrong.push(q);
        store.addMistake({
          type: 'practice',
          prompt: q.prompt || q.sentence || q.zh || '',
          answer: q.answer,
          your: val || '',
          source: b.title + ' · ' + u.title
        });
        box.innerHTML = '<span style="color:#C2410C;font-weight:800">再想想</span><div style="margin-top:6px">' + esc(extra) + '</div>';
      }
      var btn = document.createElement('button');
      btn.className = 'btn primary mt16';
      btn.style.width = 'calc(100% - 36px)';
      btn.style.margin = '14px 18px 0';
      btn.textContent = cur >= qs.length - 1 ? '查看结果' : '下一题';
      btn.addEventListener('click', function () {
        if (cur >= qs.length - 1) { finish(); return; }
        cur++; answered = false; draw();
      });
      box.parentNode.appendChild(btn);
      speak(answer);
    }

    function finish() {
      var pct = Math.round(score / qs.length * 100);
      prog.practice = Math.max(prog.practice || 0, pct);
      if (pct >= 60) { store.addMinutes(2); store.markDay(); }
      store.save();
      var html = '<div class="center" style="padding:38px 24px 0">' +
        '<div style="font-size:60px">' + (pct >= 90 ? '🏆' : pct >= 60 ? '🎉' : '💪') + '</div>' +
        '<div style="font-size:44px;font-weight:900;color:var(--brand);margin-top:8px">' + pct + '<span style="font-size:18px">分</span></div>' +
        '<p style="font-size:13px;color:var(--ink-2);margin-top:8px">' + (pct >= 90 ? '这个单元掌握得很稳！' : pct >= 60 ? '不错，错的题再练一遍' : '先回去读两遍课文再来') + '</p>' +
        '<p style="font-size:12px;color:var(--muted);margin-top:4px">答对 ' + score + ' / ' + qs.length + ' · 历史最高 ' + prog.practice + ' 分</p>' +
        '<div class="mt22" style="display:grid;gap:10px"><button class="btn primary" data-again>再练一次</button>' +
        '<button class="btn" data-menu>换一种题型</button>' +
        '<button class="btn ghost" data-back>回到单元</button></div></div>';
      shell('练习结果', back, html);
      on('[data-again]', function () { start(mode); });
      on('[data-menu]', menu);
      on('[data-back]', function () { go(back); });
    }
  }

  /* ---------------- 期中 / 期末复习 ---------------- */
  function review(bookId) {
    var book = findBook(bookId);
    if (!book) { go('#/books'); return; }
    var back = '#/books/' + book.id;
    var qs = [], cur = 0, score = 0, answered = false;

    menu();

    function findBook(id) {
      var books = (window.LG && window.LG.textbook && window.LG.textbook.books) || [];
      for (var i = 0; i < books.length; i++) if (books[i].id === id) return books[i];
      return null;
    }

    function menu() {
      var us = book.units || [];
      var html = '<div class="pad mt16"><h2 style="font-size:20px;font-weight:900">' + esc(book.title) + ' · 复习</h2>' +
        '<p style="font-size:12.5px;color:var(--muted);margin-top:6px">按册聚合测验，10 道题，混合词义、听力和填空。</p></div>' +
        '<div class="list mt16">' +
        '<button class="row" data-range="mid"><div class="ri">📗</div><div class="rt"><h4>期中复习</h4><p>Unit 1–3 · ' + (us.slice(0, 3).length) + ' 个单元</p></div><div class="chev">›</div></button>' +
        '<button class="row" data-range="final"><div class="ri">📘</div><div class="rt"><h4>期末复习</h4><p>Unit 4–6 · ' + (us.slice(3).length) + ' 个单元</p></div><div class="chev">›</div></button>' +
        '<button class="row" data-range="all"><div class="ri">📚</div><div class="rt"><h4>全册复习</h4><p>Unit 1–6 · ' + us.length + ' 个单元</p></div><div class="chev">›</div></button>' +
        '</div>';
      shell('单元复习', back, html);
      $$('[data-range]').forEach(function (el) {
        el.addEventListener('click', function () { start(this.getAttribute('data-range')); });
      });
    }

    function start(range) {
      var units = book.units || [];
      var sel = range === 'mid' ? units.slice(0, 3) : range === 'final' ? units.slice(3) : units;
      var all = [];
      sel.forEach(function (u) {
        (u.words || []).forEach(function (w) { all.push({ w: w, u: u }); });
      });
      all = shuffle(all).slice(0, 10);
      qs = all.map(function (x, i) {
        var w = x.w;
        var others = (x.u.words || []).filter(function (y) { return y.w !== w.w; });
        shuffle(others);
        var opts = shuffle([w.zh].concat(others.slice(0, 3).map(function (y) { return y.zh; })));
        var type = i % 3;
        return { type: type, word: w, unit: x.u, options: opts, answer: w.zh };
      });
      cur = 0; score = 0; answered = false;
      draw();
    }

    function draw() {
      var q = qs[cur];
      var prompt = q.type === 2 ? '🔊 听单词，选中文' : q.word.w;
      var body = progressRow(cur, qs.length) +
        '<div class="quiz-q"><div class="q-label">' + (q.type === 2 ? 'LISTEN & CHOOSE' : 'WORD & MEANING') + '</div>' +
        '<div class="q-main">' + (q.type === 2 ? '🔊 <button class="spk" style="display:inline-grid;width:38px;height:38px;vertical-align:middle" id="say">🔊</button>' : esc(prompt)) + '</div>' +
        '<div class="q-sub">' + (q.type === 2 ? '点击喇叭再听一次' : esc(q.word.ipa || '') + ' · ' + esc(q.unit.title)) + '</div></div>' +
        '<div class="options">' + q.options.map(function (o, i) {
          return '<button class="opt" data-r="' + esc(o) + '"><span class="k">' + 'ABCD'[i] + '</span>' + esc(o) + '</button>';
        }).join('') + '</div>';
      shell('复习测验', back, body);
      if (q.type === 2) { speak(q.word.w); var say = $('#say'); if (say) say.addEventListener('click', function (e) { e.stopPropagation(); speak(q.word.w); }); }
      $$('[data-r]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (answered) return;
          answered = true;
          var ok = this.getAttribute('data-r') === q.answer;
          $$('[data-r]').forEach(function (o) {
            if (o.getAttribute('data-r') === q.answer) o.classList.add('ok');
            else if (o === this) o.classList.add('bad');
          }.bind(this));
          if (ok) { score++; sfxOk(); } else {
            sfxBad();
            store.addMistake({ type: 'review', prompt: q.word.zh, answer: q.word.w, your: this.getAttribute('data-r'), source: q.unit.title });
          }
          var next = document.createElement('button');
          next.className = 'btn primary';
          next.style.width = 'calc(100% - 36px)';
          next.style.margin = '18px 18px 0';
          next.textContent = cur >= qs.length - 1 ? '查看结果' : '下一题';
          next.addEventListener('click', function () {
            if (cur >= qs.length - 1) { result(); return; }
            cur++; answered = false; draw();
          });
          document.querySelector('.screen').appendChild(next);
        });
      });
    }

    function result() {
      var pct = Math.round(score / qs.length * 100);
      var html = '<div class="center" style="padding:40px 24px 0"><div style="font-size:60px">' + (pct >= 90 ? '🏆' : pct >= 60 ? '🎉' : '💪') + '</div>' +
        '<div style="font-size:44px;font-weight:900;color:var(--brand);margin-top:8px">' + pct + '<span style="font-size:18px">分</span></div>' +
        '<p style="font-size:13px;color:var(--ink-2);margin-top:8px">答对 ' + score + ' / ' + qs.length + ' 题</p>' +
        '<div class="mt22" style="display:grid;gap:10px"><button class="btn primary" data-again>再测一次</button>' +
        '<button class="btn ghost" data-back>回到教材</button></div></div>';
      shell('复习结果', back, html);
      $$('[data-again]').forEach(function (el) { el.addEventListener('click', function () { menu(); }); });
      $$('[data-back]').forEach(function (el) { el.addEventListener('click', function () { go(back); }); });
    }
  }

  window.LGPractice = { view: view, review: review };
})();
