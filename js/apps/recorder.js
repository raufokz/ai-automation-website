/* Recorder — screen + camera + mic recording with instant share link and chunked upload (Cap-style). */
(function () {
  'use strict';
  var $ = App.$, $$ = App.$$, esc = App.esc, api = App.api;
  var S = { mode: 'screen_cam', state: 'idle', streams: [], out: null, rec: null, video: null, queue: [], seq: 0, uploading: false, uploaded: 0,
    failed: false, t0: 0, pausedMs: 0, pauseAt: 0, ac: null, dims: [0, 0], list: [], meta: { stt: false, ai: false }, drain: null };
  var QUAL = { 1080: [1920, 1080, 5000000], 720: [1280, 720, 2500000], 480: [854, 480, 1200000] };
  var pv = $('#previewVideo'), cv = $('#camVideo'), canvas = $('#compCanvas');
  var canScreen = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
  var canRec = !!window.MediaRecorder;

  if (!canRec) {
    $('#recSupport').innerHTML = App.setupNote('This browser cannot record video. Use a recent Chrome, Edge or Firefox on a computer.', false);
    $('#startBtn').disabled = true;
  } else if (!canScreen) {
    $('#recSupport').innerHTML = App.setupNote('Screen capture is not available in this browser (common on phones). Camera mode still works.', false);
    S.mode = 'cam';
  }

  /* ── options ────────────────────────────────────────── */
  function setMode(m) {
    if (S.state !== 'idle') return;
    if (m !== 'cam' && !canScreen) { App.toast('Screen capture is not supported in this browser.', true); m = 'cam'; }
    S.mode = m;
    $$('#modeSeg button').forEach(function (b) { b.classList.toggle('active', b.dataset.m === m); });
    $('#camRow').hidden = m === 'screen';
    $('#sysRow').hidden = m === 'cam';
    try { localStorage.setItem('rec_mode', m); } catch (e) {}
  }
  $$('#modeSeg button').forEach(function (b) { b.addEventListener('click', function () { setMode(b.dataset.m); }); });
  try {
    var saved = localStorage.getItem('rec_mode'); if (saved && S.mode !== 'cam') S.mode = saved;
    var q = localStorage.getItem('rec_quality'); if (q) $('#qualSel').value = q;
  } catch (e) { /* ignore */ }
  $('#qualSel').addEventListener('change', function () { try { localStorage.setItem('rec_quality', this.value); } catch (e) {} });
  setMode(S.mode);

  async function refreshDevices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    var devs = await navigator.mediaDevices.enumerateDevices();
    var fill = function (sel, kind, label) {
      var cur = sel.value || localStorage.getItem('rec_' + kind) || '';
      var list = devs.filter(function (d) { return d.kind === kind; });
      sel.innerHTML = '<option value="">Default ' + label + '</option>' + list.filter(function (d) { return d.deviceId && d.deviceId !== 'default'; }).map(function (d, i) {
        return '<option value="' + esc(d.deviceId) + '">' + esc(d.label || label + ' ' + (i + 1)) + '</option>';
      }).join('');
      if (cur && sel.querySelector('option[value="' + CSS.escape(cur) + '"]')) sel.value = cur;
    };
    fill($('#micSel'), 'audioinput', 'microphone');
    fill($('#camSel'), 'videoinput', 'camera');
  }
  ['micSel', 'camSel'].forEach(function (id) {
    $('#' + id).addEventListener('change', function () { try { localStorage.setItem('rec_' + (id === 'micSel' ? 'audioinput' : 'videoinput'), this.value); } catch (e) {} });
  });
  $('#optMic').addEventListener('change', function () { $('#micSel').hidden = !this.checked; });
  refreshDevices().catch(function () {});

  /* ── frame ticks that keep running in background tabs ─ */
  var ticker = null, tickFallback = null;
  function startTicks(fps, fn) {
    try {
      var src = 'var t;onmessage=function(e){clearInterval(t);if(e.data>0)t=setInterval(function(){postMessage(1)},e.data)};';
      ticker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      ticker.onmessage = fn; ticker.postMessage(Math.round(1000 / fps));
    } catch (e) { tickFallback = setInterval(fn, 1000 / fps); }
  }
  function stopTicks() {
    if (ticker) { ticker.postMessage(0); ticker.terminate(); ticker = null; }
    clearInterval(tickFallback); tickFallback = null;
  }

  function pickMime() {
    var list = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4'];
    for (var i = 0; i < list.length; i++) if (MediaRecorder.isTypeSupported(list[i])) return list[i];
    return '';
  }
  function hideOffscreen(el) { el.hidden = false; el.style.cssText = 'position:absolute;width:2px;height:2px;opacity:0;pointer-events:none;left:0;top:0'; }

  /* ── recording ──────────────────────────────────────── */
  async function start() {
    if (S.state !== 'idle' || !canRec) return;
    var useScreen = S.mode !== 'cam', useCam = S.mode !== 'screen', q = QUAL[$('#qualSel').value] || QUAL[720];
    S.state = 'starting'; setButtons();
    var screen = null, cam = null, mic = null;
    try {
      if (useScreen) {
        screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30, max: 30 }, width: { ideal: q[0] }, height: { ideal: q[1] } },
          audio: $('#optSys').checked, selfBrowserSurface: 'exclude', surfaceSwitching: 'include', systemAudio: 'include' });
        S.streams.push(screen);
      }
      if (useCam) {
        var cs = $('#camSel').value;
        cam = await navigator.mediaDevices.getUserMedia({ audio: false, video: { deviceId: cs ? { exact: cs } : undefined,
          width: { ideal: useScreen ? 640 : q[0] }, height: { ideal: useScreen ? 640 : q[1] }, frameRate: { ideal: 30 } } });
        S.streams.push(cam); S.cam = cam;
      }
    } catch (err) {
      releaseCapture(); S.state = 'idle'; setButtons();
      App.toast(err && err.name === 'NotAllowedError' ? 'Permission denied, or the screen picker was cancelled.' : 'Could not start capture: ' + ((err && err.message) || err), true);
      return;
    }
    if ($('#optMic').checked) {
      try {
        var ms = $('#micSel').value;
        mic = await navigator.mediaDevices.getUserMedia({ video: false, audio: { deviceId: ms ? { exact: ms } : undefined, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        S.streams.push(mic);
      } catch (e) { App.toast('Microphone unavailable — recording without it.', true); }
    }
    refreshDevices().catch(function () {});

    /* video: composite screen + round camera bubble on a canvas, or use the single source */
    $('#stagePh').hidden = true;
    var videoTrack, width, height;
    if (screen && cam) {
      pv.srcObject = screen; cv.srcObject = cam;
      await Promise.all([pv.play().catch(function () {}), cv.play().catch(function () {})]);
      var st = screen.getVideoTracks()[0].getSettings();
      width = st.width || pv.videoWidth || q[0]; height = st.height || pv.videoHeight || q[1];
      var scale = Math.min(1, Math.max(q[0], q[1]) / Math.max(width, height));
      width = Math.round(width * scale / 2) * 2; height = Math.round(height * scale / 2) * 2;
      canvas.width = width; canvas.height = height; canvas.hidden = false;
      hideOffscreen(pv); hideOffscreen(cv);
      var ctx = canvas.getContext('2d');
      var draw = function () {
        if (pv.readyState >= 2) ctx.drawImage(pv, 0, 0, width, height);
        var vw = cv.videoWidth, vh = cv.videoHeight;
        if (vw && vh && cam.getVideoTracks()[0].readyState === 'live') {
          var d = Math.round(Math.min(width, height) * 0.24), m = Math.round(Math.min(width, height) * 0.035);
          var x = width - d - m, y = height - d - m, s = Math.min(vw, vh);
          ctx.save(); ctx.beginPath(); ctx.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
          ctx.translate(x + d, y); ctx.scale(-1, 1);
          ctx.drawImage(cv, (vw - s) / 2, (vh - s) / 2, s, s, 0, 0, d, d);
          ctx.restore();
          ctx.beginPath(); ctx.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2); ctx.lineWidth = Math.max(3, d * 0.025); ctx.strokeStyle = '#22d3ee'; ctx.stroke();
        }
      };
      draw(); startTicks(30, draw);
      videoTrack = canvas.captureStream(30).getVideoTracks()[0];
      $('#pipBtn').hidden = false;
    } else if (screen) {
      videoTrack = screen.getVideoTracks()[0];
      pv.srcObject = screen; pv.hidden = false; pv.style.cssText = ''; await pv.play().catch(function () {});
      var s2 = videoTrack.getSettings(); width = s2.width || pv.videoWidth; height = s2.height || pv.videoHeight;
    } else {
      videoTrack = cam.getVideoTracks()[0];
      pv.srcObject = cam; pv.hidden = false; pv.style.cssText = 'transform:scaleX(-1)'; await pv.play().catch(function () {});
      var s3 = videoTrack.getSettings(); width = s3.width || pv.videoWidth; height = s3.height || pv.videoHeight;
    }
    S.dims = [width || 0, height || 0];
    if (screen) screen.getVideoTracks()[0].addEventListener('ended', function () {
      if (S.state === 'recording' || S.state === 'paused') stop(); else if (S.state === 'countdown') cancel(true);
    });

    /* audio: mix microphone and system/tab audio */
    var sources = [mic, screen].filter(function (s) { return s && s.getAudioTracks().length; });
    var audioTracks = [];
    if (sources.length) {
      try {
        S.ac = new (window.AudioContext || window.webkitAudioContext)();
        var dest = S.ac.createMediaStreamDestination();
        sources.forEach(function (s) { S.ac.createMediaStreamSource(new MediaStream(s.getAudioTracks())).connect(dest); });
        audioTracks = dest.stream.getAudioTracks();
      } catch (e) { audioTracks = sources[0].getAudioTracks(); }
    }
    S.out = new MediaStream([videoTrack].concat(audioTracks));

    /* the share link exists before recording starts */
    var mime = pickMime();
    var created = await App.run(null, function () { return api('/api/apps/recorder/videos', { method: 'POST', body: { title: $('#recTitle').value.trim(), mime: mime || 'video/webm' } }); });
    if (!created) { releaseCapture(); resetStage(); S.state = 'idle'; setButtons(); return; }
    S.video = created.video; S.seq = 0; S.queue = []; S.uploaded = 0; S.failed = false;
    showLink(false);

    if ($('#optCount').checked) {
      S.state = 'countdown'; setButtons();
      if (!(await countdown(3))) return;
    }
    try { S.rec = new MediaRecorder(S.out, { mimeType: mime || undefined, videoBitsPerSecond: q[2], audioBitsPerSecond: 128000 }); }
    catch (e) { S.rec = new MediaRecorder(S.out); }
    S.rec.ondataavailable = function (e) { if (e.data && e.data.size && S.video) { S.queue.push(e.data); pump(); } };
    S.rec.onstop = onStopped;
    S.rec.start(2000);
    S.t0 = Date.now(); S.pausedMs = 0; S.state = 'recording'; setButtons(); startHud();
    setTimeout(captureThumb, 1500);
  }

  function countdown(n) {
    return new Promise(function (resolve) {
      var el = $('#countdown'); el.hidden = false; el.textContent = n;
      var iv = setInterval(function () {
        if (S.state !== 'countdown') { clearInterval(iv); el.hidden = true; resolve(false); return; }
        n -= 1;
        if (n <= 0) { clearInterval(iv); el.hidden = true; resolve(true); } else el.textContent = n;
      }, 1000);
    });
  }

  async function pump() {
    if (S.uploading || !S.video) return;
    S.uploading = true;
    var vid = S.video.id;
    while (S.queue.length && S.video && S.video.id === vid) {
      if (S.failed) { S.queue = []; break; }
      var blob = S.queue[0], tries = 0, done = false;
      while (!done) {
        try {
          var r = await api('/api/apps/recorder/videos/' + vid + '/chunk?seq=' + S.seq, { method: 'POST', body: blob });
          S.seq = r.next_seq; S.uploaded += blob.size; done = true;
        } catch (err) {
          if (err.status === 409 && err.data && err.data.next_seq != null && err.data.next_seq > S.seq) { S.seq = err.data.next_seq; done = true; }
          else if (err.status === 409 || err.status === 404 || err.status === 413 || err.status === 401) { S.failed = true; done = true; App.toast(App.describe(err), true); }
          else if (++tries >= 6) { S.failed = true; done = true; App.toast('Upload keeps failing — the recording may be incomplete.', true); }
          else await new Promise(function (res) { setTimeout(res, 1000 * tries); });
        }
      }
      S.queue.shift(); updateHud();
    }
    S.uploading = false;
    if (S.drain && !S.queue.length) { var f = S.drain; S.drain = null; f(); }
  }
  function drained() { return !S.uploading && !S.queue.length ? Promise.resolve() : new Promise(function (r) { S.drain = r; }); }

  function captureThumb() {
    if (!S.video || (S.state !== 'recording' && S.state !== 'paused')) return;
    var src = !canvas.hidden ? canvas : pv;
    var w = src.videoWidth || src.width, h = src.videoHeight || src.height;
    if (!w || !h) return;
    var c = document.createElement('canvas'), sc = Math.min(1, 640 / w);
    c.width = Math.round(w * sc); c.height = Math.round(h * sc);
    var cx = c.getContext('2d');
    if (src === pv && S.mode === 'cam') { cx.translate(c.width, 0); cx.scale(-1, 1); }
    cx.drawImage(src, 0, 0, c.width, c.height);
    var vid = S.video.id;
    c.toBlob(function (b) { if (b) api('/api/apps/recorder/videos/' + vid + '/thumbnail', { method: 'POST', body: b }).catch(function () {}); }, 'image/jpeg', 0.82);
  }

  function stop() {
    if (S.state !== 'recording' && S.state !== 'paused') return;
    if (S.state === 'paused') S.pausedMs += Date.now() - S.pauseAt;
    S.state = 'stopping'; setButtons();
    try { S.rec.stop(); } catch (e) { onStopped(); }
  }
  async function onStopped() {
    var dur = Math.max(0, (Date.now() - S.t0 - S.pausedMs) / 1000);
    stopHud(); releaseCapture();
    $('#hud').hidden = false; $('#hudDot').hidden = true; $('#hudTime').textContent = 'Finishing upload…'; $('#hudUp').textContent = '';
    await drained();
    var vid = S.video.id;
    var r = await App.run(null, function () { return api('/api/apps/recorder/videos/' + vid + '/finalize', { method: 'POST', body: { duration: dur, width: S.dims[0], height: S.dims[1] } }); });
    resetStage();
    S.state = 'idle'; setButtons();
    if (!r) { $('#linkBox').innerHTML = '<div class="notice-strip"><span>The recording could not be finalised.' + (S.failed ? ' Some parts failed to upload.' : '') + '</span></div>'; S.video = null; return; }
    S.video = r.video; showLink(true);
    if (S.failed) App.toast('Saved, but part of the upload failed — the end of the video may be missing.', true);
    App.copy(location.origin + S.video.share_url, 'Recording saved — link copied');
    $('#recTitle').value = '';
    loadLibrary();
  }
  function togglePause() {
    if (S.state === 'recording') { S.rec.pause(); S.pauseAt = Date.now(); S.state = 'paused'; }
    else if (S.state === 'paused') { S.rec.resume(); S.pausedMs += Date.now() - S.pauseAt; S.state = 'recording'; }
    setButtons(); updateHud();
  }
  async function cancel(force) {
    if (S.state === 'idle' || S.state === 'stopping') return;
    if (!force && (S.state === 'recording' || S.state === 'paused') && !(await App.confirm('Discard this recording? The video and its link will be deleted.', 'Discard'))) return;
    var vid = S.video && S.video.id;
    S.state = 'idle';
    if (S.rec) { S.rec.ondataavailable = null; S.rec.onstop = null; try { S.rec.stop(); } catch (e) {} S.rec = null; }
    S.queue = []; S.video = null;
    stopHud(); releaseCapture(); resetStage(); setButtons();
    $('#linkBox').innerHTML = '';
    if (vid) { await drained(); api('/api/apps/recorder/videos/' + vid, { method: 'DELETE' }).catch(function () {}); }
  }
  function releaseCapture() {
    stopTicks();
    S.streams.forEach(function (s) { s.getTracks().forEach(function (t) { t.stop(); }); }); S.streams = []; S.cam = null;
    if (S.out) { S.out.getTracks().forEach(function (t) { t.stop(); }); S.out = null; }
    if (S.ac) { S.ac.close().catch(function () {}); S.ac = null; }
    if (S.pipWin) { try { S.pipWin.close(); } catch (e) {} S.pipWin = null; }
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(function () {});
  }
  function resetStage() {
    [pv, cv].forEach(function (v) { v.srcObject = null; v.hidden = true; v.style.cssText = ''; });
    canvas.hidden = true; $('#stagePh').hidden = false; $('#hud').hidden = true; $('#countdown').hidden = true; $('#pipBtn').hidden = true;
    cv.classList.add('cam-bubble');
  }

  var hudTimer = null;
  function startHud() { $('#hud').hidden = false; $('#hudDot').hidden = false; updateHud(); hudTimer = setInterval(updateHud, 500); }
  function stopHud() { clearInterval(hudTimer); hudTimer = null; }
  function updateHud() {
    if (S.state !== 'recording' && S.state !== 'paused') return;
    var el = (S.state === 'paused' ? S.pauseAt : Date.now()) - S.t0 - S.pausedMs;
    $('#hudTime').textContent = (S.state === 'paused' ? 'Paused · ' : '') + App.duration(el / 1000);
    $('#hudUp').textContent = App.bytes(S.uploaded) + ' uploaded' + (S.queue.length > 1 ? ' · ' + S.queue.length + ' waiting' : '');
    $('#hudDot').style.animationPlayState = S.state === 'paused' ? 'paused' : 'running';
  }
  function setButtons() {
    var st = S.state, live = st === 'recording' || st === 'paused';
    $('#startBtn').hidden = live || st === 'countdown' || st === 'stopping';
    $('#startBtn').disabled = st === 'starting' || !canRec;
    $('#startBtn').classList.toggle('is-loading', st === 'starting');
    $('#pauseBtn').hidden = !live;
    $('#pauseBtn').innerHTML = st === 'paused' ? '<svg class="icon no-move"><use href="#i-play"/></svg> Resume' : '<svg class="icon no-move"><use href="#i-pause"/></svg> Pause';
    $('#stopBtn').hidden = !live && st !== 'stopping';
    $('#stopBtn').disabled = st === 'stopping';
    $('#stopBtn').classList.toggle('is-loading', st === 'stopping');
    $('#cancelBtn').hidden = !(live || st === 'countdown');
    $$('#modeSeg button, #qualSel, #optMic, #micSel, #camSel, #optSys, #optCount').forEach(function (el) { el.disabled = st !== 'idle'; });
  }
  function showLink(done) {
    var url = location.origin + S.video.share_url;
    $('#linkBox').innerHTML = '<div class="panel"><div class="panel-body row" style="flex-wrap:wrap;gap:10px">' +
      '<span class="text-sm">' + (done ? '✅ <b>' + esc(S.video.title) + '</b> is ready to share.' : '🔗 Your link is already live — paste it anywhere. Viewers can watch as soon as you stop.') + '</span>' +
      '<input class="sm" readonly value="' + esc(url) + '" style="flex:1;min-width:220px" /><button class="btn btn-xs btn-soft" id="copyLink">Copy link</button>' +
      (done ? '<a class="btn btn-xs btn-primary" target="_blank" rel="noopener" href="' + esc(S.video.share_url) + '">Open</a>' : '') + '</div></div>';
    $('#copyLink').addEventListener('click', function () { App.copy(url, 'Link copied'); });
  }
  async function openPip() {
    var cam = S.cam;
    if (!cam || cam.getVideoTracks()[0].readyState !== 'live') return;
    try {
      if (window.documentPictureInPicture) {
        var w = await window.documentPictureInPicture.requestWindow({ width: 200, height: 200 });
        w.document.body.style.cssText = 'margin:0;background:#020617;overflow:hidden;display:flex;align-items:center;justify-content:center;height:100vh';
        var v = w.document.createElement('video');
        v.muted = true; v.autoplay = true; v.playsInline = true; v.srcObject = cam;
        v.style.cssText = 'width:96vmin;height:96vmin;object-fit:cover;border-radius:50%;transform:scaleX(-1);border:3px solid #22d3ee';
        w.document.body.appendChild(v); S.pipWin = w;
        w.addEventListener('pagehide', function () { S.pipWin = null; });
      } else if (cv.requestPictureInPicture) {
        cv.style.cssText = ''; cv.classList.remove('cam-bubble'); cv.hidden = false; hideOffscreen(cv);
        await cv.requestPictureInPicture();
      } else App.toast('Picture-in-Picture is not supported in this browser.', true);
    } catch (e) { App.toast('Could not open the self-view window: ' + e.message, true); }
  }

  $('#startBtn').addEventListener('click', start);
  $('#stopBtn').addEventListener('click', stop);
  $('#pauseBtn').addEventListener('click', togglePause);
  $('#cancelBtn').addEventListener('click', function () { cancel(false); });
  $('#pipBtn').addEventListener('click', openPip);
  window.addEventListener('beforeunload', function (ev) { if (S.state !== 'idle' || S.uploading) { ev.preventDefault(); ev.returnValue = ''; } });
  document.addEventListener('keydown', function (ev) {
    if (ev.altKey && ev.shiftKey && ev.code === 'KeyR') { ev.preventDefault(); if (S.state === 'idle') start(); else if (S.state === 'recording' || S.state === 'paused') stop(); }
  });

  /* ── library ────────────────────────────────────────── */
  async function loadLibrary() {
    var d;
    try { d = await api('/api/apps/recorder/videos'); } catch (err) { App.toast(App.describe(err), true); return; }
    S.list = d.videos; S.meta = { stt: d.stt, ai: d.ai };
    renderLibrary();
  }
  function renderLibrary() {
    var q = $('#libSearch').value.trim().toLowerCase();
    var items = S.list.filter(function (v) { return !q || v.title.toLowerCase().indexOf(q) !== -1 || (v.transcript || '').toLowerCase().indexOf(q) !== -1; });
    $('#videoGrid').innerHTML = items.length ? items.map(function (v) {
      return '<div class="video-card" data-vid="' + v.id + '"><a class="thumb" href="' + esc(v.share_url) + '" target="_blank" rel="noopener"' + (v.has_thumb ? ' style="background-image:url(\'' + esc(v.share_url) + '/thumb?v=' + encodeURIComponent(v.updated_at || '') + '\')"' : '') + '>' +
        (v.duration_sec ? '<span class="dur">' + App.duration(v.duration_sec) + '</span>' : '') + '<span class="play"><svg class="icon" style="width:42px;height:42px"><use href="#i-play"/></svg></span></a>' +
        '<div class="body"><strong class="ellipsis" title="' + esc(v.title) + '">' + esc(v.title) + '</strong><small class="text-muted">' + esc(v.owner_name || '') + ' · ' + App.ago(v.created_at) + ' · ' + v.views + ' view' + (v.views === 1 ? '' : 's') +
        (v.comments ? ' · 💬 ' + v.comments : '') + (v.visibility === 'workspace' ? ' · 🔒 workspace' : '') + '</small>' + (v.status === 'recording' ? App.pill('recording', 'uploading / unfinished') : '') +
        '<div class="row" style="gap:6px;margin-top:auto"><button class="btn btn-xs btn-soft" data-act="copy">Copy link</button><button class="btn btn-xs btn-ghost" data-act="open">Details</button><span class="grow"></span>' +
        '<button class="icon-btn sm" data-act="delete" title="Delete"><svg class="icon"><use href="#i-trash"/></svg></button></div></div></div>';
    }).join('') : '<div style="grid-column:1/-1">' + App.empty(q ? 'No matches' : 'No recordings yet', q ? 'Try another search.' : 'Record your first video in the Record tab, or upload one.', 'i-video') + '</div>';
  }
  $('#libSearch').addEventListener('input', App.debounce(renderLibrary, 200));
  $('#videoGrid').addEventListener('click', async function (ev) {
    var b = ev.target.closest('[data-act]'); if (!b) return;
    var v = S.list.find(function (x) { return x.id === Number(b.closest('[data-vid]').dataset.vid); }); if (!v) return;
    if (b.dataset.act === 'copy') App.copy(location.origin + v.share_url, 'Link copied');
    else if (b.dataset.act === 'open') details(v.id);
    else if (b.dataset.act === 'delete') {
      if (!(await App.confirm('Delete “' + v.title + '”? The share link stops working.', 'Delete'))) return;
      if (await App.run(b, function () { return api('/api/apps/recorder/videos/' + v.id, { method: 'DELETE' }); }, 'Deleted')) loadLibrary();
    }
  });

  function fixDuration(video) {
    video.addEventListener('loadedmetadata', function () {
      if (video.duration === Infinity || isNaN(video.duration)) {
        var back = function () { video.removeEventListener('timeupdate', back); video.currentTime = 0; };
        video.addEventListener('timeupdate', back);
        video.currentTime = 1e101;
      }
    }, { once: true });
  }
  async function details(id) {
    var d;
    try { d = await api('/api/apps/recorder/videos/' + id); } catch (err) { App.toast(App.describe(err), true); return; }
    var v = d.video, url = location.origin + v.share_url;
    var html = '<video id="dVideo" controls preload="metadata" playsinline src="' + esc(v.share_url) + '/video" style="width:100%;border-radius:12px;background:#000;max-height:50vh"></video>' +
      '<div class="field-grid mt-3"><div class="field half"><label for="dTitle">Title</label><input id="dTitle" value="' + esc(v.title) + '" maxlength="160" /></div>' +
      '<div class="field half"><label for="dVis">Who can watch</label><select id="dVis"><option value="public"' + (v.visibility === 'public' ? ' selected' : '') + '>Anyone with the link</option><option value="workspace"' + (v.visibility === 'workspace' ? ' selected' : '') + '>Workspace members only</option></select></div></div>' +
      '<div class="row" style="gap:6px;flex-wrap:wrap"><input class="sm" readonly value="' + esc(url) + '" style="flex:1;min-width:200px" /><button type="button" class="btn btn-xs btn-soft" id="dCopy">Copy link</button>' +
      '<button type="button" class="btn btn-xs btn-ghost" id="dRotate">New link</button><a class="btn btn-xs btn-ghost" href="' + esc(v.share_url) + '/video?download=1">⬇ Download</a><button type="button" class="btn btn-xs btn-primary" id="dSave">Save</button></div>' +
      '<p class="text-xs text-muted">' + App.bytes(v.size) + (v.width ? ' · ' + v.width + '×' + v.height : '') + (v.duration_sec ? ' · ' + App.duration(v.duration_sec) : '') + ' · ' + v.views + ' views</p>' +
      '<h4 class="mt-3" style="margin-bottom:6px">AI summary & transcript</h4><div id="dAi">' + aiHtml(v) + '</div>' +
      '<h4 class="mt-3" style="margin-bottom:6px">Comments (' + d.comments.length + ')</h4>' + (d.comments.length ? d.comments.map(function (c) {
        return '<div class="comment"><span class="ts" data-ts="' + c.timestamp_sec + '">' + App.duration(c.timestamp_sec) + '</span><div class="grow"><b>' + esc(c.author_name) + '</b> ' + (c.emoji ? esc(c.emoji) + ' ' : '') + '<span style="white-space:pre-wrap">' + esc(c.body) + '</span><div class="text-xs text-muted">' + App.ago(c.created_at) + '</div></div>' +
          '<button type="button" class="icon-btn sm" data-delc="' + c.id + '" title="Delete comment"><svg class="icon"><use href="#i-trash"/></svg></button></div>';
      }).join('') : '<p class="text-sm text-muted">No comments yet. Viewers can comment on the share page.</p>');
    var prom = App.show(v.title, html, true);
    var player = $('#dVideo'); fixDuration(player);
    $$('#appDialogBody [data-ts]').forEach(function (t) { t.addEventListener('click', function () { player.currentTime = Number(t.dataset.ts); player.play().catch(function () {}); }); });
    $('#dCopy').addEventListener('click', function () { App.copy(url, 'Link copied'); });
    $('#dSave').addEventListener('click', async function (ev) {
      if (await App.run(ev.currentTarget, function () { return api('/api/apps/recorder/videos/' + id, { method: 'PATCH', body: { title: $('#dTitle').value, visibility: $('#dVis').value } }); }, 'Saved')) loadLibrary();
    });
    $('#dRotate').addEventListener('click', async function (ev) {
      App.closeDialog(null);
      if (!(await App.confirm('Create a new link? The old link stops working immediately.', 'New link', false))) { details(id); return; }
      if (await App.run(ev.currentTarget, function () { return api('/api/apps/recorder/videos/' + id, { method: 'PATCH', body: { rotate_link: true } }); }, 'New link created')) { await loadLibrary(); details(id); }
    });
    $$('#appDialogBody [data-delc]').forEach(function (b) {
      b.addEventListener('click', async function () {
        if (await App.run(b, function () { return api('/api/apps/recorder/comments/' + b.dataset.delc, { method: 'DELETE' }); }, 'Comment deleted')) b.closest('.comment').remove();
      });
    });
    wireAi(v);
    await prom;
  }
  function aiHtml(v) {
    if (v.transcript || v.summary) {
      return (v.summary ? '<div class="txt" style="white-space:pre-wrap;font-size:.9rem;border-left:3px solid var(--violet);padding-left:12px">' + esc(v.summary) + '</div>' : '') +
        (v.transcript ? '<details class="mt-2"><summary class="text-sm" style="cursor:pointer">Transcript</summary><div class="text-sm" style="white-space:pre-wrap;max-height:220px;overflow:auto;margin-top:6px">' + esc(v.transcript) + '</div></details>' : '') +
        (!v.summary && S.meta.ai ? '<button type="button" class="btn btn-xs btn-soft mt-2" id="dAiBtn">✨ Summarise</button>' : '');
    }
    if (!S.meta.stt) return '<p class="text-sm text-muted" style="margin:0">Connect a speech-to-text provider (Admin → Integrations) to transcribe recordings and get an AI title, summary and chapters.</p>';
    return '<button type="button" class="btn btn-xs btn-soft" id="dAiBtn">✨ Transcribe & summarise</button> <span class="text-xs text-muted">1 credit per minute (up to 25 MB)</span>';
  }
  function wireAi(v) {
    var b = $('#dAiBtn'); if (!b) return;
    b.addEventListener('click', async function () {
      var r = await App.run(b, function () { return api('/api/apps/recorder/videos/' + v.id + '/ai', { method: 'POST' }); }, 'Done');
      if (!r) return;
      v.transcript = r.transcript; v.summary = r.summary;
      $('#dAi').innerHTML = aiHtml(v); wireAi(v); App.refreshCredits(); loadLibrary();
    });
  }

  $('#uploadVideo').addEventListener('change', function () {
    var f = this.files[0]; this.value = '';
    if (!f) return;
    if (f.size > 500 * 1048576) { App.toast('Videos must be 500 MB or smaller.', true); return; }
    var probe = document.createElement('video'), url = URL.createObjectURL(f), sent = false;
    probe.preload = 'metadata'; probe.muted = true;
    var send = function (dur) {
      if (sent) return; sent = true;
      var fd = new FormData();
      fd.append('file', f); fd.append('title', f.name.replace(/\.[^.]+$/, '').slice(0, 160)); fd.append('duration', String(dur || 0));
      var xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/apps/recorder/upload');
      var bar = function (pct) { $('#uploadProgress').innerHTML = '<div class="panel" style="padding:12px 16px;margin-bottom:14px"><div class="row text-sm"><span class="grow">Uploading ' + esc(f.name) + '</span><span>' + pct + '%</span></div><div class="progress-line mt-2"><span style="width:' + pct + '%"></span></div></div>'; };
      bar(0);
      xhr.upload.onprogress = function (e) { if (e.lengthComputable) bar(Math.round(e.loaded / e.total * 100)); };
      xhr.onload = function () {
        $('#uploadProgress').innerHTML = '';
        var data = {}; try { data = JSON.parse(xhr.responseText); } catch (e) {}
        if (xhr.status >= 300) { App.toast(data.error || 'Upload failed (' + xhr.status + ').', true); URL.revokeObjectURL(url); return; }
        App.toast('Video uploaded');
        thumbFromFile(probe, data.video.id, url);
        loadLibrary();
      };
      xhr.onerror = function () { $('#uploadProgress').innerHTML = ''; App.toast('Upload failed — check your connection.', true); };
      xhr.send(fd);
    };
    probe.onloadedmetadata = function () { send(isFinite(probe.duration) ? probe.duration : 0); };
    probe.onerror = function () { send(0); };
    probe.src = url;
    setTimeout(function () { send(0); }, 5000);
  });
  function thumbFromFile(probe, vid, url) {
    var grab = function () {
      try {
        var w = probe.videoWidth, h = probe.videoHeight; if (!w || !h) return;
        var c = document.createElement('canvas'), sc = Math.min(1, 640 / w); c.width = Math.round(w * sc); c.height = Math.round(h * sc);
        c.getContext('2d').drawImage(probe, 0, 0, c.width, c.height);
        c.toBlob(function (b) { URL.revokeObjectURL(url); if (b) api('/api/apps/recorder/videos/' + vid + '/thumbnail', { method: 'POST', body: b }).then(loadLibrary).catch(function () {}); }, 'image/jpeg', 0.82);
      } catch (e) { /* ignore */ }
    };
    probe.onseeked = grab;
    try { probe.currentTime = Math.min(1, (probe.duration || 2) / 2); } catch (e) { /* ignore */ }
  }

  App.tabs('[data-tabs="rec"]', function (name) { if (name === 'library') loadLibrary(); });
  if (location.hash === '#library') { App.$('[data-tab="library"]').click(); }
  setButtons();
})();
