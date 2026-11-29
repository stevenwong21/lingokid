/* 灵豆英语 · 学习计划 */
(function () {
  'use strict';
  var LG = window.__lg;
  if (!LG) return;
  var esc = LG.esc, store = LG.store, go = LG.go, $ = LG.$, $$ = LG.$$, toast = LG.toast;

  var TYPE = {
    words: { icon: '📖', label: '单词 + 跟读' },
    text: { icon: '📄', label: '课文 + 句型' },
    dictation: { icon: '✍️', label: '听写' },
    practice: { icon: '🧩', label: '单元练习' },
    quiz: { icon: '📝', label: '单元小测' },
    video: { icon: '🎬', label: '看一集真实视频' },
    review: { icon: '📕', label: '复习错题' },
    exam: { icon: '🏁', label: '期中 / 期末复习' }
  };

  function books() { return ((window.LG && window.LG.textbook && window.LG.textbook.books) || []); }
  function findBook(id) { return books().filter(function (b) { return b.id === id; })[0]; }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function dayKey(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  function generate(bookId, minutes) {
    var book = findBook(bookId);
    if (!book) return null;
    var units = book.units || [];
    var d0 = new Date(); d0.setHours(0, 0, 0, 0);
    var weeks = [];
    var seq = 0;

    function task(type, unit, extra) {
      seq++;
      return Object.assign({
        id: 't' + seq + '_' + Date.now(),
        type: type,
        label: TYPE[type] ? TYPE[type].label : type,
        unitId: unit ? unit.id : '',
        unitTitle: unit ? unit.title : '',
        done: false
      }, extra || {});
    }

    for (var w = 0; w < 4; w++) {
      var days = [];
      var uA = units[Math.min(w * 2, Math.max(0, units.length - 1))];
      var uB = units[Math.min(w * 2 + 1, Math.max(0, units.length - 1))];
      for (var d = 0; d < 7; d++) {
        var date = new Date(d0); date.setDate(d0.getDate() + w * 7 + d);
        var tasks = [];
        if (w < 3) {
          if (d === 0) tasks.push(task('words', uA));
          if (d === 1) tasks.push(task('text', uA));
          if (d === 2) tasks.push(task('words', uB));
          if (d === 3) tasks.push(task('text', uB));
          if (d === 4) { tasks.push(task('practice', uA)); tasks.push(task('practice', uB)); }
          if (d === 5) tasks.push(task('video', null));
          if (d === 6) tasks.push(task('review', null));
        } else {
          if (d === 0) tasks.push(task('exam', null, { label: '期中复习（Unit 1–3）' }));
          if (d === 1) tasks.push(task('dictation', units[0]));
          if (d === 2) tasks.push(task('exam', null, { label: '期末复习（Unit 4–6）' }));
          if (d === 3) tasks.push(task('quiz', units[units.length - 1]));
          if (d === 4) tasks.push(task('practice', units[units.length - 1]));
          if (d === 5) tasks.push(task('video', null));
          if (d === 6) tasks.push(task('review', null));
        }
        days.push({ date: dayKey(date), label: ['一', '二', '三', '四', '五', '六', '日'][d], tasks: tasks, isToday: dayKey(date) === todayISO() });
      }
      weeks.push({ no: w + 1, units: [uA ? uA.id : '', uB ? uB.id : ''], days: days });
    }

    return {
      bookId: bookId, dailyMinutes: minutes, start: dayKey(d0),
      createdAt: Date.now(), weeks: weeks, done: {}
    };
  }

  function view() {
    var st = store.get();
    if (!st.plan || !findBook(st.plan.bookId)) return setup();
    return dashboard(st.plan);
  }

  function setup() {
    var list = books();
    var html = '<div class="screen">' + LG.topbar('学习计划', { back: '#/me' }) +
      '<div class="pad mt16"><h2 style="font-size:20px;font-weight:900">给自己排个计划</h2>' +
      '<p style="font-size:12.5px;color:var(--muted);margin-top:6px;line-height:1.6">选一册教材和每天的学习时长，自动生成 4 周计划：工作日推单元，周末看视频、清错题。</p></div>' +
      '<div class="section"><div class="section-head"><div class="section-title">选教材</div></div>' +
      '<div class="grade-grid" id="bookGrid">' + list.map(function (b) {
        return '<button class="grade-card" data-book="' + esc(b.id) + '"><div class="g-top"><div class="g-num">' + b.grade + '</div><div class="g-t">' + esc(b.title) + '</div></div>' +
          '<div class="g-meta"><span>' + (b.units || []).length + ' 单元</span><span>人教版</span></div></button>';
      }).join('') + '</div></div>' +
      '<div class="section"><div class="section-head"><div class="section-title">每天学多久</div></div>' +
      '<div class="chips"><button class="chip" data-min="10">10 分钟</button><button class="chip on" data-min="15">15 分钟</button><button class="chip" data-min="20">20 分钟</button></div></div>' +
      '<div class="pad mt22"><button class="btn primary" id="create" style="width:100%">生成 4 周计划</button></div>' +
      '<div style="height:20px"></div></div>';
    LG.render(html);

    var bookId = list.length ? list[0].id : '';
    var minutes = 15;
    $$('#bookGrid [data-book]').forEach(function (b) {
      b.addEventListener('click', function () {
        bookId = this.getAttribute('data-book');
        $$('#bookGrid [data-book]').forEach(function (x) { x.classList.remove('on'); });
        this.classList.add('on');
      });
    });
    if (list.length) $$('#bookGrid [data-book]')[0].classList.add('on');
    $$('[data-min]').forEach(function (b) {
      b.addEventListener('click', function () {
        minutes = parseInt(this.getAttribute('data-min'), 10);
        $$('[data-min]').forEach(function (x) { x.classList.remove('on'); });
        this.classList.add('on');
      });
    });
    $('#create').addEventListener('click', function () {
      if (!bookId) { toast('先选一册教材'); return; }
      var s = store.get();
      s.plan = generate(bookId, minutes);
      store.save();
      toast('计划已生成');
      dashboard(s.plan);
    });
  }

  function dashboard(plan) {
    var book = findBook(plan.bookId);
    var today = todayISO();
    var all = [], doneCount = 0;
    plan.weeks.forEach(function (w) { w.days.forEach(function (d) { d.tasks.forEach(function (t) { all.push(t); if (plan.done[t.id]) doneCount++; }); }); });

    var currentWeek = plan.weeks[0];
    for (var i = 0; i < plan.weeks.length; i++) {
      if (plan.weeks[i].days.some(function (d) { return d.date >= today; })) { currentWeek = plan.weeks[i]; break; }
      currentWeek = plan.weeks[i];
    }
    var todayDay = null;
    plan.weeks.forEach(function (w) { w.days.forEach(function (d) { if (d.date === today) todayDay = d; }); });

    var pct = all.length ? Math.round(doneCount / all.length * 100) : 0;
    var html = '<div class="screen">' + LG.topbar('学习计划', { back: '#/me', right: '<button class="link-more" id="reset" style="padding-right:8px">重排</button>' }) +
      '<div class="pad"><div class="me-card" style="background:linear-gradient(135deg,#5B8DEF,#8B5CF6)">' +
      '<div style="font-size:12px;opacity:.85;font-weight:700">' + esc(book ? book.title : '') + ' · 每天 ' + plan.dailyMinutes + ' 分钟</div>' +
      '<div style="font-size:26px;font-weight:900;margin-top:6px">第 ' + currentWeek.no + ' 周 / 共 4 周</div>' +
      '<div class="bar" style="margin-top:12px;background:rgba(255,255,255,.25)"><i style="width:' + pct + '%;background:#fff"></i></div>' +
      '<p style="font-size:11.5px;opacity:.9;margin-top:6px">已完成 ' + doneCount + ' / ' + all.length + ' 个任务（' + pct + '%）</p>' +
      '</div></div>';

    html += '<div class="section"><div class="section-head"><div class="section-title">今天</div><span class="link-more">' + today + '</span></div>';
    if (todayDay) {
      html += '<div class="list">' + todayDay.tasks.map(function (t) { return taskRow(t, plan); }).join('') + '</div>';
    } else {
      html += '<div class="empty" style="padding:24px"><div class="e">📅</div><p>计划日期已过，点右上角「重排」生成新的 4 周。</p></div>';
    }
    html += '</div>';

    plan.weeks.forEach(function (w) {
      html += '<div class="section"><div class="section-head"><div class="section-title">第 ' + w.no + ' 周</div>' +
        '<span class="link-more">' + (w.days[0] ? w.days[0].date.slice(5) : '') + ' 起</span></div>' +
        '<div class="list">' + w.days.map(function (d, di) {
          var tdone = d.tasks.filter(function (t) { return plan.done[t.id]; }).length;
          return '<div class="row" style="align-items:flex-start"><div class="ri" style="' + (d.isToday ? 'background:#FFE0C2' : '') + '">' + (d.isToday ? '今' : d.label) + '</div>' +
            '<div class="rt"><h4 style="font-size:13px">' + d.date.slice(5) + ' · 周' + d.label + '</h4>' +
            '<p>' + d.tasks.map(function (t) { return (plan.done[t.id] ? '✓ ' : '') + t.label; }).join(' · ') + '</p></div>' +
            '<div class="rv">' + tdone + '/' + d.tasks.length + '</div></div>';
        }).join('') + '</div></div>';
    });

    html += '<div class="pad mt16" style="padding-bottom:24px"><button class="btn ghost" id="reset2" style="width:100%">换教材 / 重新生成计划</button></div></div>';
    LG.render(html);

    $$('[data-toggle-task]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        var id = this.getAttribute('data-toggle-task');
        plan.done[id] = !plan.done[id];
        store.save();
        dashboard(plan);
      });
    });
    $$('[data-go-task]').forEach(function (b) {
      b.addEventListener('click', function () {
        var type = this.getAttribute('data-type');
        var unitId = this.getAttribute('data-unit');
        if (type === 'video') { go('#/kids/series/real-l1'); return; }
        if (type === 'review') { go('#/me/mistakes'); return; }
        if (type === 'exam') { go('#/books/' + plan.bookId + '/review'); return; }
        if (!unitId) { go('#/books/' + plan.bookId); return; }
        if (type === 'dictation') { go('#/books/' + plan.bookId + '/' + unitId + '/dictation'); return; }
        if (type === 'practice') { go('#/books/' + plan.bookId + '/' + unitId + '/practice'); return; }
        if (type === 'quiz') { go('#/books/' + plan.bookId + '/' + unitId + '/quiz'); return; }
        go('#/books/' + plan.bookId + '/' + unitId);
      });
    });
    var reset = $('#reset'), reset2 = $('#reset2');
    function doReset() {
      LG.openSheet('<h3>重新生成计划？</h3><p style="font-size:13px;color:var(--muted);margin-top:10px">会清空当前的完成记录。</p>' +
        '<div class="sheet-actions"><button class="btn" data-cancel>取消</button><button class="btn primary" data-ok>重新生成</button></div>');
      $$('[data-cancel]').forEach(function (b) { b.addEventListener('click', LG.closeSheet); });
      $$('[data-ok]').forEach(function (b) {
        b.addEventListener('click', function () {
          store.get().plan = null; store.save(); LG.closeSheet(); setup();
        });
      });
    }
    if (reset) reset.addEventListener('click', doReset);
    if (reset2) reset2.addEventListener('click', doReset);
  }

  function taskRow(t, plan) {
    var done = !!plan.done[t.id];
    return '<div class="row">' +
      '<button class="star ' + (done ? 'on' : '') + '" data-toggle-task="' + esc(t.id) + '" style="font-size:20px">' + (done ? '✅' : '⬜') + '</button>' +
      '<div class="rt"><h4 style="' + (done ? 'opacity:.5;text-decoration:line-through' : '') + '">' + (TYPE[t.type] ? TYPE[t.type].icon : '•') + ' ' + esc(t.label) + '</h4>' +
      '<p>' + (t.unitTitle ? esc(t.unitTitle) : '') + '</p></div>' +
      '<button class="btn" style="width:60px;height:32px;font-size:12px" data-go-task data-type="' + esc(t.type) + '" data-unit="' + esc(t.unitId || '') + '">去学</button>' +
      '</div>';
  }

  window.LGPlan = { view: view, generate: generate };
})();
