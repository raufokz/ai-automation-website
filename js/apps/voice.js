/* Voice — text to speech, voice cloning and history (VoiceStudio / ElevenLabs API or OpenAI). */
(function () {
  'use strict';
  var $ = App.$, $$ = App.$$, esc = App.esc, api = App.api;
  var S = { st: null, engine: 'voicestudio', voice: null, sample: null, rec: null };
  var MODELS = { voicestudio: 'eleven_multilingual_v2', openai: 'gpt-4o-mini-tts' };

  async function loadState() {
    S.st = await api('/api/apps/voice/state');
    var st = S.st;
    if (!st.providers.voicestudio && st.providers.openai) S.engine = 'openai';
    $$('#engineSeg button').forEach(function (b) { b.classList.toggle('active', b.dataset.e === S.engine); });
    renderSetup(); renderVoices(); renderEngine(); renderClones();
  }
  function renderSetup() {
    var st = S.st, html = '';
    if (!st.providers.voicestudio && !st.providers.openai) {
      html = App.setupNote('No speech engine is connected. Run VoiceStudio locally and set its ElevenLabs-compatible URL (for example <span class="mono">http://127.0.0.1:3900/elevenlabs</span>), or add an OpenAI key, in');
    } else if (S.engine === 'voicestudio' && !st.providers.voicestudio) {
      html = App.setupNote('VoiceStudio is not connected. Add its base URL in');
    } else if (S.engine === 'voicestudio' && st.voices_error) {
      html = App.setupNote('VoiceStudio did not answer (' + esc(st.voices_error) + '). Check it is running at <span class="mono">' + esc(st.provider_url) + '</span>. Settings are in');
    } else if (S.engine === 'openai' && !st.providers.openai) {
      html = App.setupNote('No OpenAI key is configured. Add it in');
    }
    $('#voiceSetup').innerHTML = html;
  }
  function voiceList() {
    var st = S.st;
    if (S.engine === 'openai') return st.openai_voices.map(function (v) { return { id: v, name: v.charAt(0).toUpperCase() + v.slice(1), sub: 'OpenAI' }; });
    var list = st.clones.map(function (c) { return { id: c.provider_voice_id, name: c.name, sub: 'Cloned' + (c.language ? ' · ' + c.language : '') }; });
    st.voices.forEach(function (v) {
      if (list.some(function (x) { return x.id === v.voice_id; })) return;
      var labels = Object.keys(v.labels || {}).map(function (k) { return v.labels[k]; }).filter(Boolean).slice(0, 2).join(' · ');
      list.push({ id: v.voice_id, name: v.name, sub: labels || v.category || 'Voice', preview: v.preview_url });
    });
    return list;
  }
  function renderVoices() {
    var list = voiceList();
    if (!list.some(function (v) { return v.id === S.voice; })) S.voice = list.length ? list[0].id : null;
    $('#voicePick').innerHTML = list.length ? list.map(function (v) {
      return '<button type="button" class="voice-opt' + (v.id === S.voice ? ' sel' : '') + '" data-v="' + esc(v.id) + '">' + esc(v.name) + '<small>' + esc(v.sub) + '</small>' +
        (v.preview ? '<span class="text-xs" data-prev="' + esc(v.preview) + '" style="color:var(--cyan)">▶ sample</span>' : '') + '</button>';
    }).join('') : '<p class="text-sm text-muted" style="margin:0">' + (S.engine === 'voicestudio' ? 'No voices returned by the server yet.' : 'Configure OpenAI to see voices.') + '</p>';
  }
  var sampleAudio = new Audio();
  $('#voicePick').addEventListener('click', function (ev) {
    var prev = ev.target.closest('[data-prev]');
    if (prev) { ev.stopPropagation(); sampleAudio.src = prev.dataset.prev; sampleAudio.play().catch(function () { App.toast('Could not play the sample.', true); }); return; }
    var b = ev.target.closest('[data-v]'); if (!b) return;
    S.voice = b.dataset.v; $$('#voicePick .voice-opt').forEach(function (x) { x.classList.toggle('sel', x === b); });
  });
  function renderEngine() {
    var oa = S.engine === 'openai';
    $('#vsSettings').hidden = oa; $('#instrField').hidden = !oa;
    var sp = $('#sSpeed');
    sp.min = oa ? '0.25' : '0.7'; sp.max = oa ? '4' : '1.2'; sp.step = oa ? '0.05' : '0.05';
    if (Number(sp.value) > Number(sp.max) || Number(sp.value) < Number(sp.min)) sp.value = '1';
    $('[data-v="sSpeed"]').textContent = sp.value;
    var stored = localStorage.getItem('tts_model_' + S.engine);
    $('#ttsModel').value = stored || MODELS[S.engine];
    $('#ttsModel').placeholder = MODELS[S.engine];
    updateCost();
  }
  $$('#engineSeg button').forEach(function (b) {
    b.addEventListener('click', function () {
      S.engine = b.dataset.e; $$('#engineSeg button').forEach(function (x) { x.classList.toggle('active', x === b); });
      renderSetup(); renderVoices(); renderEngine();
    });
  });
  $$('input[type="range"]').forEach(function (r) { r.addEventListener('input', function () { var o = $('[data-v="' + r.id + '"]'); if (o) o.textContent = r.value; }); });
  function updateCost() {
    var n = $('#ttsText').value.length;
    $('#charCount').textContent = n.toLocaleString() + ' / ' + (S.st ? S.st.max_chars : 5000);
    var cost = Math.max(1, Math.ceil(n / 500));
    $('#ttsCost').textContent = 'About ' + cost + ' credit' + (cost === 1 ? '' : 's') + ' (1 per 500 characters)' + (S.st ? ' · ' + Number(S.st.credits).toLocaleString() + ' available' : '');
  }
  $('#ttsText').addEventListener('input', updateCost);

  $('#browserPreview').addEventListener('click', function () {
    var text = $('#ttsText').value.trim();
    if (!text) { App.toast('Type something first.', true); return; }
    if (!('speechSynthesis' in window)) { App.toast('This browser has no built-in speech.', true); return; }
    if (speechSynthesis.speaking) { speechSynthesis.cancel(); return; }
    var u = new SpeechSynthesisUtterance(text.slice(0, 1500));
    u.rate = Number($('#sSpeed').value) || 1;
    speechSynthesis.speak(u);
    App.toast('Playing with your browser voice (click again to stop).');
  });

  $('#ttsBtn').addEventListener('click', async function (ev) {
    var text = $('#ttsText').value.trim();
    if (!text) { App.toast('Type something to speak.', true); return; }
    if (!S.voice) { App.toast('Pick a voice first.', true); return; }
    var opt = $('#voicePick .voice-opt.sel');
    var body = { provider: S.engine, text: text, voice_id: S.voice, voice_name: opt ? opt.firstChild.textContent : S.voice,
      model: $('#ttsModel').value.trim(), speed: Number($('#sSpeed').value) };
    if (S.engine === 'voicestudio') Object.assign(body, { stability: Number($('#sStab').value), similarity: Number($('#sSim').value), style: Number($('#sStyle').value) });
    else body.instructions = $('#ttsInstr').value.trim();
    try { localStorage.setItem('tts_model_' + S.engine, body.model); } catch (e) {}
    $('#ttsResult').innerHTML = '<div class="row"><div class="spinner" style="width:20px;height:20px;border-width:2px"></div><span class="text-sm text-muted">Generating speech… long texts can take a minute on a local server.</span></div>';
    var r = await App.run(ev.currentTarget, function () { return api('/api/apps/voice/generate', { method: 'POST', body: body }); }, 'Speech ready');
    if (!r) { $('#ttsResult').innerHTML = ''; return; }
    $('#ttsResult').innerHTML = '<div class="panel" style="padding:14px"><audio controls autoplay src="' + r.audio_url + '" style="width:100%"></audio>' +
      '<div class="row mt-2"><span class="text-sm text-muted grow">' + esc(body.voice_name) + ' · ' + text.length + ' characters</span><a class="btn btn-xs btn-ghost" href="' + r.audio_url + '?download=1">⬇ Download</a></div></div>';
    App.refreshCredits(); S.st.credits = Math.max(0, S.st.credits - Math.max(1, Math.ceil(text.length / 500))); updateCost();
  });

  /* ── voice lab ──────────────────────────────────────── */
  function renderClones() {
    var cl = S.st.clones;
    $('#cloneList').innerHTML = cl.length ? cl.map(function (c) {
      return '<div class="list-row" style="align-items:center"><span class="avatar">' + esc(App.initials(c.name)) + '</span><div class="grow"><strong>' + esc(c.name) + '</strong><small>' + (c.language ? esc(c.language) + ' · ' : '') + 'created ' + App.ago(c.created_at) +
        ' · <span class="mono">' + esc(c.provider_voice_id) + '</span></small></div><button class="btn btn-xs btn-soft" data-use="' + esc(c.provider_voice_id) + '">Use</button><button class="icon-btn sm" data-delclone="' + c.id + '" title="Delete"><svg class="icon"><use href="#i-trash"/></svg></button></div>';
    }).join('') : App.empty('No cloned voices', 'Create one with a short, clean sample.', 'i-wave');
  }
  $('#cloneList').addEventListener('click', async function (ev) {
    var use = ev.target.closest('[data-use]');
    if (use) { S.engine = 'voicestudio'; S.voice = use.dataset.use; $$('#engineSeg button').forEach(function (x) { x.classList.toggle('active', x.dataset.e === 'voicestudio'); }); renderSetup(); renderVoices(); renderEngine(); tabs.set('tts'); return; }
    var del = ev.target.closest('[data-delclone]');
    if (!del) return;
    if (!(await App.confirm('Delete this cloned voice here and on the voice server?', 'Delete voice'))) return;
    var r = await App.run(del, function () { return api('/api/apps/voice/clones/' + del.dataset.delclone, { method: 'DELETE' }); }, 'Voice deleted');
    if (r) { if (r.note) App.toast(r.note, true); loadState(); }
  });
  $$('#sampleSeg button').forEach(function (b) {
    b.addEventListener('click', function () {
      $$('#sampleSeg button').forEach(function (x) { x.classList.toggle('active', x === b); });
      $('#sampleUpload').hidden = b.dataset.s !== 'upload'; $('#sampleRecord').hidden = b.dataset.s !== 'record';
    });
  });
  $('#recSample').addEventListener('click', async function () {
    var btn = this;
    if (S.rec) { S.rec.stop(); return; }
    if (!navigator.mediaDevices || !window.MediaRecorder) { App.toast('Recording is not supported in this browser — upload a file instead.', true); return; }
    var stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) { App.toast('Microphone permission was denied.', true); return; }
    var mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(function (m) { return MediaRecorder.isTypeSupported(m); }) || '';
    var rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined), chunks = [], t0 = Date.now();
    rec.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
    var timer = setInterval(function () { $('#recTime').textContent = App.duration((Date.now() - t0) / 1000); }, 500);
    rec.onstop = function () {
      clearInterval(timer); stream.getTracks().forEach(function (t) { t.stop(); });
      var type = (rec.mimeType || 'audio/webm').split(';')[0];
      var ext = type.indexOf('mp4') !== -1 ? '.m4a' : type.indexOf('ogg') !== -1 ? '.ogg' : '.webm';
      S.sample = new File(chunks, 'voice-sample' + ext, { type: type });
      var pv = $('#recPreview'); pv.src = URL.createObjectURL(S.sample); pv.hidden = false;
      btn.textContent = '● Record again'; S.rec = null;
    };
    rec.start(1000); S.rec = rec; S.sample = null; btn.textContent = '■ Stop recording';
  });
  $('#cloneForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var recording = !$('#sampleRecord').hidden;
    var file = recording ? S.sample : $('#cFile').files[0];
    if (!$('#cName').value.trim()) { App.toast('Name the voice.', true); return; }
    if (!file) { App.toast(recording ? 'Record a sample first.' : 'Choose an audio file.', true); return; }
    if (!$('#cConsent').checked) { App.toast('Please confirm you have permission to clone this voice.', true); return; }
    if (file.size > 20 * 1048576) { App.toast('The sample must be 20 MB or smaller.', true); return; }
    var fd = new FormData();
    fd.append('name', $('#cName').value.trim()); fd.append('language', $('#cLang').value); fd.append('description', $('#cDesc').value.trim());
    fd.append('consent', '1'); fd.append('file', file, file.name || 'sample.webm');
    var r = await App.run($('#cloneBtn'), function () { return api('/api/apps/voice/clones', { method: 'POST', body: fd }); }, 'Voice created — it is now in your voice list');
    if (!r) return;
    $('#cloneForm').reset(); S.sample = null; $('#recPreview').hidden = true;
    await loadState(); S.voice = r.voice_id; renderVoices();
  });

  /* ── history ────────────────────────────────────────── */
  async function loadHistory() {
    var d;
    try { d = await api('/api/apps/voice/generations'); } catch (err) { App.toast(App.describe(err), true); return; }
    $('#histList').innerHTML = d.generations.length ? d.generations.map(function (g) {
      var url = '/api/apps/voice/generations/' + g.id + '/audio';
      return '<div class="hist-item"><div class="grow"><div class="text-sm" style="white-space:pre-wrap;overflow-wrap:anywhere">' + esc(g.text.slice(0, 240)) + (g.text.length > 240 ? '…' : '') + '</div>' +
        '<small class="text-muted">' + esc(g.voice_name || g.voice_id) + ' · ' + (g.provider === 'openai' ? 'OpenAI' : 'VoiceStudio') + ' · ' + g.chars + ' chars · ' + App.ago(g.created_at) + (g.user_name ? ' · ' + esc(g.user_name) : '') + '</small></div>' +
        '<audio controls preload="none" src="' + url + '"></audio><a class="icon-btn sm" href="' + url + '?download=1" title="Download"><svg class="icon"><use href="#i-download"/></svg></a>' +
        '<button class="icon-btn sm" data-reuse="' + g.id + '" title="Load text">↺</button><button class="icon-btn sm" data-delgen="' + g.id + '" title="Delete"><svg class="icon"><use href="#i-trash"/></svg></button></div>';
    }).join('') : App.empty('Nothing generated yet', 'Your generated speech appears here.', 'i-wave');
    S.hist = d.generations;
  }
  $('#histList').addEventListener('click', async function (ev) {
    var re = ev.target.closest('[data-reuse]');
    if (re) { var g = S.hist.find(function (x) { return x.id === Number(re.dataset.reuse); }); if (g) { $('#ttsText').value = g.text; updateCost(); tabs.set('tts'); } return; }
    var del = ev.target.closest('[data-delgen]'); if (!del) return;
    if (!(await App.confirm('Delete this audio?', 'Delete'))) return;
    if (await App.run(del, function () { return api('/api/apps/voice/generations/' + del.dataset.delgen, { method: 'DELETE' }); }, 'Deleted')) loadHistory();
  });

  var tabs = App.tabs('[data-tabs="voice"]', function (name) { if (name === 'history') loadHistory(); });
  loadState().catch(function (err) { App.toast(App.describe(err), true); });
})();
