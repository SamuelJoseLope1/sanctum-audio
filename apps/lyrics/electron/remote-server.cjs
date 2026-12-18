const http = require('http');
const os = require('os');

function getLocalIps() {
  const ranked = [];
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    const lower = name.toLowerCase();
    const isVirtual = /vethernet|vmware|virtualbox|wsl|docker|hyper-v|loopback|tailscale|zerotier|hamachi/.test(lower);
    for (const iface of ifaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal && !iface.address.startsWith('169.254.')) {
        let score = isVirtual ? 10 : 0;
        if (iface.address.startsWith('192.168.')) score -= 5;
        else if (iface.address.startsWith('10.')) score -= 3;
        if (/wi-?fi|wlan|ethernet/.test(lower)) score -= 4;
        ranked.push({ ip: iface.address, score });
      }
    }
  }
  ranked.sort((a, b) => a.score - b.score);
  const unique = [...new Set(ranked.map((r) => r.ip))];
  return unique.length ? unique : ['127.0.0.1'];
}

const REMOTE_HTML = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>Sanctum Lyrics Remote</title>
  <style>
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #070b14; color: #f1f5f9; padding-bottom: 72px; transition: background .2s, color .2s; }
    body.light { background: #f8fafc; color: #0f172a; }
    .header { position: sticky; top: 0; z-index: 20; background: rgba(7,11,20,0.95); backdrop-filter: blur(8px); border-bottom: 1px solid rgba(255,255,255,0.08); padding: 10px 12px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    body.light .header { background: rgba(255,255,255,0.95); border-color: #e2e8f0; }
    .brand { font-weight: 900; font-size: 14px; display: flex; align-items: center; gap: 6px; }
    .dot-live { width: 8px; height: 8px; border-radius: 50%; background: #34d399; display: inline-block; }
    .badge { font-size: 11px; padding: 3px 9px; border-radius: 99px; background: #1e293b; color: #34d399; font-weight: 700; }
    .wrap { padding: 10px 12px; max-width: 720px; margin: 0 auto; }
    .card { background: #111827; border: 1px solid rgba(255,255,255,0.09); border-radius: 14px; padding: 12px; margin-bottom: 10px; }
    body.light .card { background: #ffffff; border-color: #e2e8f0; }
    .meta { font-size: 11px; text-transform: uppercase; letter-spacing: .8px; color: #38bdf8; font-weight: 800; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .live-box { background: #050810; border: 1px solid rgba(99,102,241,0.35); border-radius: 12px; padding: 12px; margin: 8px 0; min-height: 68px; text-align: center; display: flex; align-items: center; justify-content: center; }
    .live-text { font-size: 18px; font-weight: 800; white-space: pre-line; line-height: 1.3; color: #fff; }
    .next-text { font-size: 12px; color: #94a3b8; white-space: pre-line; border-top: 1px solid rgba(255,255,255,0.08); padding-top: 7px; margin-top: 6px; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px; }
    .grid4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-bottom: 10px; }
    button { border: none; border-radius: 11px; font-weight: 800; color: #fff; cursor: pointer; padding: 12px 8px; font-size: 13px; }
    button:active { transform: scale(0.97); }
    .btn-nav { background: #4f46e5; font-size: 16px; padding: 16px 10px; }
    .btn-sm { background: #1e293b; font-size: 12px; padding: 10px 6px; }
    .btn-sm.on { background: #e11d48; }
    .btn-sm.warn { background: #d97706; color: #000; }
    .slides { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .slide-btn { text-align: left; background: #161f33; border: 2px solid rgba(255,255,255,0.08); padding: 10px; border-radius: 11px; font-size: 12px; font-weight: 600; color: #e2e8f0; min-height: 76px; display: flex; flex-direction: column; justify-content: space-between; }
    .slide-btn.active { border-color: #34d399; background: rgba(16,185,129,0.2); box-shadow: 0 0 0 2px rgba(52,211,153,0.25); }
    .tag { display: inline-block; font-size: 10px; font-weight: 800; padding: 2px 7px; border-radius: 99px; margin-bottom: 5px; }
    .tag-verso { background: rgba(56,189,248,0.2); color: #7dd3fc; }
    .tag-coro { background: rgba(99,102,241,0.28); color: #a5b4fc; }
    .tag-puente { background: rgba(245,158,11,0.22); color: #fcd34d; }
    .tag-precoro { background: rgba(16,185,129,0.22); color: #6ee7b7; }
    .tag-final { background: rgba(244,63,94,0.22); color: #fda4af; }
    .tag-otro { background: rgba(148,163,184,0.2); color: #cbd5e1; }
    select, input { width: 100%; background: #172034; color: #fff; border: 1px solid rgba(255,255,255,0.14); border-radius: 10px; padding: 10px; font-size: 13px; font-weight: 700; outline: none; }
    .row { display: flex; gap: 6px; align-items: center; }
    .hidden { display: none !important; }
    /* Lista de Proyecto estilo FreeShow */
    .p-list { display: flex; flex-direction: column; gap: 6px; }
    .p-sec { padding: 7px 10px; border-radius: 9px; font-size: 11px; font-weight: 900; text-transform: uppercase; letter-spacing: .8px; display: flex; justify-content: space-between; align-items: center; border-left: 4px solid #6366f1; background: rgba(99,102,241,0.14); color: #c7d2fe; }
    .p-item { width: 100%; text-align: left; background: #151e31; border: 1px solid rgba(255,255,255,0.08); border-radius: 11px; padding: 11px 12px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .p-item.active { border-color: #34d399; background: rgba(16,185,129,0.18); }
    .p-type { font-size: 10px; font-weight: 900; padding: 2px 7px; border-radius: 6px; background: rgba(255,255,255,0.08); color: #94a3b8; text-transform: uppercase; }
    .song-row { background: #151e31; border: 1px solid rgba(255,255,255,0.08); border-radius: 11px; padding: 10px; display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 6px; }
    .chord { display: inline-block; background: rgba(245,158,11,0.2); color: #fbbf24; border: 1px solid rgba(245,158,11,0.45); border-radius: 6px; padding: 0 5px; margin: 0 2px; font-size: 0.72em; font-family: monospace; }
    .director-banner { background: linear-gradient(90deg, #b45309, #d97706); color: #fff; border-radius: 12px; padding: 10px 14px; font-weight: 800; font-size: 15px; margin-bottom: 10px; text-align: center; }
    .stage-live { font-size: 30px; font-weight: 900; line-height: 1.35; white-space: pre-line; margin: 12px 0; }
    .stage-next { font-size: 18px; color: #94a3b8; line-height: 1.35; white-space: pre-line; }
    .cong-text { font-weight: 800; line-height: 1.45; white-space: pre-line; text-align: center; padding: 24px 10px; min-height: 50vh; display: flex; align-items: center; justify-content: center; }
    .beat-dot { width: 10px; height: 10px; border-radius: 50%; background: #334155; display: inline-block; margin-right: 6px; }
    .beat-dot.pulse { background: #34d399; box-shadow: 0 0 10px #34d399; }
    /* Barra inferior fija estilo FreeShow Remote */
    .bottom-nav { position: fixed; bottom: 0; left: 0; right: 0; z-index: 30; background: #0c1220; border-top: 1px solid rgba(255,255,255,0.1); display: grid; grid-template-columns: repeat(5, 1fr); padding: 6px 4px; gap: 4px; }
    .nav-tab { background: transparent; color: #94a3b8; font-size: 11px; font-weight: 800; padding: 8px 2px; border-radius: 9px; display: flex; flex-direction: column; align-items: center; gap: 2px; }
    .nav-tab.active { background: #4f46e5; color: #fff; }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand"><span class="dot-live"></span> Sanctum Remote</div>
    <div id="status" class="badge">Conectando...</div>
  </div>

  <div class="wrap">
    <!-- 1) PROYECTO (Orden del Culto estilo FreeShow) -->
    <div id="view-project">
      <div class="card">
        <div class="meta" style="margin-bottom:8px;">
          <span>Proyecto Activo</span>
          <span id="prjCount">0 ítems</span>
        </div>
        <select id="projectSelect" onchange="sendCmd('selectProject', this.value)"></select>
      </div>

      <div class="grid2">
        <button class="btn-sm" style="background:#1e293b;" onclick="sendCmd('prevItem')">↑ Ítem Anterior</button>
        <button class="btn-sm" style="background:#4f46e5;" onclick="sendCmd('nextItem')">Siguiente Ítem ↓</button>
      </div>

      <div id="projectItemsList" class="p-list"></div>
    </div>

    <!-- 2) SHOW (Diapositivas y Control En Vivo) -->
    <div id="view-show" class="hidden">
      <div class="card">
        <div class="meta">
          <span id="opSong">EN VIVO</span>
          <span id="opTimer">00:00</span>
        </div>
        <div class="live-box">
          <div class="live-text" id="opLive">Esperando conexión...</div>
        </div>
        <div class="next-text" id="opNext">Siguiente: —</div>
      </div>

      <div class="grid2">
        <button class="btn-nav" onclick="sendCmd('prev')">← Anterior</button>
        <button class="btn-nav" onclick="sendCmd('next')">Siguiente →</button>
      </div>

      <div class="grid4">
        <button id="bClear" class="btn-sm" onclick="sendCmd('clearText')">Texto</button>
        <button id="bBg" class="btn-sm" onclick="sendCmd('clearBg')">Fondo</button>
        <button id="bBlack" class="btn-sm" onclick="sendCmd('black')">Negro</button>
        <button id="bLogo" class="btn-sm" onclick="sendCmd('logo')">Logo</button>
      </div>

      <div class="card">
        <div class="meta" style="margin-bottom:8px;">
          <span>Diapositivas del Show</span>
          <button class="btn-sm" style="padding:4px 9px;font-size:11px;background:#312e81;" onclick="sendCmd('nextItem')">Sig. Ítem →</button>
        </div>
        <div class="slides" id="slidesList"></div>
      </div>

      <div class="card">
        <div class="meta" style="margin-bottom:7px;"><span>Mensaje privado a Músicos (Stage)</span></div>
        <div class="row">
          <input id="stageMsgInput" placeholder="Ej: Repetimos coro suave..." />
          <button class="btn-sm" style="background:#d97706;color:#000;min-width:68px;" onclick="sendStageMsg()">Enviar</button>
          <button class="btn-sm" onclick="clearStageMsg()">X</button>
        </div>
      </div>
    </div>

    <!-- 3) BIBLIOTECA DE SHOWS / CANCIONES -->
    <div id="view-library" class="hidden">
      <div class="card">
        <input id="libSearch" placeholder="Buscar canción en toda la biblioteca..." oninput="renderLibrary()" />
      </div>
      <div id="libraryList"></div>
    </div>

    <!-- 4) STAGE / MUSICOS -->
    <div id="view-stage" class="hidden">
      <div id="directorBanner" class="director-banner hidden"></div>
      <div class="card">
        <div class="meta">
          <span><span id="beatDot" class="beat-dot"></span><span id="stSong">STAGE</span></span>
          <span id="stClock" style="font-family:monospace;font-size:15px;color:#fbbf24;">--:--</span>
        </div>
        <div class="row" style="margin-top:10px;justify-content:space-between;flex-wrap:wrap;">
          <div style="font-size:13px;font-weight:800;color:#fbbf24;">
            Tono: <span id="stKey">C</span> <span id="stCapoTag" style="color:#94a3b8;font-weight:600;"></span>
          </div>
          <div class="row">
            <button class="btn-sm" style="padding:6px 10px;" onclick="chgSemi(-1)">-1</button>
            <button class="btn-sm" style="padding:6px 10px;" onclick="resetSemi()">Orig</button>
            <button class="btn-sm" style="padding:6px 10px;" onclick="chgSemi(1)">+1</button>
            <button class="btn-sm" style="padding:6px 10px;background:#312e81;" onclick="cycleCapo()">Capo</button>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="meta"><span style="color:#34d399;">EN VIVO</span><span id="stTimer" style="font-family:monospace;"></span></div>
        <div id="stLive" class="stage-live">Esperando...</div>
        <div style="border-top:1px solid rgba(255,255,255,0.1);padding-top:10px;margin-top:10px;">
          <div class="meta" style="color:#94a3b8;margin-bottom:4px;"><span>SIGUIENTE</span></div>
          <div id="stNext" class="stage-next">—</div>
        </div>
      </div>
    </div>

    <!-- 5) CONGREGACION -->
    <div id="view-congregation" class="hidden">
      <div class="card">
        <div class="row" style="justify-content:space-between;">
          <div id="cgSong" style="font-weight:800;font-size:13px;color:#6366f1;">En vivo</div>
          <div class="row">
            <button class="btn-sm" style="padding:6px 10px;" onclick="chgZoom(-4)">A-</button>
            <button class="btn-sm" style="padding:6px 10px;" onclick="chgZoom(4)">A+</button>
            <button class="btn-sm" style="padding:6px 10px;" onclick="toggleLight()">Tema</button>
          </div>
        </div>
        <div id="cgText" class="cong-text" style="font-size:28px;">Esperando letra...</div>
      </div>
    </div>
  </div>

  <nav class="bottom-nav">
    <button id="nav-project" class="nav-tab" onclick="setView('project')"><span>📋</span><span>Proyecto</span></button>
    <button id="nav-show" class="nav-tab" onclick="setView('show')"><span>🎬</span><span>Show</span></button>
    <button id="nav-library" class="nav-tab" onclick="setView('library')"><span>🎵</span><span>Letras</span></button>
    <button id="nav-stage" class="nav-tab" onclick="setView('stage')"><span>🎸</span><span>Stage</span></button>
    <button id="nav-congregation" class="nav-tab" onclick="setView('congregation')"><span>📖</span><span>Iglesia</span></button>
  </nav>

  <script>
    const NOTES_SHARP = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
    const FLAT_MAP = { Db:'C#', Eb:'D#', Gb:'F#', Ab:'G#', Bb:'A#' };
    const params = new URLSearchParams(location.search);
    const roleParam = params.get('role') || 'operator';
    let currentView = roleParam === 'stage' ? 'stage' : roleParam === 'congregation' ? 'congregation' : 'project';

    let state = null;
    let semitones = 0;
    let capo = 0;
    let congZoom = 28;
    let beatTimer = null;
    let lastBpm = 0;

    function esc(s) {
      return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    }

    function transposeRoot(root, delta) {
      const norm = FLAT_MAP[root] || root;
      const idx = NOTES_SHARP.indexOf(norm);
      if (idx < 0) return root;
      return NOTES_SHARP[(idx + delta + 120) % 12];
    }

    function transposeChord(ch, delta) {
      if (!delta) return ch;
      return ch.replace(/^([A-G][#b]?)(.*)$/, (_, r, rest) => {
        const parts = rest.split('/');
        if (parts.length === 2) {
          const bass = parts[1].replace(/^([A-G][#b]?)(.*)$/, (__, br, brest) => transposeRoot(br, delta) + brest);
          return transposeRoot(r, delta) + parts[0] + '/' + bass;
        }
        return transposeRoot(r, delta) + rest;
      });
    }

    function renderWithChords(raw, delta) {
      const safe = esc(raw);
      return safe.replace(/\\[([^\\]]+)\\]/g, (_, ch) => '<span class="chord">' + esc(transposeChord(ch.trim(), delta)) + '</span>');
    }

    function setView(v) {
      currentView = v;
      ['project','show','library','stage','congregation'].forEach(k => {
        document.getElementById('view-' + k).classList.toggle('hidden', k !== v);
        document.getElementById('nav-' + k).classList.toggle('active', k === v);
      });
      if (v !== 'congregation') document.body.classList.remove('light');
      render();
    }

    function chgSemi(d) { semitones += d; render(); }
    function resetSemi() { semitones = 0; capo = 0; render(); }
    function cycleCapo() { capo = (capo + 1) % 8; render(); }
    function chgZoom(d) { congZoom = Math.max(18, Math.min(54, congZoom + d)); document.getElementById('cgText').style.fontSize = congZoom + 'px'; }
    function toggleLight() { document.body.classList.toggle('light'); }

    function sendCmd(action, value) {
      fetch('/cmd', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, value })
      }).catch(() => {});
    }

    function openProjectItem(btn) {
      const id = btn.getAttribute('data-id');
      const tp = btn.getAttribute('data-type');
      sendCmd('selectProjectItem', id);
      if (tp === 'song' || tp === 'bible' || tp === 'announcement') {
        setView('show');
      }
    }

    function openLibrarySong(btn) {
      sendCmd('selectSong', btn.getAttribute('data-id'));
      setView('show');
    }

    function addLibrarySong(btn) {
      sendCmd('addSongToProject', btn.getAttribute('data-id'));
      btn.textContent = '✓';
      setTimeout(() => { btn.textContent = '+ Proy'; }, 1200);
    }

    function sendStageMsg() {
      const el = document.getElementById('stageMsgInput');
      sendCmd('stageMessage', el.value.trim());
    }

    function clearStageMsg() {
      document.getElementById('stageMsgInput').value = '';
      sendCmd('stageMessage', '');
    }

    function updateBeat(bpm) {
      if (beatTimer) { clearInterval(beatTimer); beatTimer = null; }
      const dot = document.getElementById('beatDot');
      if (!bpm || bpm < 30) { dot.classList.remove('pulse'); return; }
      const ms = Math.round(60000 / bpm);
      beatTimer = setInterval(() => {
        dot.classList.add('pulse');
        setTimeout(() => dot.classList.remove('pulse'), Math.min(180, ms / 2));
      }, ms);
    }

    function typeBadge(t) {
      if (t === 'song') return 'Canción';
      if (t === 'bible') return 'Biblia';
      if (t === 'media') return 'Fondo';
      if (t === 'announcement') return 'Anuncio';
      return 'Sección';
    }

    function renderLibrary() {
      if (!state || !state.songs) return;
      const q = (document.getElementById('libSearch')?.value || '').toLowerCase().trim();
      const filtered = state.songs.filter(s =>
        !q || (s.title || '').toLowerCase().includes(q) || (s.artist || '').toLowerCase().includes(q)
      );
      const wrap = document.getElementById('libraryList');
      wrap.innerHTML = filtered.map(s => (
        '<div class="song-row">' +
          '<div style="min-width:0;flex:1;cursor:pointer;" data-id="' + esc(s.id) + '" onclick="openLibrarySong(this)">' +
            '<div style="font-weight:800;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(s.title) + '</div>' +
            '<div style="font-size:11px;color:#94a3b8;">' + esc(s.artist || '') + ' · Tono ' + esc(s.key || 'C') + '</div>' +
          '</div>' +
          '<button class="btn-sm" style="background:#059669;padding:8px 10px;" data-id="' + esc(s.id) + '" onclick="addLibrarySong(this)">+ Proy</button>' +
        '</div>'
      )).join('') || '<div style="text-align:center;color:#94a3b8;padding:24px;">Sin coincidencias</div>';
    }

    function render() {
      if (!state) return;
      if (state.bpm !== lastBpm) { lastBpm = state.bpm || 0; updateBeat(lastBpm); }

      // 1) Proyecto
      const pSel = document.getElementById('projectSelect');
      const pList = state.projects || [];
      const pSig = pList.map(p => p.id + p.name + p.count).join('|');
      if (pSel.dataset.sig !== pSig) {
        pSel.dataset.sig = pSig;
        pSel.innerHTML = pList.map(p =>
          '<option value="' + esc(p.id) + '">' + esc((p.folderName ? p.folderName + ' / ' : '') + p.name) + ' (' + p.count + ')</option>'
        ).join('');
      }
      if (state.activeProjectId) pSel.value = state.activeProjectId;

      const items = state.projectItems || [];
      document.getElementById('prjCount').textContent = items.length + ' ítems';
      const piWrap = document.getElementById('projectItemsList');
      piWrap.innerHTML = items.map(it => {
        if (it.type === 'section') {
          return '<div class="p-sec" style="border-left-color:' + esc(it.color || '#6366f1') + ';">' +
            '<div><div>' + esc(it.title) + '</div>' + (it.notes ? '<div style="font-size:10px;opacity:.75;font-weight:600;text-transform:none;">' + esc(it.notes) + '</div>' : '') + '</div>' +
            (it.time ? '<span style="font-family:monospace;">' + esc(it.time) + '</span>' : '') +
          '</div>';
        }
        const active = it.id === state.activeProjectItemId ? ' active' : '';
        return '<button class="p-item' + active + '" data-id="' + esc(it.id) + '" data-type="' + esc(it.type) + '" onclick="openProjectItem(this)">' +
          '<div style="min-width:0;flex:1;">' +
            '<div style="font-weight:800;font-size:14px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(it.title) + '</div>' +
            (it.subtitle ? '<div style="font-size:11px;color:#94a3b8;margin-top:2px;">' + esc(it.subtitle) + '</div>' : '') +
          '</div>' +
          '<span class="p-type">' + typeBadge(it.type) + '</span>' +
        '</button>';
      }).join('') || '<div class="card" style="text-align:center;color:#94a3b8;">Proyecto vacío. Agrega canciones desde Letras.</div>';

      // 2) Show / Slides
      document.getElementById('opSong').textContent = (state.songTitle || 'EN VIVO') + (state.slideLabel ? ' · ' + state.slideLabel : '');
      document.getElementById('opTimer').textContent = state.timerText || '';
      document.getElementById('opLive').textContent = state.liveText || '(Pantalla limpia)';
      document.getElementById('opNext').textContent = 'Siguiente: ' + (state.nextText || 'Fin');
      document.getElementById('bClear').className = 'btn-sm' + (state.clearText ? ' warn' : '');
      document.getElementById('bBg').className = 'btn-sm' + (state.clearBg ? ' warn' : '');
      document.getElementById('bBlack').className = 'btn-sm' + (state.isBlack ? ' on' : '');
      document.getElementById('bLogo').className = 'btn-sm' + (state.isLogo ? ' on' : '');

      const list = document.getElementById('slidesList');
      list.innerHTML = (state.slides || []).map((sl, i) => {
        const cls = i === state.activeSlideIdx ? 'slide-btn active' : 'slide-btn';
        const tagCls = 'tag tag-' + (sl.kind || 'otro');
        const preview = esc((sl.text || '').split('\\n').slice(0, 2).join('\\n'));
        return '<button class="' + cls + '" onclick="sendCmd(\\'goto\\',' + i + ')">' +
          '<div><span class="' + tagCls + '">' + esc(sl.label || ('Slide ' + (i + 1))) + '</span></div>' +
          '<div style="white-space:pre-line;line-height:1.25;">' + preview + '</div>' +
        '</button>';
      }).join('');

      // 3) Biblioteca
      if (currentView === 'library') renderLibrary();

      // 4) Stage
      const effectiveDelta = semitones - capo;
      const baseKey = state.songKey || 'C';
      document.getElementById('stSong').textContent = state.songTitle || 'STAGE';
      document.getElementById('stKey').textContent = transposeChord(baseKey, effectiveDelta);
      document.getElementById('stCapoTag').textContent = (capo > 0 ? '(Capo ' + capo + ')' : '') + (semitones !== 0 ? ' [' + (semitones > 0 ? '+' : '') + semitones + ' st]' : '');
      document.getElementById('stTimer').textContent = state.timerText || '';
      const banner = document.getElementById('directorBanner');
      if (state.stageMessage) {
        banner.textContent = 'DIRECTOR: ' + state.stageMessage;
        banner.classList.remove('hidden');
      } else {
        banner.classList.add('hidden');
      }
      const stSource = state.liveChordsText || state.liveText || '(Pantalla limpia)';
      const stNextSource = state.nextChordsText || state.nextText || 'Fin de la canción';
      document.getElementById('stLive').innerHTML = renderWithChords(stSource, effectiveDelta);
      document.getElementById('stNext').innerHTML = renderWithChords(stNextSource, effectiveDelta);

      // 5) Congregacion
      document.getElementById('cgSong').textContent = state.songTitle || 'En vivo';
      document.getElementById('cgText').textContent = state.liveText || '—';
    }

    setInterval(() => {
      const el = document.getElementById('stClock');
      if (el) el.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }, 1000);

    setView(currentView);

    const ev = new EventSource('/events');
    ev.onopen = () => { document.getElementById('status').textContent = 'En Línea'; };
    ev.onerror = () => { document.getElementById('status').textContent = 'Reconectando...'; };
    ev.onmessage = (e) => {
      try { state = JSON.parse(e.data); render(); } catch {}
    };
  </script>
</body>
</html>`;

function startRemoteServer(onCommand, onClientsChange, port = 9876) {
  const clients = new Set();
  let lastState = {};
  let activePort = port;

  const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

    const urlPath = (req.url || '/').split('?')[0];

    if (urlPath === '/' || urlPath === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(REMOTE_HTML);
      return;
    }

    if (urlPath === '/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive'
      });
      clients.add(res);
      if (onClientsChange) onClientsChange(clients.size);
      res.write(`data: ${JSON.stringify(lastState)}\n\n`);
      req.on('close', () => {
        clients.delete(res);
        if (onClientsChange) onClientsChange(clients.size);
      });
      return;
    }

    if (urlPath === '/cmd' && req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        try {
          const data = JSON.parse(body || '{}');
          if (onCommand) onCommand(data);
        } catch {}
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"ok":true}');
      });
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && activePort < port + 10) {
      activePort += 1;
      server.listen(activePort, '0.0.0.0');
    } else {
      console.error('Remote HTTP error:', err);
    }
  });

  server.listen(activePort, '0.0.0.0');

  return {
    get port() { return activePort; },
    getUrls: () => getLocalIps().map((ip) => `http://${ip}:${activePort}`),
    getClientCount: () => clients.size,
    broadcastState: (st) => {
      lastState = st;
      const payload = `data: ${JSON.stringify(st)}\n\n`;
      for (const client of clients) {
        try { client.write(payload); } catch {}
      }
    }
  };
}

module.exports = { startRemoteServer };