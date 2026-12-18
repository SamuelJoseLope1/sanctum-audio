export interface ImportedSlide {
  id: string;
  label: string;
  text: string;
  chordsText?: string;
  refText?: string;
}

export interface ImportedSong {
  id: string;
  title: string;
  artist: string;
  key: string;
  slides: ImportedSlide[];
}

const SONGS_STORAGE_KEY = 'sanctum_lyrics_songs_v1';

const NOTES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_TO_SHARP: Record<string, string> = {
  Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#'
};

export function stripChords(input: string): string {
  return String(input || '')
    .replace(/\[[^\]]+\]/g, '')
    .replace(/[ \t]+/g, ' ')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .join('\n')
    .trim();
}

export function transposeKey(keyStr: string, semitones: number): string {
  if (!semitones) return keyStr;
  return keyStr.replace(/^([A-G][#b]?)(.*)$/, (_m, root: string, rest: string) => {
    const norm = FLAT_TO_SHARP[root] || root;
    const idx = NOTES_SHARP.indexOf(norm);
    if (idx < 0) return keyStr;
    const next = NOTES_SHARP[(idx + semitones + 120) % 12];
    if (rest.includes('/')) {
      const [main, bass] = rest.split('/');
      return `${next}${main}/${transposeKey(bass, semitones)}`;
    }
    return `${next}${rest}`;
  });
}

export function transposeChordsText(textWithChords: string, semitones: number): string {
  if (!semitones) return textWithChords;
  return textWithChords.replace(/\[([^\]]+)\]/g, (_m, ch: string) => `[${transposeKey(ch.trim(), semitones)}]`);
}

export function loadSavedSongs(fallback: ImportedSong[]): ImportedSong[] {
  try {
    const raw = localStorage.getItem(SONGS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((s: ImportedSong) => ({
        ...s,
        artist: sanitizeArtist(s.artist),
        key: sanitizeKey(s.key)
      }));
    }
  } catch {}
  return fallback;
}

export function saveSongs(songs: ImportedSong[]) {
  try {
    localStorage.setItem(SONGS_STORAGE_KEY, JSON.stringify(songs));
  } catch {}
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function decodeHtml(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '');
}

