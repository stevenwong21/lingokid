/* 灵豆英语 · 家长端 */
(function () {
  'use strict';
  var LG = window.__lg;
  if (!LG) return;
  var esc = LG.esc, store = LG.store, go = LG.go, $ = LG.$, $$ = LG.$$, toast = LG.toast;

  function iso(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  function view() {
    var st = store.get();
    var kids = (window.LG && window.LG.kids) || { series: [] };
    var books = (window.LG && window.LG.textbook && window.LG.textbook.books) || [];

    var totalEp = 0, doneEp = 0;
    (kids.series || []).forEach(function (s) {
      (s.episodes || []).forEach(function (e) {
        totalEp++;
        if (st.epProgress[e.id] && st.epProgress[e.id].done) doneEp++;
      });
    });
    var totalUnits = 0, doneUnits = 0;
    books.forEach(function (b) {
      (b.units || []).forEach(function (u) {
        totalUnits++;
        var p = st.unitProgress[u.id];
        if (p && p.done) doneUnits++;
      });
    });

    var days = [];
    for (var i = 6; i >= 0; i--) {
      var d = new Date(); d.setDate(d.getDate() - i);
      days.push({ iso: iso(d), label: ['日', '一', '二', '三', '四', '五', '六'][d.getDay()], minutes: st.streak.days[iso(d)] || 0 });
    }
    var weekMinutes = days.reduce(function (s, x) { return s + x.minutes; }, 0);
    var studyDays = days.filter(function (x) { return x.minutes > 0; }).length;
    var max = Math.max.apply(null, [10].concat(days.map(function (x) { return x.minutes; })));

    var quizScores = Object.keys(st.unitProgress)
      .map(function (k) { return st.unitProgress[k].quiz; })
      .filter(function (v) { return typeof v === 'number'; });
    var avgQuiz = quizScores.length ? Math.round(quizScores.reduce(function (a, b) { return a + b; }, 0) / quizScores.length) : 0;
    var dictScores = Object.keys(st.unitProgress)
      .map(function (k) { return st.unitProgress[k].dictation; })
      .filter(function (v) { return typeof v === 'number'; });
    var bestDict = dictScores.length ? Math.max.apply(null, dictScores) : 0;
    var mistakeCount = (st.mistakes || []).length;

    var bars = days.map(function (x) {
      var h = Math.max(4, Math.round(x.minutes / max * 100));
      return '<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:6px">' +
        '<div style="font-size:10px;color:var(--muted)">' + (x.minutes || '') + '</div>' +
        '<div style="width:100%;height:80px;display:flex;align-items:flex-end"><div style="width:100%;height:' + h + '%;border-radius:8px 8px 4px 4px;background:linear-gradient(180deg,#5B8DEF,#8B5CF6)"></div></div>' +
        '<div style="font-size:10px;color:var(--muted)">周' + x.label + '</div></div>';
    }).join('');

    var tip;
    if (weekMinutes < 20) tip = '本周学习时间偏少，建议先固定每天 10–15 分钟的固定时段。';
    else if (mistakeCount > 12) tip = '错题较多，建议陪孩子把错题本过一遍，再做一次单元练习。';
    else if (avgQuiz && avgQuiz < 70) tip = '小测均分偏低，可以回到课文对话跟读两遍再做小测。';
    else tip = '学习节奏稳定，可以尝试挑战下一个年级的单元或增加跟读时长。';

    var history = (st.history || []).slice(0, 6);

    var html = '<div class="screen">' +
      LG.topbar('家长端', { back: '#/me', right: '<span style="font-size:11px;color:var(--muted);padding-right:8px">仅家长可见</span>' }) +
      '<div class="pad"><div class="me-card" style="background:linear-gradient(135deg,#3B4C8C,#5B8DEF)">' +
      '<div style="display:flex;align-items:center;gap:12px">' +
      '<div style="width:52px;height:52px;border-radius:18px;background:rgba(255,255,255,.2);display:grid;place-items:center;font-size:26px">' + esc(st.profile.avatar) + '</div>' +
      '<div><div style="font-size:18px;font-weight:900">' + esc(st.profile.nick) + '</div>' +
      '<div style="font-size:11.5px;opacity:.85;margin-top:2px">已加入 ' + daysSince(st.profile.joined) + ' 天 · 连续打卡 ' + store.streakDays() + ' 天</div></div></div>' +
      '<div class="stats" style="margin-top:16px">' +
      '<div><b>' + weekMinutes + '</b><span>本周分钟</span></div>' +
      '<div><b>' + studyDays + '</b><span>学习天数</span></div>' +
      '<div><b>' + st.wordbook.length + '</b><span>单词本</span></div>' +
      '</div></div></div>' +

      '<div class="cal"><div style="font-weight:900;margin-bottom:10px">最近 7 天</div>' +
      '<div style="display:flex;gap:8px;align-items:flex-end">' + bars + '</div></div>' +

      '<div class="section"><div class="section-head"><div class="section-title">学习进度</div></div>' +
      '<div class="list">' +
      metric('🎬', '少儿真实视频', doneEp + ' / ' + totalEp + ' 集') +
      metric('📚', '教材单元完成', doneUnits + ' / ' + totalUnits + ' 个') +
      metric('📝', '小测平均分', quizScores.length ? avgQuiz + ' 分' : '暂无') +
      metric('✍️', '听写最高分', dictScores.length ? bestDict + ' 分' : '暂无') +
      metric('📕', '待复习错题', mistakeCount + ' 道') +
      '</div></div>' +

      '<div class="tip" style="margin:18px">💡 给家长的建议：' + tip + '</div>';

    if (history.length) {
      html += '<div class="section"><div class="section-head"><div class="section-title">最近学习</div></div><div class="list">' +
        history.map(function (h) {
          return '<div class="row"><div class="ri">' + (h.emoji || '📺') + '</div><div class="rt"><h4>' + esc(h.title) + '</h4>' +
            '<p>' + (h.type === 'ep' ? '视频' : h.type === 'unit' ? '教材单元' : '系列') + ' · ' + timeAgo(h.at) + '</p></div></div>';
        }).join('') + '</div></div>';
    }

    html += '<div class="pad mt16" style="display:grid;gap:10px">' +
      '<button class="btn primary" id="copy">复制周报</button>' +
      '<button class="btn ghost" id="plan">查看学习计划</button></div>' +
      '<div style="height:22px"></div></div>';
    LG.render(html);

    $('#copy').addEventListener('click', function () {
      var text = '【灵豆英语 · 家长周报】\n孩子：' + st.profile.nick + '\n本周学习：' + weekMinutes + ' 分钟 / ' + studyDays + ' 天\n连续打卡：' + store.streakDays() + ' 天\n少儿视频：' + doneEp + '/' + totalEp + ' 集\n教材单元：' + doneUnits + '/' + totalUnits + ' 个\n小测均分：' + (quizScores.length ? avgQuiz : '暂无') + '\n听写最高：' + (dictScores.length ? bestDict : '暂无') + '\n待复习错题：' + mistakeCount + ' 道\n建议：' + tip;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { toast('已复制，可发给家人'); }).catch(function () { toast('复制失败'); });
      } else { toast('当前浏览器不支持复制'); }
    });
    $('#plan').addEventListener('click', function () { go('#/me/plan'); });
  }

  function metric(icon, label, value) {
    return '<div class="row"><div class="ri">' + icon + '</div><div class="rt"><h4>' + label + '</h4></div><div class="rv">' + value + '</div></div>';
  }
  function daysSince(isoStr) {
    if (!isoStr) return 1;
    var d = new Date(isoStr + 'T00:00:00');
    if (isNaN(d.getTime())) return 1;
    return Math.max(1, Math.round((Date.now() - d.getTime()) / 86400000) + 1);
  }
  function timeAgo(ts) {
    var d = Math.floor((Date.now() - (ts || 0)) / 1000);
    if (d < 60) return '刚刚';
    if (d < 3600) return Math.floor(d / 60) + ' 分钟前';
    if (d < 86400) return Math.floor(d / 3600) + ' 小时前';
    return Math.floor(d / 86400) + ' 天前';
  }

  window.LGParent = { view: view };
})();
