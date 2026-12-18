import React, { useEffect, useRef, useState } from 'react';
import { Link2, Monitor, Radio, RefreshCw, X } from 'lucide-react';

interface HubStatus {
  connected: boolean;
  songTitle?: string;
  songKey?: string;
  bpm?: number;
}

export function SanctumLinkWidget() {
  const [hubUrl, setHubUrl] = useState<string>(
    () => localStorage.getItem('sanctum_link_hub_url') || 'http://127.0.0.1:9800'
  );
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<HubStatus>({ connected: false });
  const [screensOpen, setScreensOpen] = useState<number>(0);
  const [totalScreens, setTotalScreens] = useState<number>(3);
  const lastLiveRef = useRef<any>(null);

  const cleanUrl = hubUrl.replace(/\/+$/, '');

  useEffect(() => {
    localStorage.setItem('sanctum_link_hub_url', cleanUrl);
    let es: EventSource | null = null;
    let alive = true;

    const parseHubData = (data: any) => {
      if (!alive || !data) return;
      setStatus({
        connected: true,
        songTitle: data.song?.title || data.activeSong?.title || data.title || data.currentSong || '',
        songKey: data.song?.key || data.activeSong?.key || data.key || '',
        bpm: Number(data.song?.bpm || data.activeSong?.bpm || data.bpm || 0) || undefined
      });
    };

    const sendHeartbeat = async () => {
      try {
        const res = await fetch(`${cleanUrl}/api/link/presence`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            app: 'lyrics',
            name: 'Sanctum Lyrics',
            port: 9876,
            screensOpen,
            totalScreens,
            live: lastLiveRef.current
          })
        });
        if (res.ok) {
          const json = await res.json().catch(() => null);
          if (json) parseHubData(json);
          else setStatus((prev) => ({ ...prev, connected: true }));
          return;
        }
      } catch {}
      try {
        const stRes = await fetch(`${cleanUrl}/api/link/status`);
        if (stRes.ok) {
          const json = await stRes.json().catch(() => null);
          parseHubData(json || {});
          return;
        }
      } catch {}
      if (alive) setStatus((prev) => ({ ...prev, connected: false }));
    };

    try {
      es = new EventSource(`${cleanUrl}/api/link/events`);
      es.onopen = () => { if (alive) setStatus((prev) => ({ ...prev, connected: true })); };
      es.onmessage = (ev) => { try { parseHubData(JSON.parse(ev.data)); } catch {} };
    } catch {}

    sendHeartbeat();
    const timer = window.setInterval(sendHeartbeat, 4000);
    return () => {
      alive = false;
      window.clearInterval(timer);
      try { es?.close(); } catch {}
    };
  }, [cleanUrl, screensOpen, totalScreens]);

  useEffect(() => {
    const onLive = (ev: Event) => {
      const detail = (ev as CustomEvent).detail || {};
      lastLiveRef.current = detail;
      if (typeof detail.screensOpen === 'number') setScreensOpen(detail.screensOpen);
      if (typeof detail.totalScreens === 'number') setTotalScreens(detail.totalScreens);
      fetch(`${cleanUrl}/api/link/lyrics`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ app: 'lyrics', ...detail, updatedAt: Date.now() })
      }).catch(() => {});
    };
    window.addEventListener('sanctum-lyrics-live', onLive);
    return () => window.removeEventListener('sanctum-lyrics-live', onLive);
  }, [cleanUrl]);

  return (
    <div className="fixed bottom-3 left-3 z-[9990] select-none font-sans">
      {open && (
        <div className="mb-2 w-72 rounded-xl bg-[#0c111d]/95 border border-white/15 shadow-2xl p-3 text-slate-100 backdrop-blur-md space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-black">
              <Radio className={`w-3.5 h-3.5 ${status.connected ? 'text-emerald-400' : 'text-amber-400'}`} />
              <span>Sanctum Link Hub</span>
            </div>
            <button onClick={() => setOpen(false)} className="p-0.5 rounded hover:bg-white/10">
              <X className="w-3.5 h-3.5 text-slate-400" />
            </button>
          </div>
          <div className="text-[11px] flex items-center justify-between bg-black/35 px-2.5 py-1.5 rounded-lg border border-white/10">
            <span className="text-slate-400">Estado</span>
            <span className={`font-bold ${status.connected ? 'text-emerald-400' : 'text-amber-300'}`}>
              {status.connected ? 'Conectado a Director' : 'Esperando Director (:9800)'}
            </span>
          </div>
          <div className="text-[11px] flex items-center justify-between bg-black/35 px-2.5 py-1.5 rounded-lg border border-white/10">
            <span className="text-slate-400 flex items-center gap-1">
              <Monitor className="w-3 h-3 text-indigo-400" /> Pantallas Ilimitadas
            </span>
            <span className="font-bold text-indigo-300">{screensOpen} abiertas / {totalScreens}</span>
          </div>
          {status.songTitle && (
            <div className="bg-indigo-500/15 border border-indigo-400/30 rounded-lg px-2.5 py-1.5">
              <div className="text-[9px] uppercase font-black text-indigo-300">En Director ahora</div>
              <div className="text-xs font-bold truncate">{status.songTitle}</div>
              {(status.songKey || status.bpm) && (
                <div className="text-[10px] text-slate-300">
                  {status.songKey ? `Tono: ${status.songKey}` : ''} {status.bpm ? `· ${status.bpm} BPM` : ''}
                </div>
              )}
            </div>
          )}
          <div>
            <label className="block text-[9px] uppercase font-bold text-slate-400 mb-1">URL del Hub</label>
            <div className="flex gap-1">
              <input
                value={hubUrl}
                onChange={(e) => setHubUrl(e.target.value)}
                className="flex-1 px-2 py-1 rounded bg-black/40 border border-white/15 text-[11px] font-mono outline-none focus:border-indigo-400"
              />
              <button onClick={() => setHubUrl('http://127.0.0.1:9800')} className="px-2 rounded bg-white/10 hover:bg-white/20">
                <RefreshCw className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>
      )}

      <button
        onClick={() => setOpen((v) => !v)}
        className={`px-2.5 py-1.5 rounded-full border shadow-lg text-[11px] font-black flex items-center gap-1.5 backdrop-blur-md transition ${
          status.connected
            ? 'bg-emerald-950/90 border-emerald-500/50 text-emerald-200'
            : 'bg-[#0f1626]/90 border-white/15 text-slate-300'
        }`}
      >
        <img src="./logo.svg" alt="" className="w-4 h-4 rounded" />
        <Link2 className="w-3 h-3" />
        <span>Sanctum Link</span>
        <span className="px-1.5 rounded-full bg-black/40 text-[10px] text-indigo-300">{screensOpen}/{totalScreens}</span>
      </button>
    </div>
  );
}