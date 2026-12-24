/* Images — ComfyUI / OpenAI image generation, gallery and workflow viewer. */
(function () {
  'use strict';
  var $ = App.$, $$ = App.$$, esc = App.esc, api = App.api;
  var S = { st: null, provider: 'comfyui', gens: [], filter: 'all', poll: null, wfs: [], wfSel: 0 };
  var SIZES = [['1024x1024', 'Square · 1024'], ['768x768', 'Square · 768'], ['512x512', 'Square · 512'], ['832x1216', 'Portrait 2:3 · 832×1216'], ['1216x832', 'Landscape 3:2 · 1216×832'],
    ['640x960', 'Portrait · 640×960'], ['960x640', 'Landscape · 960×640'], ['1024x1536', 'Portrait · 1024×1536'], ['1536x1024', 'Landscape · 1536×1024'], ['1024x1792', 'Tall · 1024×1792'], ['1792x1024', 'Wide · 1792×1024']];
  var imgUrl = function (g, i, dl) { return '/api/apps/images/generations/' + g.id + '/image/' + i + (dl ? '?download=1' : ''); };

  $('#gSize').innerHTML = SIZES.map(function (s) { return '<option value="' + s[0] + '">' + s[1] + '</option>'; }).join('');
  $('#gSteps').addEventListener('input', function () { $('#gStepsV').textContent = this.value; });
  $('#gCfg').addEventListener('input', function () { $('#gCfgV').textContent = this.value; });
  $('#seedRandom').addEventListener('click', function () { $('#gSeed').value = -1; });
  ['#gBatch', '#gWorkflow'].forEach(function (s) { $(s).addEventListener('change', updateForm); });

  async function loadState() {
    S.st = await api('/api/apps/images/state');
    var st = S.st, o = st.options || {};
    var opts = function (list, empty) { return (list.length ? list : [empty || '']).map(function (v) { return '<option>' + esc(v) + '</option>'; }).join(''); };
    $('#gCkpt').innerHTML = o.checkpoints && o.checkpoints.length ? o.checkpoints.map(function (v) { return '<option>' + esc(v) + '</option>'; }).join('') : '<option value="">No checkpoints found</option>';
    $('#gSampler').innerHTML = opts(o.samplers && o.samplers.length ? o.samplers : ['euler', 'euler_ancestral', 'dpmpp_2m', 'dpmpp_2m_sde', 'dpmpp_sde', 'ddim', 'uni_pc']);
    $('#gSched').innerHTML = opts(o.schedulers && o.schedulers.length ? o.schedulers : ['normal', 'karras', 'exponential', 'sgm_uniform', 'simple']);
    var last = localStorage.getItem('img_ckpt'); if (last && o.checkpoints && o.checkpoints.indexOf(last) !== -1) $('#gCkpt').value = last;
    $('#gWorkflow').innerHTML = '<option value="">Default text-to-image</option>' + st.workflows.map(function (w) { return '<option value="' + w.id + '">' + esc(w.name) + '</option>'; }).join('');
    $('#phList').textContent = st.placeholders.map(function (p) { return '{{' + p + '}}'; }).join(' ');
    if (!st.providers.comfyui && st.providers.openai) setProvider('openai');
    renderSetup(); updateForm();
    S.wfs = st.workflows;
  }

  function renderSetup() {
    var st = S.st, html = '';
    if (!st.providers.comfyui && !st.providers.openai) {
      html = App.setupNote('No image engine is connected yet. Start ComfyUI on your machine (default <span class="mono">http://127.0.0.1:8188</span>) and add its URL, or add an OpenAI-compatible API key, in');
    } else if (S.provider === 'comfyui' && !st.providers.comfyui) {
      html = App.setupNote('ComfyUI is not connected. Add the ComfyUI URL in');
    } else if (S.provider === 'comfyui' && st.comfy_error) {
      html = App.setupNote('ComfyUI did not answer: ' + esc(st.comfy_error) + '. Check that it is running and reachable from this server, then reload. Settings are in');
    } else if (S.provider === 'openai' && !st.providers.openai) {
      html = App.setupNote('No OpenAI-compatible API key is configured. Add it in');
    }
    $('#imgSetup').innerHTML = html;
  }

  function setProvider(p) {
    S.provider = p;
    $$('#provSeg button').forEach(function (b) { b.classList.toggle('active', b.dataset.p === p); });
    $$('.comfy-only').forEach(function (el) { el.hidden = p !== 'comfyui'; });
    $$('.openai-only').forEach(function (el) { el.hidden = p !== 'openai'; });
    renderSetup(); updateForm();
  }
  $$('#provSeg button').forEach(function (b) { b.addEventListener('click', function () { setProvider(b.dataset.p); }); });

  function updateForm() {
    if (!S.st) return;
    var batch = Number($('#gBatch').value), cost = S.st.cost[S.provider] * batch;
    var custom = !!$('#gWorkflow').value;
    $('#ckptField').hidden = S.provider !== 'comfyui';
    $('#ckptField .hint') && $('#ckptField .hint').remove();
    if (S.provider === 'comfyui' && custom) $('#ckptField').insertAdjacentHTML('beforeend', '<div class="hint">Used only if the workflow contains {{checkpoint}}.</div>');
    $('#costNote').textContent = 'Costs ' + cost + ' credit' + (cost === 1 ? '' : 's') + ' · ' + Number(S.st.credits || 0).toLocaleString() + ' available';
    var ready = S.provider === 'comfyui' ? S.st.providers.comfyui : S.st.providers.openai;
    $('#genBtn').disabled = !ready;
  }

  $('#genForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var prompt = $('#gPrompt').value.trim();
    if (!prompt) { App.toast('Write a prompt first.', true); $('#gPrompt').focus(); return; }
    var body = { provider: S.provider, prompt: prompt, size: $('#gSize').value, batch: Number($('#gBatch').value) };
    if (S.provider === 'comfyui') {
      Object.assign(body, { negative: $('#gNeg').value, workflow_id: Number($('#gWorkflow').value) || 0, checkpoint: $('#gCkpt').value,
        steps: Number($('#gSteps').value), cfg: Number($('#gCfg').value), sampler: $('#gSampler').value, scheduler: $('#gSched').value, seed: Number($('#gSeed').value) });
      if (!body.workflow_id && !body.checkpoint) { App.toast('Choose a checkpoint first — ComfyUI reported none.', true); return; }
      try { localStorage.setItem('img_ckpt', body.checkpoint); } catch (e) {}
    } else body.model = $('#gModel').value.trim();
    var r = await App.run($('#genBtn'), function () { return api('/api/apps/images/generate', { method: 'POST', body: body }); }, 'Generation queued');
    if (!r) return;
    loadGallery();
  });

  /* ── gallery ────────────────────────────────────────── */
  async function loadGallery() {
    var q = new URLSearchParams();
    if ($('#gSearch').value.trim()) q.set('q', $('#gSearch').value.trim());
    if (S.filter === 'fav') q.set('favorites', '1');
    var d;
    try { d = await api('/api/apps/images/generations?' + q); } catch (err) { App.toast(App.describe(err), true); return; }
    S.gens = d.generations;
    renderGallery();
    var active = S.gens.some(function (g) { return g.status === 'queued' || g.status === 'running'; });
    clearTimeout(S.poll);
    if (active) S.poll = setTimeout(loadGallery, 2500);
    else App.refreshCredits();
  }
  function renderGallery() {
    $('#galCount').textContent = S.gens.length ? S.gens.length + ' generation' + (S.gens.length === 1 ? '' : 's') : '';
    $('#gallery').innerHTML = S.gens.length ? S.gens.map(function (g) {
      var inner;
      if (g.status === 'succeeded' && g.count) {
        inner = '<img src="' + imgUrl(g, 0) + '" alt="' + esc(g.prompt.slice(0, 80)) + '" loading="lazy" />' + (g.count > 1 ? '<span class="count">' + g.count + '</span>' : '') +
          (g.favorite ? '<span class="count" style="left:8px;right:auto;color:var(--amber)">★</span>' : '');
      } else if (g.status === 'failed') {
        inner = '<div class="state"><span style="font-size:1.4rem">⚠️</span><span style="color:#fca5a5">' + esc((g.error || 'Failed').slice(0, 160)) + '</span></div>';
      } else {
        inner = '<div class="state"><div class="spinner"></div><span>' + (g.status === 'running' ? 'Generating on ' + (g.provider === 'comfyui' ? 'ComfyUI' : 'OpenAI') + '…' : 'Queued…') + '</span></div>';
      }
      return '<div class="gen-card" data-id="' + g.id + '">' + inner + '<div class="over">' + esc(g.prompt.slice(0, 140)) + '<br><span class="text-xs">' + esc(g.params.width + '×' + g.params.height) + ' · ' + App.ago(g.created_at) + '</span></div></div>';
    }).join('') : '<div style="grid-column:1/-1">' + App.empty(S.filter === 'fav' ? 'No favorites yet' : 'No images yet', S.filter === 'fav' ? 'Open an image and star it.' : 'Write a prompt and press Generate.', 'i-image') + '</div>';
  }
  $('#gallery').addEventListener('click', function (ev) {
    var card = ev.target.closest('.gen-card'); if (!card) return;
    var g = S.gens.find(function (x) { return x.id === Number(card.dataset.id); });
    if (g) openGen(g);
  });
  $('#gSearch').addEventListener('input', App.debounce(loadGallery, 300));
  $$('#galSeg button').forEach(function (b) {
    b.addEventListener('click', function () { S.filter = b.dataset.f; $$('#galSeg button').forEach(function (x) { x.classList.toggle('active', x === b); }); loadGallery(); });
  });

  async function openGen(g) {
    var p = g.params || {};
    var imgs = '';
    for (var i = 0; i < g.count; i++) imgs += '<div><a href="' + imgUrl(g, i) + '" target="_blank" rel="noopener"><img src="' + imgUrl(g, i) + '" alt="" /></a><a class="btn btn-xs btn-ghost mt-2" href="' + imgUrl(g, i, true) + '">⬇ Download</a></div>';
    var html = (g.status === 'failed' ? '<div class="notice-strip"><span>' + esc(g.error || 'Generation failed') + '</span></div>' : '') +
      (imgs ? '<div class="lightbox-imgs">' + imgs + '</div>' : (g.status === 'succeeded' ? '' : '<p class="text-muted">' + esc(g.status) + '…</p>')) +
      '<dl class="kv mt-3"><dt>Prompt</dt><dd style="white-space:pre-wrap">' + esc(g.prompt) + '</dd>' + (g.negative ? '<dt>Negative</dt><dd>' + esc(g.negative) + '</dd>' : '') +
      '<dt>Engine</dt><dd>' + (g.provider === 'comfyui' ? 'ComfyUI' + (g.workflow_id ? ' · custom workflow #' + g.workflow_id : '') : 'OpenAI · ' + esc(p.model || '')) + '</dd>' +
      '<dt>Size</dt><dd>' + p.width + '×' + p.height + ' · ' + p.batch + ' image(s)</dd>' +
      (g.provider === 'comfyui' ? '<dt>Model</dt><dd class="mono text-sm">' + esc(p.checkpoint || '—') + '</dd><dt>Sampling</dt><dd>' + esc(p.sampler) + ' / ' + esc(p.scheduler) + ' · ' + p.steps + ' steps · CFG ' + p.cfg + '</dd><dt>Seed</dt><dd class="mono">' + p.seed + '</dd>' : '') +
      '<dt>Created</dt><dd>' + App.fmtDate(g.created_at, true) + (g.user_name ? ' by ' + esc(g.user_name) : '') + '</dd></dl>';
    var buttons = [{ label: 'Close', value: null }];
    if (g.status !== 'queued' && g.status !== 'running') buttons.unshift({ label: 'Delete', value: 'delete', cls: 'btn-danger' });
    buttons.push({ label: g.favorite ? '★ Unfavorite' : '☆ Favorite', value: 'fav', cls: 'btn-soft' }, { label: 'Reuse settings', value: 'reuse', cls: 'btn-primary' });
    var v = await App.dialog('Generation #' + g.id, html, buttons, true);
    if (v === 'fav') { if (await App.run(null, function () { return api('/api/apps/images/generations/' + g.id + '/favorite', { method: 'POST' }); })) loadGallery(); }
    else if (v === 'delete') {
      if (await App.confirm('Delete this generation and its images?', 'Delete') && await App.run(null, function () { return api('/api/apps/images/generations/' + g.id, { method: 'DELETE' }); }, 'Deleted')) loadGallery();
    } else if (v === 'reuse') reuse(g);
  }
  function reuse(g) {
    var p = g.params || {};
    setProvider(g.provider);
    $('#gPrompt').value = g.prompt; $('#gNeg').value = g.negative || '';
    var size = p.width + 'x' + p.height; if ($('#gSize').querySelector('option[value="' + size + '"]')) $('#gSize').value = size;
    $('#gBatch').value = String(p.batch || 1);
    if (g.provider === 'comfyui') {
      $('#gWorkflow').value = g.workflow_id ? String(g.workflow_id) : '';
      if (p.checkpoint && $('#gCkpt').querySelector('option[value="' + CSS.escape(p.checkpoint) + '"]')) $('#gCkpt').value = p.checkpoint;
      $('#gSteps').value = p.steps; $('#gStepsV').textContent = p.steps; $('#gCfg').value = p.cfg; $('#gCfgV').textContent = p.cfg;
      if (p.sampler) $('#gSampler').value = p.sampler; if (p.scheduler) $('#gSched').value = p.scheduler;
      $('#gSeed').value = p.seed; $('#advanced').open = true;
    } else if (p.model) $('#gModel').value = p.model;
    updateForm(); $('#gPrompt').focus();
    App.toast('Settings loaded — the seed is kept so the result is reproducible.');
  }

  /* ── workflows ──────────────────────────────────────── */
  function renderWfList() {
    var items = [{ id: 0, name: 'Default text-to-image', description: 'Built-in graph (checkpoint → KSampler → VAE decode → save).' }].concat(S.wfs);
    $('#wfList').innerHTML = items.map(function (w) {
      return '<div class="list-row' + (w.id === S.wfSel ? ' active' : '') + '" data-wf="' + w.id + '" style="cursor:pointer;align-items:center"><div class="grow"><strong>' + esc(w.name) + '</strong><small>' + esc((w.description || '').slice(0, 90) || 'Custom workflow') + '</small></div>' +
        (w.id ? '<button class="icon-btn sm" data-delwf="' + w.id + '" title="Delete"><svg class="icon"><use href="#i-trash"/></svg></button>' : '') + '</div>';
    }).join('');
  }
  $('#wfList').addEventListener('click', async function (ev) {
    var del = ev.target.closest('[data-delwf]');
    if (del) {
      ev.stopPropagation();
      if (!(await App.confirm('Delete this workflow? Past generations keep their images.', 'Delete'))) return;
      if (await App.run(del, function () { return api('/api/apps/images/workflows/' + del.dataset.delwf, { method: 'DELETE' }); }, 'Workflow deleted')) { S.wfSel = 0; await loadState(); renderWfList(); showWf(0); }
      return;
    }
    var row = ev.target.closest('[data-wf]'); if (row) showWf(Number(row.dataset.wf));
  });
  async function showWf(id) {
    S.wfSel = id; renderWfList();
    var d;
    try { d = await api('/api/apps/images/workflows/' + id); } catch (err) { App.toast(App.describe(err), true); return; }
    var w = d.workflow, g = w.graph || {};
    $('#wfTitle').textContent = w.name;
    var json = JSON.stringify(g, null, 2);
    var used = S.st.placeholders.filter(function (p) { return json.replace(/\s/g, '').indexOf('{{' + p + '}}') !== -1; });
    $('#wfMeta').textContent = Object.keys(g).length + ' nodes' + (used.length ? ' · uses ' + used.join(', ') : ' · no placeholders');
    $('#wfJson').textContent = json;
    $('#wfGraph').innerHTML = graphSvg(g);
  }
  function graphSvg(graph) {
    var ids = Object.keys(graph);
    if (!ids.length) return '<p class="text-muted" style="padding:20px">Empty graph.</p>';
    var isLink = function (v) { return Array.isArray(v) && v.length === 2 && graph[String(v[0])] && typeof v[1] === 'number'; };
    var depth = {}, visiting = {};
    function dep(id) {
      if (depth[id] != null) return depth[id];
      if (visiting[id]) return 0;
      visiting[id] = true;
      var ins = graph[id].inputs || {}, d = 0;
      Object.keys(ins).forEach(function (k) { if (isLink(ins[k])) d = Math.max(d, dep(String(ins[k][0])) + 1); });
      visiting[id] = false; depth[id] = d; return d;
    }
    ids.forEach(dep);
    var cols = {}, W = 210, GAPX = 70, GAPY = 22, pos = {};
    ids.forEach(function (id) { (cols[depth[id]] = cols[depth[id]] || []).push(id); });
    var maxH = 0;
    Object.keys(cols).forEach(function (c) {
      var y = 20;
      cols[c].forEach(function (id) {
        var ins = Object.keys(graph[id].inputs || {});
        var h = 34 + Math.max(1, ins.length) * 17 + 8;
        pos[id] = { x: 20 + Number(c) * (W + GAPX), y: y, h: h, ins: ins };
        y += h + GAPY;
      });
      maxH = Math.max(maxH, y);
    });
    var width = 40 + (Object.keys(cols).length) * (W + GAPX);
    var edges = '', nodes = '';
    ids.forEach(function (id) {
      var n = graph[id], p = pos[id], title = (n._meta && n._meta.title) || n.class_type || ('Node ' + id);
      nodes += '<g><rect x="' + p.x + '" y="' + p.y + '" width="' + W + '" height="' + p.h + '" rx="10" fill="rgba(15,23,42,.95)" stroke="rgba(148,163,184,.35)"/>' +
        '<rect x="' + p.x + '" y="' + p.y + '" width="' + W + '" height="26" rx="10" fill="rgba(34,211,238,.16)"/>' +
        '<text x="' + (p.x + 10) + '" y="' + (p.y + 17) + '" fill="#e2e8f0" font-size="12" font-weight="600">' + esc(String(title).slice(0, 28)) + '</text>' +
        '<text x="' + (p.x + W - 8) + '" y="' + (p.y + 17) + '" fill="#64748b" font-size="10" text-anchor="end">#' + esc(id) + '</text>';
      p.ins.forEach(function (k, i) {
        var v = n.inputs[k], ty = p.y + 44 + i * 17;
        var val = isLink(v) ? '' : (typeof v === 'string' ? v : JSON.stringify(v));
        var ph = typeof v === 'string' && /\{\{\s*\w+\s*\}\}/.test(v);
        nodes += '<text x="' + (p.x + 12) + '" y="' + ty + '" fill="' + (isLink(v) ? '#a5b4fc' : '#94a3b8') + '" font-size="11">' + (isLink(v) ? '● ' : '') + esc(k.slice(0, 16)) + '</text>' +
          (val ? '<text x="' + (p.x + W - 10) + '" y="' + ty + '" fill="' + (ph ? '#fbbf24' : '#cbd5e1') + '" font-size="11" text-anchor="end">' + esc(String(val).slice(0, 14)) + (String(val).length > 14 ? '…' : '') + '</text>' : '');
        if (isLink(v)) {
          var s = pos[String(v[0])]; if (!s) return;
          var x1 = s.x + W, y1 = s.y + 13 + v[1] * 10, x2 = p.x, y2 = ty - 4, mx = (x1 + x2) / 2;
          edges += '<path d="M' + x1 + ',' + y1 + ' C' + mx + ',' + y1 + ' ' + mx + ',' + y2 + ' ' + x2 + ',' + y2 + '" fill="none" stroke="rgba(129,140,248,.6)" stroke-width="1.6"/>';
        }
      });
      nodes += '</g>';
    });
    return '<svg width="' + width + '" height="' + (maxH + 10) + '" viewBox="0 0 ' + width + ' ' + (maxH + 10) + '" role="img" aria-label="Workflow graph">' + edges + nodes + '</svg>';
  }
  $('#wfUpload').addEventListener('click', async function () {
    var v = await App.form('Import ComfyUI workflow', [
      { name: 'file', label: 'Workflow file (API format .json)', type: 'file', accept: '.json,application/json' },
      { name: 'graph', label: '…or paste the API-format JSON', type: 'textarea', rows: 6, placeholder: '{ "3": { "class_type": "KSampler", "inputs": { … } } }' },
      { name: 'name', label: 'Name', half: true }, { name: 'description', label: 'Description', half: true }], 'Import', true);
    if (!v) return;
    var body;
    if (v.file) { body = new FormData(); body.append('file', v.file); body.append('name', v.name || ''); body.append('description', v.description || ''); }
    else if (v.graph.trim()) body = { graph: v.graph, name: v.name || 'Workflow', description: v.description };
    else { App.toast('Choose a file or paste the JSON.', true); return; }
    var r = await App.run(null, function () { return api('/api/apps/images/workflows', { method: 'POST', body: body }); }, 'Workflow imported');
    if (!r) return;
    if (!r.placeholders.length) App.toast('Imported, but it has no {{placeholders}} — every run will use the values saved in the file.', true);
    await loadState(); renderWfList(); showWf(r.id);
  });

  App.tabs('[data-tabs="img"]', function (name) { if (name === 'workflows') { renderWfList(); showWf(S.wfSel); } });
  loadState().then(loadGallery).catch(function (err) { App.toast(App.describe(err), true); loadGallery(); });
})();
