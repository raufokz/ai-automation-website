/* Dictation — live browser speech recognition or Whisper transcription, AI clean-up, dictionary. */
(function () {
  'use strict';
  var $ = App.$, esc = App.esc, api = App.api;
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var S = { st: null, mode: 'live', recording: false, finals: '', interim: '', base: '', t0: 0, recog: null, mr: null, chunks: [], stream: null, analyser: null, raf: null, list: [] };
  var LANGS = [['', 'Auto / browser default'], ['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['en-IN', 'English (India)'], ['hi-IN', 'Hindi'], ['bn-IN', 'Bengali'], ['mr-IN', 'Marathi'],
    ['ta-IN', 'Tamil'], ['te-IN', 'Telugu'], ['gu-IN', 'Gujarati'], ['ur-PK', 'Urdu'], ['es-ES', 'Spanish'], ['fr-FR', 'French'], ['de-DE', 'German'], ['pt-BR', 'Portuguese'],
    ['it-IT', 'Italian'], ['ru-RU', 'Russian'], ['ja-JP', 'Japanese'], ['ko-KR', 'Korean'], ['zh-CN', 'Chinese'], ['ar-SA', 'Arabic']];
  var live = $('#liveText');

  $('#langSel').innerHTML = LANGS.map(function (l) { return '<option value="' + l[0] + '">' + l[1] + '</option>'; }).join('');
  try {
    $('#langSel').value = localStorage.getItem('dict_lang') || '';
    ['optCopy', 'optKeep', 'optAutoSave'].forEach(function (k) { var v = localStorage.getItem('dict_' + k); if (v != null) $('#' + k).checked = v === '1'; });
    if (localStorage.getItem('dict_mode')) S.mode = localStorage.getItem('dict_mode');
  } catch (e) { /* ignore */ }
  $('#langSel').addEventListener('change', function () { try { localStorage.setItem('dict_lang', this.value); } catch (e) {} });
  ['optCopy', 'optKeep', 'optAutoSave'].forEach(function (k) { $('#' + k).addEventListener('change', function () { try { localStorage.setItem('dict_' + k, this.checked ? '1' : '0'); } catch (e) {} }); });

  async function loadState() {
    S.st = await api('/api/apps/dictation/state');
    var st = S.st;
    $('#dictStats').innerHTML = [['Transcripts', st.stats.transcripts], ['Minutes', st.stats.minutes], ['Words', Number(st.stats.words).toLocaleString()]].map(function (m) {
      return '<div class="metric" style="padding:10px 16px"><span>' + m[0] + '</span><strong style="font-size:1.15rem">' + m[1] + '</strong></div>';
    }).join('');
    $('#sttInfo').innerHTML = st.stt.configured ? 'Whisper provider: <b>' + esc(st.stt.source) + '</b> · model <span class="mono">' + esc(st.stt.model) + '</span>' : 'Whisper is not configured yet, so only Live mode works.';
    $('#dictList').innerHTML = st.dictionary.length ? st.dictionary.map(function (w) {
      return '<span class="label-chip">' + esc(w.word) + ' <button type="button" data-delword="' + w.id + '" title="Remove" style="border:0;background:none;color:inherit;cursor:pointer;padding:0 0 0 4px">×</button></span>';
    }).join('') : '<span class="text-sm text-muted">No words yet.</span>';
    $('#cleanBtn').disabled = !st.ai;
    $('#cleanBtn').title = st.ai ? '' : 'AI clean-up needs an OpenAI-compatible key (Admin → Integrations).';
    setMode(S.mode, true);
  }
  function renderSetup() {
    var html = '';
    if (S.mode === 'whisper' && !S.st.stt.configured) html = App.setupNote('Whisper mode needs a speech-to-text provider: an OpenAI key, or a local Whisper server URL (for example faster-whisper-server at <span class="mono">http://127.0.0.1:8000/v1</span>). Configure it in');
    else if (S.mode === 'live' && !SR) html = App.setupNote('This browser has no built-in speech recognition. Use Chrome or Edge, or switch to Whisper mode.', false);
    $('#dictSetup').innerHTML = html;
  }
  function setMode(m, quiet) {
    if (S.recording) { App.toast('Stop the current recording first.', true); return; }
    S.mode = m;
    try { localStorage.setItem('dict_mode', m); } catch (e) {}
    App.$$('#modeSeg button').forEach(function (b) { b.classList.toggle('active', b.dataset.m === m); });
    renderSetup();
    if (!quiet) $('#micStatus').textContent = m === 'live' ? 'Live mode: words appear while you speak.' : 'Whisper mode: speak, then stop to transcribe.';
  }
  App.$$('#modeSeg button').forEach(function (b) { b.addEventListener('click', function () { setMode(b.dataset.m); }); });

  /* ── level meter ────────────────────────────────────── */
  var canvas = $('#meter'), cx = canvas.getContext('2d');
  function drawIdle() {
    cx.clearRect(0, 0, canvas.width, canvas.height);
    cx.fillStyle = 'rgba(148,163,184,.25)';
    for (var i = 0; i < 52; i++) cx.fillRect(i * 10 + 2, canvas.height / 2 - 2, 6, 4);
  }
  function drawLive() {
    if (!S.analyser) return;
    var data = new Uint8Array(S.analyser.frequencyBinCount);
    S.analyser.getByteFrequencyData(data);
    cx.clearRect(0, 0, canvas.width, canvas.height);
    var bars = 52, step = Math.floor(data.length / bars);
    for (var i = 0; i < bars; i++) {
      var v = data[i * step] / 255, h = Math.max(4, v * canvas.height * 0.95);
      var g = cx.createLinearGradient(0, 0, 0, canvas.height); g.addColorStop(0, '#22d3ee'); g.addColorStop(1, '#8b5cf6');
      cx.fillStyle = g; cx.fillRect(i * 10 + 2, (canvas.height - h) / 2, 6, h);
    }
    S.raf = requestAnimationFrame(drawLive);
  }
  drawIdle();
  async function openMic() {
    S.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    try {
      var ac = new (window.AudioContext || window.webkitAudioContext)();
      var src = ac.createMediaStreamSource(S.stream); S.analyser = ac.createAnalyser(); S.analyser.fftSize = 256;
      src.connect(S.analyser); S.ac = ac; drawLive();
    } catch (e) { /* meter is optional */ }
  }
  function closeMic() {
    cancelAnimationFrame(S.raf); S.analyser = null;
    if (S.ac) { S.ac.close().catch(function () {}); S.ac = null; }
    if (S.stream) { S.stream.getTracks().forEach(function (t) { t.stop(); }); S.stream = null; }
    drawIdle();
  }

  /* ── recording ──────────────────────────────────────── */
  function liveRender() {
    live.innerHTML = esc(S.base + S.finals) + (S.interim ? '<span class="interim">' + esc(S.interim) + '</span>' : '');
    live.scrollTop = live.scrollHeight;
  }
  function joinText(a, b) { if (!a) return b; if (!b) return a; return /\s$/.test(a) ? a + b : a + ' ' + b; }
  async function start() {
    if (S.recording) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { App.toast('Microphone access is not available in this browser.', true); return; }
    if (S.mode === 'live' && !SR) { App.toast('Live mode is not supported here — switching to Whisper.', true); setMode('whisper'); return; }
    if (S.mode === 'whisper' && !S.st.stt.configured) { App.toast('Whisper is not configured. Use Live mode or ask an admin to connect a provider.', true); return; }
    try { await openMic(); } catch (e) { App.toast('Microphone permission was denied.', true); return; }
    S.recording = true; S.t0 = Date.now(); S.finals = ''; S.interim = '';
    S.base = live.innerText.trim() ? live.innerText.replace(/\s*$/, '') + '\n' : '';
    $('#micBtn').classList.add('rec'); $('#micBtn').setAttribute('aria-label', 'Stop dictation');
    live.contentEditable = 'false';
    S.timer = setInterval(function () { $('#micStatus').textContent = (S.mode === 'live' ? 'Listening… ' : 'Recording for Whisper… ') + App.duration((Date.now() - S.t0) / 1000) + ' · press again to stop'; }, 400);
    if (S.mode === 'live') startRecognition(); else startRecorder();
  }
  function startRecognition() {
    var r = new SR();
    r.continuous = true; r.interimResults = true;
    r.lang = $('#langSel').value || navigator.language || 'en-US';
    r.onresult = function (ev) {
      var interim = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var t = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) S.finals = joinText(S.finals, t.trim()); else interim += t;
      }
      S.interim = interim; liveRender();
    };
    r.onerror = function (ev) {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') { App.toast('Speech recognition was blocked by the browser.', true); stop(); }
      else if (ev.error === 'network') { App.toast('The browser speech service is unreachable (it needs internet). Try Whisper mode.', true); stop(); }
    };
    r.onend = function () { if (S.recording && S.mode === 'live') { try { r.start(); } catch (e) { /* already started */ } } };
    S.recog = r;
    try { r.start(); } catch (e) { App.toast('Could not start speech recognition.', true); stop(); }
  }
  function startRecorder() {
    var mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find(function (m) { return window.MediaRecorder && MediaRecorder.isTypeSupported(m); }) || '';
    S.chunks = [];
    S.mr = new MediaRecorder(S.stream, mime ? { mimeType: mime } : undefined);
    S.mr.ondataavailable = function (e) { if (e.data.size) S.chunks.push(e.data); };
    S.mr.start(1000);
  }
  async function stop() {
    if (!S.recording) return;
    S.recording = false;
    clearInterval(S.timer);
    $('#micBtn').classList.remove('rec'); $('#micBtn').setAttribute('aria-label', 'Start dictation');
    var dur = (Date.now() - S.t0) / 1000;
    if (S.mode === 'live') {
      if (S.recog) { S.recog.onend = null; try { S.recog.stop(); } catch (e) {} S.recog = null; }
      if (S.interim) S.finals = joinText(S.finals, S.interim.trim());
      S.interim = ''; liveRender(); closeMic();
      live.contentEditable = 'true';
      var said = S.finals.trim();
      $('#micStatus').textContent = said ? 'Done — ' + said.split(/\s+/).length + ' words in ' + App.duration(dur) + '.' : 'Nothing was recognised. Check the language and your microphone.';
      if (said) await afterText(said, function () {
        return $('#optAutoSave').checked ? api('/api/apps/dictation/transcripts', { method: 'POST', body: { text: said, language: $('#langSel').value || navigator.language, duration: dur } }) : null;
      });
    } else {
      var mr = S.mr;
      await new Promise(function (resolve) { mr.onstop = resolve; mr.stop(); });
      closeMic();
      var type = (mr.mimeType || 'audio/webm').split(';')[0];
      var blob = new Blob(S.chunks, { type: type });
      await transcribe(blob, type.indexOf('mp4') !== -1 ? 'dictation.m4a' : type.indexOf('ogg') !== -1 ? 'dictation.ogg' : 'dictation.webm', dur, 'mic');
    }
  }
  async function transcribe(blob, name, dur, source) {
    if (blob.size > 25 * 1048576) { App.toast('Audio is larger than 25 MB — split it into shorter parts.', true); live.contentEditable = 'true'; return; }
    $('#micStatus').innerHTML = '<span class="row" style="justify-content:center"><span class="spinner" style="width:16px;height:16px;border-width:2px"></span> Transcribing ' + App.duration(dur) + ' of audio…</span>';
    var fd = new FormData();
    fd.append('file', blob, name); fd.append('language', ($('#langSel').value || '').split('-')[0]);
    fd.append('duration', String(Math.round(dur))); fd.append('source', source); fd.append('keep_audio', $('#optKeep').checked ? '1' : '0');
    try {
      var r = await api('/api/apps/dictation/transcribe', { method: 'POST', body: fd });
      live.contentEditable = 'true';
      if (!r.text) { $('#micStatus').textContent = 'No speech was detected.'; loadHistory(); return; }
      S.base = live.innerText.trim() ? live.innerText.replace(/\s*$/, '') + '\n' : '';
      S.finals = r.text; liveRender();
      $('#micStatus').textContent = 'Transcribed ' + r.text.split(/\s+/).length + ' words.';
      await afterText(r.text, null);
      App.refreshCredits();
    } catch (err) {
      live.contentEditable = 'true';
      $('#micStatus').textContent = 'Transcription failed.';
      App.toast(App.describe(err), true);
    }
  }
  async function afterText(text, saver) {
    if ($('#optCopy').checked) App.copy(text, 'Copied to clipboard');
    if (saver) { try { await saver(); } catch (err) { App.toast(App.describe(err), true); } }
    loadHistory(); loadStateQuiet();
  }
  function loadStateQuiet() { loadState().catch(function () {}); }

  $('#micBtn').addEventListener('click', function () { if (S.recording) stop(); else start(); });
  document.addEventListener('keydown', function (ev) {
    if (ev.code === 'Space' && ev.shiftKey && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); if (S.recording) stop(); else start(); }
  });
  $('#uploadAudio').addEventListener('change', function () {
    var f = this.files[0]; this.value = '';
    if (!f) return;
    if (!S.st.stt.configured) { App.toast('Uploading audio needs Whisper (speech-to-text) to be configured.', true); return; }
    var a = new Audio(), done = false, url = URL.createObjectURL(f);
    var go = function (d) { if (done) return; done = true; URL.revokeObjectURL(url); live.contentEditable = 'false'; transcribe(f, f.name, d || 0, 'upload'); };
    a.preload = 'metadata'; a.onloadedmetadata = function () { go(isFinite(a.duration) ? a.duration : 0); }; a.onerror = function () { go(0); };
    a.src = url; setTimeout(function () { go(0); }, 4000);
  });

  /* ── text actions ───────────────────────────────────── */
  function boxText() { return live.innerText.trim(); }
  $('#copyBtn').addEventListener('click', function () { var t = boxText(); if (t) App.copy(t); else App.toast('Nothing to copy.', true); });
  $('#clearBtn').addEventListener('click', function () { if (S.recording) return; live.innerHTML = ''; S.base = S.finals = ''; });
  $('#saveBtn').addEventListener('click', async function (ev) {
    var t = boxText(); if (!t) { App.toast('Nothing to save.', true); return; }
    if (await App.run(ev.currentTarget, function () { return api('/api/apps/dictation/transcripts', { method: 'POST', body: { text: t, language: $('#langSel').value } }); }, 'Saved to history')) { loadHistory(); loadStateQuiet(); }
  });
  async function cleanup(text, id, btn) {
    var mode = $('#cleanMode').value, body = { mode: mode, text: text };
    if (id) body.id = id;
    if (mode === 'custom') {
      var v = await App.form('Custom instruction', [{ name: 'instruction', label: 'What should the AI do with the text?', type: 'textarea', rows: 3, required: true, placeholder: 'Turn this into a LinkedIn post with three short paragraphs.' }], 'Apply');
      if (!v) return null; body.instruction = v.instruction;
    }
    var r = await App.run(btn, function () { return api('/api/apps/dictation/cleanup', { method: 'POST', body: body }); });
    if (r) App.refreshCredits();
    return r;
  }
  $('#cleanBtn').addEventListener('click', async function (ev) {
    var t = boxText(); if (!t) { App.toast('Dictate or type something first.', true); return; }
    var r = await cleanup(t, 0, ev.currentTarget); if (!r) return;
    var choice = await App.dialog('Result', '<div style="white-space:pre-wrap;max-height:55vh;overflow:auto;font-size:.92rem">' + esc(r.text) + '</div>',
      [{ label: 'Close', value: null }, { label: 'Copy', value: 'copy' }, { label: 'Replace text', value: 'replace', cls: 'btn-primary' }], true);
    if (choice === 'copy') App.copy(r.text);
    if (choice === 'replace') { live.textContent = r.text; S.base = ''; S.finals = ''; }
  });

  /* ── dictionary ─────────────────────────────────────── */
  $('#dictForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var w = $('#dictWord').value.trim(); if (!w) return;
    var r = await App.run(null, function () { return api('/api/apps/dictation/dictionary', { method: 'POST', body: { word: w } }); });
    if (r) { $('#dictWord').value = ''; App.toast(r.added ? 'Added ' + r.added + ' word' + (r.added === 1 ? '' : 's') : 'Already in your dictionary'); loadStateQuiet(); }
  });
  $('#dictList').addEventListener('click', async function (ev) {
    var b = ev.target.closest('[data-delword]'); if (!b) return;
    if (await App.run(null, function () { return api('/api/apps/dictation/dictionary/' + b.dataset.delword, { method: 'DELETE' }); })) loadStateQuiet();
  });

  /* ── history ────────────────────────────────────────── */
  async function loadHistory() {
    var q = $('#trSearch').value.trim(), d;
    try { d = await api('/api/apps/dictation/transcripts' + (q ? '?q=' + encodeURIComponent(q) : '')); } catch (err) { return; }
    S.list = d.transcripts;
    $('#trList').innerHTML = S.list.length ? S.list.map(function (t) {
      return '<div class="tr-item" data-id="' + t.id + '"><div class="row text-xs text-muted"><span>' + App.fmtDate(t.created_at, true) + '</span><span>·</span><span>' + (t.source === 'browser' ? 'Live' : t.source === 'upload' ? 'Upload' : 'Whisper') +
        (t.provider && t.provider !== 'browser' ? ' (' + esc(t.provider) + ')' : '') + '</span>' + (t.duration_sec ? '<span>·</span><span>' + App.duration(t.duration_sec) + '</span>' : '') + (t.language ? '<span>·</span><span>' + esc(t.language) + '</span>' : '') + '</div>' +
        '<div class="txt">' + esc(t.text || '(no speech detected)') + '</div>' +
        (t.cleaned_text ? '<div class="txt clean"><span class="text-xs text-muted">✨ ' + esc(t.cleanup_mode || 'cleaned') + '</span>\n' + esc(t.cleaned_text) + '</div>' : '') +
        (t.has_audio ? '<audio controls preload="none" src="/api/apps/dictation/transcripts/' + t.id + '/audio" style="height:32px;max-width:100%"></audio>' : '') +
        '<div class="row mt-2" style="gap:6px"><button class="btn btn-xs btn-ghost" data-act="copy">Copy</button>' + (t.cleaned_text ? '<button class="btn btn-xs btn-ghost" data-act="copyclean">Copy cleaned</button>' : '') +
        '<button class="btn btn-xs btn-ghost" data-act="load">Open in editor</button>' + (S.st && S.st.ai ? '<button class="btn btn-xs btn-soft" data-act="clean">✨ ' + esc($('#cleanMode').selectedOptions[0].textContent) + '</button>' : '') +
        '<span class="grow"></span><button class="icon-btn sm" data-act="delete" title="Delete"><svg class="icon"><use href="#i-trash"/></svg></button></div></div>';
    }).join('') : App.empty(q ? 'No matches' : 'No transcripts yet', q ? 'Try another search.' : 'Press the mic to start dictating.', 'i-voice');
  }
  $('#trList').addEventListener('click', async function (ev) {
    var b = ev.target.closest('[data-act]'); if (!b) return;
    var item = b.closest('[data-id]'), id = Number(item.dataset.id), t = S.list.find(function (x) { return x.id === id; });
    var act = b.dataset.act;
    if (act === 'copy') App.copy(t.text);
    else if (act === 'copyclean') App.copy(t.cleaned_text);
    else if (act === 'load') { if (S.recording) return; live.textContent = t.cleaned_text || t.text; S.base = S.finals = ''; window.scrollTo({ top: 0, behavior: 'smooth' }); }
    else if (act === 'clean') { var r = await cleanup(t.text, id, b); if (r) loadHistory(); }
    else if (act === 'delete') {
      if (!(await App.confirm('Delete this transcript' + (t.has_audio ? ' and its audio' : '') + '?', 'Delete'))) return;
      if (await App.run(b, function () { return api('/api/apps/dictation/transcripts/' + id, { method: 'DELETE' }); }, 'Deleted')) { loadHistory(); loadStateQuiet(); }
    }
  });
  $('#trSearch').addEventListener('input', App.debounce(loadHistory, 300));
  $('#cleanMode').addEventListener('change', function () { if (S.list.length) loadHistory(); });
  window.addEventListener('beforeunload', function (ev) { if (S.recording) { ev.preventDefault(); ev.returnValue = ''; } });

  loadState().then(loadHistory).catch(function (err) { App.toast(App.describe(err), true); });
})();
