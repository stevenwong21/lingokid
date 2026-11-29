/* 灵豆英语 · 播放器（真实视频 + 逐句字幕 + 跟读录音） */
(function () {
  'use strict';
  var LG = window.__lg;
  if (!LG) return;

  var esc = LG.esc, store = LG.store, go = LG.go, speak = LG.speak;
  var $ = LG.$, $$ = LG.$$, toast = LG.toast, openSheet = LG.openSheet, closeSheet = LG.closeSheet;
  var sfxOk = LG.sfxOk, sfxBad = LG.sfxBad, haptic = LG.haptic;

  function fmtClock(s) {
    s = Math.max(0, s || 0);
    var m = Math.floor(s / 60), ss = Math.floor(s % 60);
    return m + ':' + (ss < 10 ? '0' : '') + ss;
  }

  function view(epId) {
    var hit = LG.epById(epId);
    if (!hit) { go('#/kids'); return; }
    var s = hit.s, e = hit.e, lines = e.lines || [];
    if (!lines.length) { go('#/kids/series/' + s.id); return; }

    var pr = store.ep(e.id);
    var st = store.get();
    var isVideo = !!e.video;
    var idx = Math.min(pr.pos || 0, lines.length - 1);
    var playing = false, loopOn = false;
    // 真实视频已内置英文旁白音轨，默认不再叠加 TTS（避免双重声音）；插画模式默认朗读
    var autoTts = isVideo ? false : (st.settings.autoTts !== false);
    var subMode = st.settings.subMode || 'both';
    var speeds = [1, 0.75, 1.25, 1.5, 2], spdI = 0;
    var videoEl = null, timer = null, lastIdx = -1;

    store.pushHistory('ep', e.id, e.title, { emoji: s.emoji, series: s.title });

    function dur() {
      if (isVideo && videoEl && isFinite(videoEl.duration) && videoEl.duration > 0) return videoEl.duration;
      return e.duration || (lines[lines.length - 1].t + 3);
    }
    function lineEnd(i) { return i + 1 < lines.length ? lines[i + 1].t : dur(); }
    function idxAt(t) {
      var k = 0;
      for (var i = 0; i < lines.length; i++) if (t >= lines[i].t - 0.08) k = i;
      return k;
    }
    function subHtml() {
      var l = lines[idx] || { en: '', zh: '' };
      var en = esc(l.en).replace(/([A-Za-z][A-Za-z'’-]*)/g, '<span class="tap-word" data-tap="$1">$1</span>');
      var out = '';
      if (subMode === 'both' || subMode === 'en') out += '<span id="sub-en">' + en + '</span>';
      if (subMode === 'both' || subMode === 'zh') out += '<small id="sub-zh">' + esc(l.zh) + '</small>';
      return out || '<span style="opacity:.4;font-size:13px">字幕已关闭</span>';
    }

    var total = dur();
    var ticks = lines.map(function (l) {
      return '<span class="tick" style="left:' + Math.min(100, (l.t / total) * 100) + '%"></span>';
    }).join('');

    var html = '<div class="player">' +
      '<div class="topbar">' +
      '<button class="icon-btn" data-back="#/kids/series/' + esc(s.id) + '">‹</button>' +
      '<div class="topbar-title">' + esc(e.title) + '</div>' +
      '<button class="icon-btn" data-fav="' + esc(s.id) + '">' + (store.isFav('series', s.id) ? '♥' : '♡') + '</button>' +
      '</div>' +
      '<div class="stage' + (isVideo ? ' is-video' : '') + '" id="stage">' +
      (isVideo
        ? '<video id="vid" src="' + esc(e.video) + '"' + (e.poster ? ' poster="' + esc(e.poster) + '"' : '') + ' playsinline webkit-playsinline preload="metadata"></video>' +
          '<div class="bigplay" id="bigplay"><span>▶</span></div>'
        : '<div class="stage-emoji">' + (s.emoji || '📺') + '</div>') +
      '<div class="kicker">' + esc(s.title) + ' · 第 ' + (e.no || 1) + ' 集' + (isVideo ? ' · 真实视频' : '') + '</div>' +
      '<div class="sub" id="sub">' + subHtml() + '</div>' +
      '</div>' +

      '<div class="controls">' +
      '<button class="ctrl" data-prev>⏮</button>' +
      '<button class="ctrl main" data-toggle>▶</button>' +
      '<button class="ctrl" data-next>⏭</button>' +
      '</div>' +

      '<div class="pad mt10" style="display:flex;align-items:center;gap:10px">' +
      '<div class="time" id="t-cur">0:00</div>' +
      '<div class="seek" id="seek"><i id="pbar"></i>' + ticks + '</div>' +
      '<div class="time" id="t-dur">' + fmtClock(total) + '</div>' +
      '</div>' +

      '<div class="tools">' +
      '<button class="tool" data-speed>1.0×</button>' +
      '<button class="tool" data-submode>双语字幕</button>' +
      '<button class="tool" data-loop>单句循环</button>' +
      '<button class="tool ' + (autoTts ? 'on' : '') + '" data-tts>🔈 朗读</button>' +
      (isVideo ? '<button class="tool" data-cache>⬇ 缓存</button>' : '') +
      '<button class="tool" data-fullscreen>全屏</button>' +
      '</div>' +

      '<div class="pad mt16" style="display:flex;gap:10px">' +
      '<button class="btn ghost" data-follow style="background:rgba(255,255,255,.08);color:#fff;border:0">🎙 跟读</button>' +
      '<button class="btn ghost" data-done style="background:' + (pr.done ? 'rgba(63,196,107,.25)' : 'rgba(255,255,255,.08)') + ';color:#fff;border:0">' + (pr.done ? '✓ 已学完' : '完成本集') + '</button>' +
      '</div>' +

      '<div class="subs" id="subs">' + lines.map(function (l, i) {
        return '<button class="sub-row ' + (i === idx ? 'on' : '') + '" data-line="' + i + '">' +
          '<span class="t">' + fmtClock(l.t) + '</span>' +
          '<span style="flex:1"><span class="s-en">' + esc(l.en) + '</span>' +
          (subMode === 'zh' || subMode === 'off' ? '' : '<span class="s-zh">' + esc(l.zh) + '</span>') + '</span></button>';
      }).join('') + '</div>';

    if ((e.words || []).length) {
      html += '<div class="section"><div class="section-head"><div class="section-title" style="color:#fff;font-size:15px">本集生词</div></div>' +
        '<div style="display:flex;gap:10px;overflow-x:auto;padding:0 16px 8px">' + e.words.map(function (w) {
          return '<button data-word="' + esc(w.w) + '" style="flex:none;background:rgba(255,255,255,.1);color:#fff;border-radius:14px;padding:10px 14px;text-align:left">' +
            '<div style="font-size:14px;font-weight:800">' + esc(w.w) + '</div><div style="font-size:10.5px;opacity:.65">' + esc(w.zh) + '</div></button>';
        }).join('') + '</div></div>';
    }

    var eps = s.episodes || [];
    var pos = eps.map(function (x) { return x.id; }).indexOf(e.id);
    if (pos >= 0 && pos < eps.length - 1) {
      html += '<div class="pad mt10" style="padding-bottom:8px"><button class="btn" data-next-ep="' + esc(eps[pos + 1].id) + '" style="background:rgba(255,255,255,.1);color:#fff">下一集：' + esc(eps[pos + 1].title) + ' →</button></div>';
    }
    if (e.credit) {
      html += '<div style="padding:0 18px 10px;font-size:10px;opacity:.35;text-align:center">' + esc(e.credit) + '</div>';
    }
    html += '</div>';

    LG.render(html);

    /* ---------------- 元素引用 ---------------- */
    videoEl = document.getElementById('vid');
    var btnToggle = document.querySelector('[data-toggle]');
    var bigplay = document.getElementById('bigplay');
    var pbar = document.getElementById('pbar');
    var tCur = document.getElementById('t-cur');
    var seek = document.getElementById('seek');
    var subsBox = document.getElementById('subs');

    function paintSubs() {
      var sub = document.getElementById('sub');
      if (sub) sub.innerHTML = subHtml();
    }
    function paintRows() {
      $$('.sub-row').forEach(function (r, i) { r.className = 'sub-row' + (i === idx ? ' on' : ''); });
      var active = document.querySelector('.sub-row.on');
      if (active && subsBox) {
        var top = active.offsetTop - subsBox.clientHeight / 2 + active.clientHeight / 2;
        subsBox.scrollTo({ top: top, behavior: 'smooth' });
      }
    }
    function paintProgress(t) {
      var d = dur();
      if (pbar) pbar.style.width = Math.min(100, Math.max(0, (t / d) * 100)) + '%';
      if (tCur) tCur.textContent = fmtClock(t);
      var td = document.getElementById('t-dur');
      if (td) td.textContent = fmtClock(d);
    }
    function setPlayingUI() {
      if (btnToggle) btnToggle.textContent = playing ? '⏸' : '▶';
      if (bigplay) bigplay.style.display = playing ? 'none' : 'grid';
    }

    /* ---------------- 播放控制 ---------------- */
    function speakLine() {
      if (!autoTts) return;
      var l = lines[idx];
      if (l) speak(l.en, { rate: 0.9 });
    }
    function setIdx(i, seekTo) {
      i = Math.max(0, Math.min(lines.length - 1, i));
      var changed = i !== idx;
      idx = i;
      if (changed) {
        pr.pos = idx; pr.at = Date.now(); store.save();
        paintSubs(); paintRows();
        if (playing) speakLine();
      }
      if (seekTo) {
        if (isVideo && videoEl) {
          try { videoEl.currentTime = lines[idx].t + 0.01; } catch (e) {}
        } else {
          paintProgress(lines[idx].t);
        }
      }
    }
    function play() {
      if (isVideo && videoEl) {
        videoEl.playbackRate = speeds[spdI];
        var p = videoEl.play();
        if (p && p.catch) p.catch(function () { toast('视频暂时无法播放'); });
      } else {
        playing = true;
        speakLine();
        clearInterval(timer);
        timer = setInterval(function () {
          if (idx >= lines.length - 1) { stop(); markDone(); return; }
          setIdx(idx + 1, false);
          paintProgress(lines[idx].t);
        }, 2600);
        setPlayingUI();
      }
    }
    function stop() {
      playing = false;
      clearInterval(timer); timer = null;
      if (isVideo && videoEl) { try { videoEl.pause(); } catch (e) {} }
      if (window.speechSynthesis) speechSynthesis.cancel();
      setPlayingUI();
    }
    function toggle() { playing ? stop() : play(); }

    if (isVideo && videoEl) {
      videoEl.addEventListener('play', function () { playing = true; setPlayingUI(); speakLine(); });
      videoEl.addEventListener('pause', function () { playing = false; setPlayingUI(); });
      videoEl.addEventListener('ended', function () { playing = false; setPlayingUI(); markDone(); });
      videoEl.addEventListener('loadedmetadata', function () { paintProgress(0); });
      videoEl.addEventListener('timeupdate', function () {
        var t = videoEl.currentTime;
        paintProgress(t);
        var cur = idx;
        if (loopOn && t >= lineEnd(cur) - 0.05) {
          try { videoEl.currentTime = lines[cur].t; } catch (e) {}
          return;
        }
        var ni = idxAt(t);
        if (ni !== idx) setIdx(ni, false);
      });
      videoEl.addEventListener('click', toggle);
    }
    if (bigplay) bigplay.addEventListener('click', toggle);
    var stage = document.getElementById('stage');
    if (stage && !isVideo) stage.addEventListener('click', function (ev) {
      // 点单词弹释义时不要顺带暂停/播放
      if (ev.target.closest && ev.target.closest('[data-tap]')) return;
      toggle();
    });

    /* ---------------- 工具条 ---------------- */
    document.querySelector('[data-speed]').addEventListener('click', function () {
      spdI = (spdI + 1) % speeds.length;
      this.textContent = speeds[spdI].toFixed(speeds[spdI] % 1 === 0 ? 1 : 2) + '×';
      if (isVideo && videoEl) videoEl.playbackRate = speeds[spdI];
      toast('播放速度 ' + speeds[spdI] + '×');
    });
    var subNames = { both: '双语字幕', en: '仅英文', zh: '仅中文', off: '字幕关闭' };
    document.querySelector('[data-submode]').addEventListener('click', function () {
      var order = ['both', 'en', 'zh', 'off'];
      subMode = order[(order.indexOf(subMode) + 1) % order.length];
      this.textContent = subNames[subMode];
      paintSubs();
      $$('.s-zh').forEach(function (el) { el.style.display = (subMode === 'zh' || subMode === 'off') ? 'none' : ''; });
    });
    document.querySelector('[data-loop]').addEventListener('click', function () {
      loopOn = !loopOn;
      this.className = 'tool' + (loopOn ? ' on' : '');
      if (loopOn && !isVideo) { this.className += ''; }
      toast(loopOn ? '单句循环已开启' : '单句循环已关闭');
    });
    document.querySelector('[data-tts]').addEventListener('click', function () {
      autoTts = !autoTts;
      st.settings.autoTts = autoTts; store.save();
      this.className = 'tool' + (autoTts ? ' on' : '');
      if (!autoTts && window.speechSynthesis) speechSynthesis.cancel();
    });
    document.querySelector('[data-fullscreen]').addEventListener('click', function () {
      var el = document.getElementById('stage');
      if (!el) return;
      if (document.fullscreenElement) { document.exitFullscreen(); return; }
      if (el.requestFullscreen) el.requestFullscreen().catch(function () {});
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      else toast('当前浏览器不支持全屏');
    });

    var cacheBtn = document.querySelector('[data-cache]');
    if (cacheBtn) cacheBtn.addEventListener('click', function () {
      if (!window.LGDownloads) { toast('当前环境不支持离线缓存'); return; }
      var btn = this;
      btn.textContent = '缓存中…';
      var urls = [e.video, e.poster].filter(Boolean);
      window.LGDownloads.cache(urls).then(function () {
        btn.textContent = '✓ 已缓存';
        toast('已缓存，可离线观看');
      }).catch(function () {
        btn.textContent = '⬇ 缓存';
        toast('缓存失败（需要 HTTPS 或 localhost）');
      });
    });

    document.querySelector('[data-prev]').addEventListener('click', function () {
      stop(); setIdx(idx - 1, true);
    });
    document.querySelector('[data-next]').addEventListener('click', function () {
      stop(); setIdx(idx + 1, true);
    });
    document.querySelector('[data-toggle]').addEventListener('click', toggle);

    document.querySelector('[data-done]').addEventListener('click', markDone);
    document.querySelector('[data-follow]').addEventListener('click', function () {
      follow(lines[idx] ? lines[idx].en : '');
    });
    document.querySelector('[data-fav]').addEventListener('click', function () {
      var added = store.toggleFav('series', s.id, s.title, { emoji: s.emoji });
      this.textContent = added ? '♥' : '♡';
      toast(added ? '已收藏' : '已取消收藏');
    });
    var nextEp = document.querySelector('[data-next-ep]');
    if (nextEp) nextEp.addEventListener('click', function () { go('#/play/' + this.getAttribute('data-next-ep')); });

    /* 进度条点击跳转 */
    if (seek) {
      seek.addEventListener('click', function (ev) {
        var r = seek.getBoundingClientRect();
        var p = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
        var t = p * dur();
        if (isVideo && videoEl) { videoEl.currentTime = t; }
        else { var ni = idxAt(t); stop(); setIdx(ni, true); }
      });
    }

    /* 字幕行点击 */
    $$('.sub-row').forEach(function (row) {
      row.addEventListener('click', function () {
        var i = parseInt(this.getAttribute('data-line'), 10) || 0;
        setIdx(i, true);
        if (!playing) { playing = true; play(); }
      });
    });

    /* 点词 */
    document.getElementById('stage').addEventListener('click', function (ev) {
      var t = ev.target.closest ? ev.target.closest('[data-tap]') : null;
      if (!t) return;
      ev.stopPropagation();
      var w = t.getAttribute('data-tap');
      var found = (e.words || []).filter(function (x) { return x.w.toLowerCase() === w.toLowerCase(); })[0];
      LG.wordSheet(found || { w: w, ipa: '', zh: '文中单词' }, s.title);
    });
    $$('[data-word]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var name = this.getAttribute('data-word');
        var found = (e.words || []).filter(function (x) { return x.w === name; })[0];
        if (found) LG.wordSheet(found, s.title);
      });
    });

    function markDone() {
      pr.done = true; pr.pos = lines.length - 1; pr.at = Date.now(); store.save();
      store.addMinutes(3); store.markDay(); sfxOk();
      toast('完成啦！+3 分钟学习时长');
      var b = document.querySelector('[data-done]');
      if (b) { b.textContent = '✓ 已学完'; b.style.background = 'rgba(63,196,107,.25)'; }
    }

    paintProgress(isVideo ? 0 : lines[idx].t);
    paintRows();
    setPlayingUI();

    window.__playerStop = function () {
      stop();
      if (timer) { clearInterval(timer); timer = null; }
    };
  }

  /* ---------------- 跟读：录音 + 回放 + 识别评分 ---------------- */
  function follow(text) {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    var canRec = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
    var html = '<h3>跟读练习</h3>' +
      '<div class="eg" style="margin-top:12px">' + esc(text) + '</div>' +
      '<div class="sheet-actions"><button class="btn primary" data-listen>🔊 听原音</button>' +
      (canRec ? '<button class="btn" data-rec>🎙 录音</button>' : '') + '</div>' +
      (canRec ? '<div id="rec-state" style="font-size:12px;color:var(--muted);margin-top:12px;text-align:center">点「录音」跟读一遍，再回放对比自己的发音</div>' +
        '<audio id="myrec" controls style="width:100%;margin-top:12px;display:none"></audio>' : '') +
      (SR ? '<div class="mt16"><button class="btn ghost" data-score style="width:100%">🎯 语音识别评分</button><div id="score-box" style="margin-top:10px;font-size:13px;text-align:center"></div></div>' : '') +
      '<div class="sheet-actions mt16"><button class="btn" data-close>关闭</button></div>';
    openSheet(html);
    LG.on(sheetRoot(), '[data-close]', 'click', closeSheet);
    LG.on(sheetRoot(), '[data-listen]', 'click', function () { speak(text, { rate: 0.8 }); });

    var recorder = null, chunks = [], stream = null, started = 0;
    if (canRec) {
      LG.on(sheetRoot(), '[data-rec]', 'click', function () {
        var btn = this;
        if (recorder && recorder.state === 'recording') { recorder.stop(); return; }
        navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
          stream = s; chunks = [];
          recorder = new MediaRecorder(s);
          recorder.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
          recorder.onstop = function () {
            var blob = new Blob(chunks, { type: chunks[0] && chunks[0].type || 'audio/webm' });
            var url = URL.createObjectURL(blob);
            var audio = document.getElementById('myrec');
            if (audio) { audio.src = url; audio.style.display = 'block'; audio.play().catch(function () {}); }
            if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
            btn.textContent = '🎙 录音';
            var st = document.getElementById('rec-state');
            if (st) st.textContent = '录好了，听听自己和原音像不像？';
          };
          recorder.start();
          started = Date.now();
          btn.textContent = '⏹ 停止（录音中）';
          var st = document.getElementById('rec-state');
          if (st) st.textContent = '正在录音…请大声读出来';
          setTimeout(function () {
            if (recorder && recorder.state === 'recording') recorder.stop();
          }, 8000);
        }).catch(function () {
          toast('无法访问麦克风（需要 HTTPS 或 localhost 授权）');
        });
      });
    }

    if (SR) {
      LG.on(sheetRoot(), '[data-score]', 'click', function () {
        var box = document.getElementById('score-box');
        if (box) box.textContent = '正在听…';
        var rec = new SR();
        rec.lang = store.get().settings.accent;
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        rec.onresult = function (ev) {
          var said = ev.results[0][0].transcript;
          var score = similarity(text, said);
          if (box) box.innerHTML = '识别到：<b>' + esc(said) + '</b><br>相似度 <b style="color:' + (score >= 75 ? '#1E8E3E' : '#C2410C') + '">' + score + '</b> 分 ' + (score >= 75 ? '🎉 很棒！' : '再试一次');
          if (score >= 75) { sfxOk(); store.addMinutes(1); } else sfxBad();
        };
        rec.onerror = function () { if (box) box.textContent = '没有听清，请再试一次'; };
        try { rec.start(); } catch (e) { if (box) box.textContent = '语音识别启动失败'; }
      });
    }
  }

  function sheetRoot() { return document.getElementById('sheet-root'); }

  function similarity(a, b) {
    a = String(a).toLowerCase().replace(/[^a-z ]/g, '').trim();
    b = String(b).toLowerCase().replace(/[^a-z ]/g, '').trim();
    if (!a) return 0;
    var aw = a.split(/\s+/), bw = b.split(/\s+/);
    var hit = aw.filter(function (w) { return bw.indexOf(w) >= 0; }).length;
    return Math.round(hit / aw.length * 100);
  }

  window.LGPlayer = { view: view, follow: follow };
})();
