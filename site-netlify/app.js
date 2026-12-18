(function () {
  const esc = (v) =>
    String(v ?? '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));

  const cfg = window.SANCTUM_CONFIG || { brand: {}, apps: [] };
  const selectedIds = new Set();
  let activeFilter = 'all';
  let toastTimer = null;

  const hasUrl = (dl) => Boolean(dl && typeof dl.url === 'string' && dl.url.trim().length > 0);
  const appReady = (app) => hasUrl(app.installer) || hasUrl(app.portable);
  const appHasPortable = (app) => Boolean(app.portable && (app.portable.file || app.portable.url));

  const showToast = (msg) => {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3800);
  };

  const applyTheme = (theme) => {
    const next = theme === 'silver' ? 'silver' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('sanctum_portal_theme', next); } catch {}
    const btn = document.getElementById('themeToggle');
    if (btn) btn.textContent = next === 'dark' ? 'STUDIO SILVER' : 'DARK MODE';
  };

  const triggerDownload = (url, filename) => {
    const a = document.createElement('a');
    a.href = url;
    if (filename) a.download = filename;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const updateCounts = () => {
    const apps = cfg.apps || [];
    const ready = apps.filter(appReady).length;
    const port = apps.filter(appHasPortable).length;
    document.getElementById('countAll').textContent = String(apps.length);
    document.getElementById('countReady').textContent = String(ready);
    document.getElementById('countPortable').textContent = String(port);
    document.getElementById('oledTotal').textContent = `${apps.length} MODULOS`;
    document.getElementById('oledReady').textContent = `${ready} ENLAZADOS`;
    document.getElementById('oledDate').textContent = cfg.brand?.updatedAt || '-';
    document.getElementById('syncReadout').textContent = `SYNC · WS:${cfg.brand?.syncPort || 8788}`;

    const dlBtn = document.getElementById('downloadBundleBtn');
    const clearBtn = document.getElementById('clearSelection');
    dlBtn.textContent = `Descargar seleccion (${selectedIds.size})`;
    dlBtn.disabled = selectedIds.size === 0;
    clearBtn.hidden = selectedIds.size === 0;
  };

  const renderCards = () => {
    const grid = document.getElementById('appsGrid');
    const apps = (cfg.apps || []).filter((a) => {
      if (activeFilter === 'ready') return appReady(a);
      if (activeFilter === 'portable') return appHasPortable(a);
      return true;
    });

    if (apps.length === 0) {
      grid.innerHTML = `<div class="panel" style="grid-column:1/-1;padding:28px;text-align:center;">
        <p class="muted" style="margin:0;">No hay modulos en este filtro todavia. Usa "Todos" o pega los enlaces en <strong>CONFIGURAR ENLACES</strong>.</p>
      </div>`;
      return;
    }

    grid.innerHTML = apps.map((app) => {
      const instOk = hasUrl(app.installer);
      const portOk = hasUrl(app.portable);
      const ready = instOk || portOk;
      const isSel = selectedIds.has(app.id);
      const sizeText = app.installer?.size || app.portable?.size || 'Pendiente';

      return `
        <article class="panel app-card ${isSel ? 'is-selected' : ''}" style="--card-accent:${esc(app.accent || '#e59326')}">
          <div class="card-top">
            <div>
              <div class="card-ch">
                <span class="led ${ready ? 'is-green' : 'is-amber'}"></span>
                <span>${esc(app.channel)} · ${esc(ready ? 'LISTO' : 'ENLACE PENDIENTE')}</span>
              </div>
              <h3>${esc(app.name)}</h3>
            </div>
            <label class="pick-label">
              <input type="checkbox" data-pick="${esc(app.id)}" ${isSel ? 'checked' : ''} />
              <span>Paquete</span>
            </label>
          </div>

          <div class="card-oled">
            <div><span>VERSION</span><strong>${esc(app.version || 'WIN x64')}</strong></div>
            <div><span>TAMANO</span><strong class="${sizeText === 'Pendiente' ? 'is-pending' : ''}">${esc(sizeText)}</strong></div>
            <div><span>ROL SYNC</span><strong>${esc(app.syncRole || 'WS:8788')}</strong></div>
          </div>

          <p class="card-desc">${esc(app.summary)}</p>

          <div class="card-actions">
            <button type="button" class="btn btn-primary" data-dl="${esc(app.id)}" data-kind="installer">
              ${instOk ? 'Descargar Instalador (.exe)' : 'Configurar Instalador'}
            </button>
            ${appHasPortable(app) ? `<button type="button" class="btn btn-secondary" data-dl="${esc(app.id)}" data-kind="portable">
              ${portOk ? 'Portable (.exe)' : 'Portable pendiente'}
            </button>` : ''}
            <button type="button" class="btn btn-secondary" data-details="${esc(app.id)}">Detalles</button>
          </div>
        </article>
      `;
    }).join('');
  };

  const openModal = (id) => {
    const el = document.getElementById(id);
    if (el) el.hidden = false;
  };
  const closeModal = (id) => {
    const el = document.getElementById(id);
    if (el) el.hidden = true;
  };

  const showDetails = (id) => {
    const app = (cfg.apps || []).find((a) => a.id === id);
    if (!app) return;
    document.getElementById('detailsChannel').textContent = `${app.channel} · ${app.platform || 'Windows x64'}`;
    document.getElementById('detailsTitle').textContent = `${app.name} (${app.version || 'WIN x64'})`;

    const highlights = (app.highlights || []).map((h) => `<li>${esc(h)}</li>`).join('');
    const reqs = (app.requirements || []).map((r) => `<li>${esc(r)}</li>`).join('');
    const instSha = app.installer?.sha256 ? `<div class="hash-box"><strong>Instalador (${esc(app.installer.file || 'setup.exe')})</strong><br/>SHA-256: ${esc(app.installer.sha256)}</div>` : '';
    const portSha = app.portable?.sha256 ? `<div class="hash-box"><strong>Portable (${esc(app.portable.file || 'portable.exe')})</strong><br/>SHA-256: ${esc(app.portable.sha256)}</div>` : '';

    document.getElementById('detailsBody').innerHTML = `
      <p class="muted" style="margin:0;">${esc(app.summary)}</p>
      <div><strong>Funciones incluidas</strong><ul class="info-list">${highlights}</ul></div>
      <div><strong>Requisitos</strong><ul class="info-list">${reqs}</ul></div>
      ${instSha || portSha ? `<div><strong>Verificacion de archivos</strong><div style="display:flex;flex-direction:column;gap:8px;margin-top:6px;">${instSha}${portSha}</div></div>` : ''}
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" data-close="detailsModal">Cerrar</button>
        <button type="button" class="btn btn-primary" data-dl="${esc(app.id)}" data-kind="installer">
          ${hasUrl(app.installer) ? 'Descargar Instalador' : 'Pegar enlace en config.js'}
        </button>
      </div>
    `;
    openModal('detailsModal');
  };

  const handleDownload = (id, kind) => {
    const app = (cfg.apps || []).find((a) => a.id === id);
    if (!app) return;
    const dl = kind === 'portable' ? app.portable : app.installer;
    if (!hasUrl(dl)) {
      closeModal('detailsModal');
      showToast(`Falta pegar la URL de ${app.name} (${kind}) en config.js.`);
      openConfigModal();
      return;
    }
    triggerDownload(dl.url.trim(), dl.file || '');
    showToast(`Iniciando descarga: ${app.name} (${kind})`);
  };

  const downloadSelected = () => {
    const chosen = (cfg.apps || []).filter((a) => selectedIds.has(a.id));
    if (chosen.length === 0) return;
    const ready = chosen.filter((a) => hasUrl(a.installer) || hasUrl(a.portable));
    const missing = chosen.filter((a) => !hasUrl(a.installer) && !hasUrl(a.portable));

    ready.forEach((app, idx) => {
      const target = hasUrl(app.installer) ? app.installer : app.portable;
      setTimeout(() => triggerDownload(target.url.trim(), target.file || ''), idx * 450);
    });

    if (missing.length > 0 && ready.length === 0) {
      showToast(`Faltan enlaces para: ${missing.map((m) => m.name).join(', ')}.`);
      openConfigModal();
    } else if (missing.length > 0) {
      showToast(`Descargando ${ready.length} app(s). Pendientes de enlace: ${missing.map((m) => m.name).join(', ')}.`);
    } else {
      showToast(`Descargando ${ready.length} app(s) seleccionadas...`);
    }
  };

  const openConfigModal = () => {
    const box = document.getElementById('configFields');
    box.innerHTML = (cfg.apps || []).map((a) => `
      <div class="cfg-group" data-cfg-id="${esc(a.id)}">
        <h4>${esc(a.channel)} · ${esc(a.name)}</h4>
        <div class="cfg-grid">
          <label class="cfg-field">URL Instalador (.exe)
            <input type="url" data-k="instUrl" placeholder="https://..." value="${esc(a.installer?.url || '')}" />
          </label>
          <label class="cfg-field">Tamano Instalador (ej. 92 MB)
            <input type="text" data-k="instSize" value="${esc(a.installer?.size || '')}" />
          </label>
          <label class="cfg-field">URL Portable (.exe) (opcional)
            <input type="url" data-k="portUrl" placeholder="https://..." value="${esc(a.portable?.url || '')}" />
          </label>
          <label class="cfg-field">Version
            <input type="text" data-k="version" value="${esc(a.version || '')}" />
          </label>
        </div>
      </div>
    `).join('');
    openModal('configModal');
  };

  const readConfigModal = () => {
    document.querySelectorAll('#configFields .cfg-group').forEach((grp) => {
      const id = grp.dataset.cfgId;
      const app = (cfg.apps || []).find((a) => a.id === id);
      if (!app) return;
      const val = (k) => (grp.querySelector(`[data-k="${k}"]`)?.value || '').trim();
      app.version = val('version') || app.version;
      app.installer = { ...(app.installer || {}), url: val('instUrl'), size: val('instSize') };
      app.portable = { ...(app.portable || {}), url: val('portUrl') };
    });
  };

  // Inicializar eventos
  const savedTheme = (() => { try { return localStorage.getItem('sanctum_portal_theme'); } catch { return null; } })();
  applyTheme(savedTheme || 'dark');
  updateCounts();
  renderCards();

  document.getElementById('themeToggle').addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'silver' : 'dark');
  });

  document.getElementById('heroSelectAll').addEventListener('click', () => {
    (cfg.apps || []).forEach((a) => selectedIds.add(a.id));
    updateCounts();
    renderCards();
    document.getElementById('appsGrid').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  document.getElementById('clearSelection').addEventListener('click', () => {
    selectedIds.clear();
    updateCounts();
    renderCards();
  });

  document.getElementById('downloadBundleBtn').addEventListener('click', downloadSelected);
  document.getElementById('smartScreenBtn').addEventListener('click', () => openModal('helpModal'));
  document.getElementById('openConfigBtn').addEventListener('click', openConfigModal);

  document.getElementById('applyPreviewConfig').addEventListener('click', () => {
    readConfigModal();
    updateCounts();
    renderCards();
    closeModal('configModal');
    showToast('Vista previa actualizada. Recuerda descargar config.js para guardarlo en Netlify.');
  });

  document.getElementById('exportConfigJs').addEventListener('click', () => {
    readConfigModal();
    cfg.brand.updatedAt = new Date().toISOString().slice(0, 10);
    const out = `window.SANCTUM_CONFIG = ${JSON.stringify(cfg, null, 2)};\n`;
    const blob = new Blob([out], { type: 'application/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    triggerDownload(url, 'config.js');
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    updateCounts();
    renderCards();
    showToast('Archivo config.js descargado. Reemplazalo en tu carpeta y sube a Netlify.');
  });

  document.querySelectorAll('.filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      activeFilter = btn.dataset.filter || 'all';
      renderCards();
    });
  });

  document.querySelectorAll('.bus-node').forEach((node) => {
    node.addEventListener('click', () => {
      const id = node.dataset.focus;
      if (id) showDetails(id);
    });
  });

  document.addEventListener('change', (ev) => {
    const pick = ev.target?.dataset?.pick;
    if (!pick) return;
    if (ev.target.checked) selectedIds.add(pick);
    else selectedIds.delete(pick);
    updateCounts();
    renderCards();
  });

  document.addEventListener('click', (ev) => {
    const closeId = ev.target?.dataset?.close;
    if (closeId) { closeModal(closeId); return; }
    if (ev.target.classList?.contains('modal-backdrop')) { ev.target.hidden = true; return; }
    const det = ev.target.closest?.('[data-details]')?.dataset?.details;
    if (det) { showDetails(det); return; }
    const dlBtn = ev.target.closest?.('[data-dl]');
    if (dlBtn) { handleDownload(dlBtn.dataset.dl, dlBtn.dataset.kind || 'installer'); }
  });
})();