function looksLikeGarbageId(raw: string, forbiddenId?: string): boolean {
  const s = raw.trim();
  if (!s) return true;
  if (forbiddenId && s.toLowerCase() === forbiddenId.toLowerCase()) return true;
  if (/[%{}|\\<>]/.test(s)) return true;
  if (!s.includes(' ') && s.length >= 6 && /[0-9]/.test(s) && /[a-z]/i.test(s) && !/^[A-G][#b]?m?7?$/i.test(s)) {
    const digits = (s.match(/[0-9]/g) || []).length;
    const nonWord = (s.match(/[^a-zA-Z0-9\sáéíóúñÁÉÍÓÚÑ'-]/g) || []).length;
    if (digits >= 2 || nonWord >= 1) return true;
  }
  return false;
}

function sanitizeKey(raw: unknown): string {
  const s = String(raw || '').trim();
  const m = s.match(/^([A-G][#b]?(?:m|min|maj)?)(?:\s|$)/i);
  if (!m) return 'C';
  return m[1][0].toUpperCase() + m[1].slice(1);
}

function sanitizeArtist(raw: unknown, forbiddenId?: string): string {
  const s = decodeHtml(String(raw || '')).replace(/\([^)]*%[^)]*\)/g, '').trim();
  if (!s || looksLikeGarbageId(s, forbiddenId)) return 'Importada';
  return s.slice(0, 60);
}

function sanitizeTitle(raw: unknown, fallback: string, forbiddenId?: string): string {
  const s = decodeHtml(String(raw || '')).trim();
  if (!s || looksLikeGarbageId(s, forbiddenId)) return fallback || 'Canción Importada';
  return s;
}

function mapFreeShowGroup(groupRaw: unknown, globalGroupRaw: unknown, fallbackIdx: number): string {
  const g = String(groupRaw || '').trim();
  const gg = String(globalGroupRaw || '').trim().toLowerCase();
  if (g && !looksLikeGarbageId(g)) {
    const gl = g.toLowerCase();
    if (gl === 'verse') return 'Verso';
    if (gl === 'chorus') return 'Coro';
    if (gl === 'bridge') return 'Puente';
    if (gl === 'pre_chorus' || gl === 'pre-chorus') return 'Pre-Coro';
    if (gl === 'outro') return 'Final';
    return g;
  }
  if (gg.includes('pre')) return 'Pre-Coro';
  if (gg.includes('chorus') || gg.includes('coro')) return 'Coro';
  if (gg.includes('bridge') || gg.includes('puente')) return 'Puente';
  if (gg.includes('tag')) return 'Tag';
  if (gg.includes('intro')) return 'Intro';
  if (gg.includes('outro') || gg.includes('end')) return 'Final';
  if (gg.includes('verse') || gg.includes('verso')) return 'Verso';
  return `Parte ${fallbackIdx + 1}`;
}

function extractFreeShowSlideContent(sl: any): { text: string; chordsText?: string } {
  const cleanLines: string[] = [];
  const chordLines: string[] = [];
  let hasAnyChord = false;

  if (Array.isArray(sl?.items)) {
    for (const item of sl.items) {
      if (!item || typeof item !== 'object') continue;
      if (item.type && item.type !== 'text' && item.type !== 'textbox') continue;
      if (!Array.isArray(item.lines)) continue;

      for (const line of item.lines) {
        if (!Array.isArray(line?.text)) continue;
        const rawLine = decodeHtml(
          line.text.map((t: any) => (typeof t?.value === 'string' ? t.value : '')).join('')
        ).trim();
        if (!rawLine) continue;

        cleanLines.push(stripChords(rawLine));

        if (Array.isArray(line.chords) && line.chords.length > 0) {
          hasAnyChord = true;
          const sorted = [...line.chords]
            .filter((c: any) => c && c.key)
            .sort((a: any, b: any) => (Number(b.pos) || 0) - (Number(a.pos) || 0));
          let withChords = rawLine;
          for (const ch of sorted) {
            const pos = Math.max(0, Math.min(withChords.length, Number(ch.pos) || 0));
            withChords = withChords.slice(0, pos) + `[${String(ch.key).trim()}]` + withChords.slice(pos);
          }
          chordLines.push(withChords);
        } else {
          if (/\[[A-G][#b]?[^\]]*\]/.test(rawLine)) hasAnyChord = true;
          chordLines.push(rawLine);
        }
      }
    }
  }

  const text = cleanLines.join('\n').trim();
  const chordsText = hasAnyChord ? chordLines.join('\n').trim() : undefined;
  return { text, chordsText };
}

function extractFreeShowObject(obj: any, fallbackTitle: string, rootId?: string): ImportedSong | null {
  if (!obj || typeof obj !== 'object') return null;
  const slidesMap = obj.slides;
  if (!slidesMap || typeof slidesMap !== 'object' || Array.isArray(slidesMap)) return null;

  const title = sanitizeTitle(obj.name || obj.meta?.title, fallbackTitle, rootId);
  const artist = sanitizeArtist(
    obj.meta?.artist || obj.meta?.author || obj.meta?.composer || obj.meta?.publisher || 'FreeShow',
    rootId
  );
  const key = sanitizeKey(obj.meta?.key);

  const orderedEntries: Array<{ sid: string; parentLabel: string }> = [];

  if (obj.layouts && typeof obj.layouts === 'object') {
    const activeLayoutId = obj.settings?.activeLayout;
    const layout =
      (activeLayoutId && obj.layouts[activeLayoutId]) ||
      obj.layouts[Object.keys(obj.layouts)[0]];

    if (Array.isArray(layout?.slides)) {
      layout.slides.forEach((entry: any, idx: number) => {
        if (!entry?.id || entry.disabled === true) return;
        const parentSlide = slidesMap[entry.id];
        if (!parentSlide) return;

        const parentLabel = mapFreeShowGroup(parentSlide.group, parentSlide.globalGroup, idx);
        orderedEntries.push({ sid: entry.id, parentLabel });

        if (Array.isArray(parentSlide.children)) {
          parentSlide.children.forEach((childId: string) => {
            if (!slidesMap[childId]) return;
            const childMeta = entry.children?.[childId];
            if (childMeta?.disabled === true) return;
            orderedEntries.push({ sid: childId, parentLabel });
          });
        }
      });
    }
  }

  if (orderedEntries.length === 0) {
    const childIdSet = new Set<string>();
    Object.values(slidesMap).forEach((sl: any) => {
      if (Array.isArray(sl?.children)) {
        sl.children.forEach((cid: string) => childIdSet.add(cid));
      }
    });

    const visited = new Set<string>();
    Object.keys(slidesMap).forEach((sid, idx) => {
      if (childIdSet.has(sid) || visited.has(sid)) return;
      const parentSlide = slidesMap[sid];
      const parentLabel = mapFreeShowGroup(parentSlide?.group, parentSlide?.globalGroup, idx);
      orderedEntries.push({ sid, parentLabel });
      visited.add(sid);
      if (Array.isArray(parentSlide?.children)) {
        parentSlide.children.forEach((cid: string) => {
          if (slidesMap[cid] && !visited.has(cid)) {
            orderedEntries.push({ sid: cid, parentLabel });
            visited.add(cid);
          }
        });
      }
    });

    Object.keys(slidesMap).forEach((sid, idx) => {
      if (!visited.has(sid)) {
        orderedEntries.push({
          sid,
          parentLabel: mapFreeShowGroup(slidesMap[sid]?.group, slidesMap[sid]?.globalGroup, idx)
        });
      }
    });
  }

  const slides: ImportedSlide[] = [];
  orderedEntries.forEach(({ sid, parentLabel }, idx) => {
    const sl = slidesMap[sid];
    if (!sl) return;
    const { text, chordsText } = extractFreeShowSlideContent(sl);
    if (!text) return;
    const label = sl.group && !looksLikeGarbageId(String(sl.group))
      ? mapFreeShowGroup(sl.group, sl.globalGroup, idx)
      : parentLabel;
    slides.push({
      id: uid(`fs-${idx}`),
      label,
      text,
      chordsText
    });
  });

  if (slides.length === 0) return null;
  return { id: uid('song-fs'), title, artist, key, slides };
}

function parseFreeShow(content: string, fileName: string): ImportedSong[] {
  const cleanName = fileName.replace(/\.[^.]+$/, '');
  const data = JSON.parse(content);
  const results: ImportedSong[] = [];

  if (Array.isArray(data) && data.length >= 2 && typeof data[1] === 'object' && data[1]?.slides) {
    const one = extractFreeShowObject(data[1], cleanName, typeof data[0] === 'string' ? data[0] : undefined);
    if (one) results.push(one);
    return results;
  }

  if (data && typeof data === 'object' && data.shows && typeof data.shows === 'object') {
    Object.entries(data.shows).forEach(([id, val]: [string, any]) => {
      const one = extractFreeShowObject(val, cleanName, id);
      if (one) results.push(one);
    });
    if (results.length > 0) return results;
  }

  if (data && typeof data === 'object' && data.slides && !Array.isArray(data)) {
    const one = extractFreeShowObject(data, cleanName);
    if (one) results.push(one);
    return results;
  }

  if (Array.isArray(data) && data.length > 0 && data[0]?.title && Array.isArray(data[0]?.slides)) {
    return data.map((s: any, idx: number) => ({
      id: uid(`bk-${idx}`),
      title: sanitizeTitle(s.title, `${cleanName} ${idx + 1}`),
      artist: sanitizeArtist(s.artist),
      key: sanitizeKey(s.key),
      slides: (s.slides || []).map((sl: any, si: number) => ({
        id: uid(`bksl-${si}`),
        label: String(sl.label || `Parte ${si + 1}`),
        text: stripChords(String(sl.text || '')),
        chordsText: sl.chordsText ? String(sl.chordsText) : undefined
      })).filter((sl: ImportedSlide) => Boolean(sl.text))
    })).filter((s: ImportedSong) => s.slides.length > 0);
  }

  if (data && typeof data === 'object' && !Array.isArray(data)) {
    Object.entries(data).forEach(([id, val]: [string, any]) => {
      const one = extractFreeShowObject(val, cleanName, id);
      if (one) results.push(one);
    });
  }

  if (Array.isArray(data)) {
    data.forEach((item: any, idx: number) => {
      const one = extractFreeShowObject(item, `${cleanName} ${idx + 1}`);
      if (one) results.push(one);
    });
  }

  return results;
}

function stripRtf(rtf: string): string {
  let text = rtf;
  text = text.replace(/\\'([0-9a-fA-F]{2})/g, (_m, hex) => {
    try { return String.fromCharCode(parseInt(hex, 16)); } catch { return ''; }
  });
  text = text.replace(/\\par[d]?/g, '\n').replace(/\\line/g, '\n');
  text = text.replace(/\{\\(?:fonttbl|colortbl|stylesheet|info|expandedcolortbl)[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g, '');
  text = text.replace(/\\[a-zA-Z]+-?\d* ?/g, '');
  text = text.replace(/[{}]/g, '');
  return text.split('\n').map((l) => l.trim()).filter(Boolean).join('\n').trim();
}

function parseProPresenterXml(content: string, fileName: string): ImportedSong[] {
  const cleanName = fileName.replace(/\.[^.]+$/, '');
  const doc = new DOMParser().parseFromString(content, 'text/xml');
  const root = doc.documentElement;
  const title = sanitizeTitle(root.getAttribute('CCLISongTitle') || root.getAttribute('title'), cleanName);
  const artist = sanitizeArtist(root.getAttribute('CCLIAuthor') || root.getAttribute('artist') || 'ProPresenter');
  const slides: ImportedSlide[] = [];

  Array.from(doc.querySelectorAll('RVDisplaySlide')).forEach((sl, idx) => {
    const label = sl.getAttribute('label') || `Diapositiva ${idx + 1}`;
    const rtfEl = sl.querySelector('NSString[rvXMLIvarName="RTFData"]');
    let txt = '';
    if (rtfEl?.textContent) {
      try { txt = stripRtf(atob(rtfEl.textContent.trim())); } catch { txt = rtfEl.textContent.trim(); }
    }
    if (!txt) {
      const plainEl = sl.querySelector('NSString[rvXMLIvarName="PlainText"]');
      if (plainEl?.textContent) {
        try { txt = atob(plainEl.textContent.trim()); } catch { txt = plainEl.textContent.trim(); }
      }
    }
    if (txt.trim()) slides.push({ id: uid(`pro-${idx}`), label, text: txt.trim() });
  });

  if (slides.length === 0) return [];
  return [{ id: uid('song-pro'), title, artist, key: 'C', slides }];
}

function parseGenericXmlSong(content: string, fileName: string): ImportedSong[] {
  const cleanName = fileName.replace(/\.[^.]+$/, '');
  const doc = new DOMParser().parseFromString(content, 'text/xml');
  if (doc.querySelector('RVDisplaySlide')) return parseProPresenterXml(content, fileName);

  const title = sanitizeTitle(doc.querySelector('titles > title, title')?.textContent, cleanName);
  const artist = sanitizeArtist(doc.querySelector('authors > author, author')?.textContent || 'XML');
  const key = sanitizeKey(doc.querySelector('key')?.textContent);
  const slides: ImportedSlide[] = [];

  const verses = Array.from(doc.querySelectorAll('lyrics > verse, verse'));
  if (verses.length > 0) {
    verses.forEach((v, idx) => {
      const lbl = v.getAttribute('name') || `Parte ${idx + 1}`;
      const txt = (v.textContent || '').trim();
      if (txt) slides.push({ id: uid(`xml-${idx}`), label: lbl, text: txt });
    });
  } else {
    const rawLyrics = doc.querySelector('lyrics')?.textContent || '';
    if (rawLyrics.trim()) {
      rawLyrics.split(/(?=\[[^\]]+\])/).forEach((sec, idx) => {
        const lines = sec.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        if (!lines.length) return;
        let label = `Parte ${idx + 1}`;
        let start = 0;
        if (lines[0].startsWith('[') && lines[0].endsWith(']')) {
          label = lines[0].slice(1, -1);
          start = 1;
        }
        const lyricLines = lines.slice(start).filter((l) => !l.startsWith('.')).map((l) => l.replace(/^\s+/, ''));
        if (lyricLines.length) slides.push({ id: uid(`os-${idx}`), label, text: lyricLines.join('\n') });
      });
    }
  }

  if (slides.length === 0) return [];
  return [{ id: uid('song-xml'), title, artist, key, slides }];
}

function parseChordPro(content: string, fileName: string): ImportedSong[] {
  let title = fileName.replace(/\.[^.]+$/, '');
  let artist = 'ChordPro';
  let key = 'C';

  const tMatch = content.match(/\{(?:title|t)\s*:\s*([^}]+)\}/i);
  if (tMatch) title = sanitizeTitle(tMatch[1], title);
  const aMatch = content.match(/\{(?:artist|a|subtitle|st)\s*:\s*([^}]+)\}/i);
  if (aMatch) artist = sanitizeArtist(aMatch[1]);
  const kMatch = content.match(/\{key\s*:\s*([^}]+)\}/i);
  if (kMatch) key = sanitizeKey(kMatch[1]);

  const withChords = content
    .replace(/\{(?:start_of_chorus|soc)\}/gi, '\nCoro\n')
    .replace(/\{(?:end_of_chorus|eoc)\}/gi, '\n\n')
    .replace(/\{(?:start_of_bridge|sob)\}/gi, '\nPuente\n')
    .replace(/\{(?:end_of_bridge|eob)\}/gi, '\n\n')
    .replace(/\{[^}]+\}/g, '');

  const blocks = withChords.split(/\r?\n\s*\r?\n/).map((b) => b.trim()).filter(Boolean);
  const slides: ImportedSlide[] = blocks.map((b, idx) => {
    const lines = b.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const hasHeader = lines.length > 1 && !lines[0].includes('[') && lines[0].length < 24;
    const body = hasHeader ? lines.slice(1).join('\n') : lines.join('\n');
    const clean = stripChords(body);
    return {
      id: uid(`cho-${idx}`),
      label: hasHeader ? lines[0] : `Parte ${idx + 1}`,
      text: clean,
      chordsText: body.includes('[') ? body : undefined
    };
  }).filter((s) => Boolean(s.text));

  if (slides.length === 0) return [];
  return [{ id: uid('song-cho'), title, artist, key, slides }];
}

function parsePlainText(content: string, fileName: string): ImportedSong[] {
  const title = fileName.replace(/\.[^.]+$/, '');
  const blocks = content.split(/\r?\n\s*\r?\n/).map((b) => b.trim()).filter(Boolean);
  const slides: ImportedSlide[] = blocks.map((b, idx) => {
    const lines = b.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const hasHeader =
      lines.length > 1 &&
      /^(verso|coro|puente|pre[- ]?coro|intro|final|outro|tag|parte|verse|chorus|bridge)/i.test(lines[0]);
    const body = hasHeader ? lines.slice(1).join('\n') : lines.join('\n');
    return {
      id: uid(`txt-${idx}`),
      label: hasHeader ? lines[0] : `Parte ${idx + 1}`,
      text: stripChords(body),
      chordsText: body.includes('[') ? body : undefined
    };
  });

  return [{
    id: uid('song-txt'),
    title,
    artist: 'Importada',
    key: 'C',
    slides: slides.length ? slides : [{ id: uid('txt-0'), label: 'Verso 1', text: stripChords(content) }]
  }];
}

export async function parseSongFiles(files: FileList): Promise<ImportedSong[]> {
  const imported: ImportedSong[] = [];
  for (const file of Array.from(files)) {
    try {
      const content = await file.text();
      const ext = file.name.split('.').pop()?.toLowerCase() || 'txt';
      if (ext === 'show' || ext === 'json' || ext === 'project') {
        imported.push(...parseFreeShow(content, file.name));
      } else if (ext === 'pro6' || ext === 'pro5' || ext === 'pro4') {
        imported.push(...parseProPresenterXml(content, file.name));
      } else if (ext === 'xml') {
        imported.push(...parseGenericXmlSong(content, file.name));
      } else if (ext === 'cho' || ext === 'chopro' || ext === 'crd') {
        imported.push(...parseChordPro(content, file.name));
      } else {
        imported.push(...parsePlainText(content, file.name));
      }
    } catch (err) {
      console.error('Error importando archivo:', file.name, err);
    }
  }
  return imported;
}