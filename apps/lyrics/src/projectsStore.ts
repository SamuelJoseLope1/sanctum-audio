import { ImportedSong, stripChords } from './songImporter';

export type ProjectItemType = 'song' | 'section' | 'bible' | 'media' | 'announcement';

export interface ProjectFolder {
  id: string;
  name: string;
}

export interface ProjectItem {
  id: string;
  type: ProjectItemType;
  title: string;
  subtitle?: string;
  refId?: string;
  color?: string;
  time?: string;
  notes?: string;
  text?: string;
}

export interface ServiceProject {
  id: string;
  folderId: string;
  name: string;
  date: string;
  createdAt: number;
  items: ProjectItem[];
}

export interface ProjectsState {
  folders: ProjectFolder[];
  projects: ServiceProject[];
  activeProjectId: string;
}

const PROJECTS_STORAGE_KEY = 'sanctum_lyrics_projects_v1';

export function pUid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createDefaultProjectsState(songs: ImportedSong[]): ProjectsState {
  const f1: ProjectFolder = { id: 'fld-domingos', name: 'Domingos' };
  const f2: ProjectFolder = { id: 'fld-jovenes', name: 'Jóvenes' };
  const f3: ProjectFolder = { id: 'fld-especiales', name: 'Especiales' };

  const s1 = songs[0];
  const s2 = songs[1];
  const s3 = songs[2];

  const items: ProjectItem[] = [
    { id: 'pi-sec-1', type: 'section', title: 'Bienvenida y Oración', time: '09:00', color: '#0ea5e9', notes: 'Fondo suave mientras entran' },
    { id: 'pi-med-1', type: 'media', title: 'Nebulosa Audio-Reactiva', subtitle: 'Fondo en vivo', refId: 'rx-nebula' }
  ];

  if (s1) items.push({ id: 'pi-s1', type: 'song', title: s1.title, subtitle: `${s1.artist} · Tono ${s1.key}`, refId: s1.id });
  if (s2) items.push({ id: 'pi-s2', type: 'song', title: s2.title, subtitle: `${s2.artist} · Tono ${s2.key}`, refId: s2.id });

  items.push(
    { id: 'pi-sec-2', type: 'section', title: 'Predicación', time: '09:40', color: '#f59e0b', notes: 'Cambiar a plantilla Caja' },
    {
      id: 'pi-b1',
      type: 'bible',
      title: 'Juan 3:16 (RVR1960)',
      subtitle: 'Escritura',
      refId: 'b1',
      text: 'Porque de tal manera amó Dios al mundo,\nque ha dado a su Hijo unigénito,\npara que todo aquel que en él cree,\nno se pierda, mas tenga vida eterna.'
    },
    { id: 'pi-sec-3', type: 'section', title: 'Ministración y Cierre', time: '10:25', color: '#a855f7', notes: 'Luces bajas' }
  );

  if (s3) items.push({ id: 'pi-s3', type: 'song', title: s3.title, subtitle: `${s3.artist} · Tono ${s3.key}`, refId: s3.id });

  const today = new Date().toISOString().slice(0, 10);
  const p1: ServiceProject = {
    id: 'prj-default-1',
    folderId: f1.id,
    name: 'Culto Dominical',
    date: today,
    createdAt: Date.now(),
    items
  };

  return {
    folders: [f1, f2, f3],
    projects: [p1],
    activeProjectId: p1.id
  };
}

export function loadProjectsState(songs: ImportedSong[]): ProjectsState {
  try {
    const raw = localStorage.getItem(PROJECTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.projects) && parsed.projects.length > 0) {
        const folders = Array.isArray(parsed.folders) && parsed.folders.length > 0
          ? parsed.folders
          : [{ id: 'fld-domingos', name: 'Domingos' }];
        const activeProjectId = parsed.projects.some((p: ServiceProject) => p.id === parsed.activeProjectId)
          ? parsed.activeProjectId
          : parsed.projects[0].id;
        return { folders, projects: parsed.projects, activeProjectId };
      }
    }
  } catch {}
  return createDefaultProjectsState(songs);
}

export function saveProjectsState(state: ProjectsState) {
  try {
    localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

export function exportProjectPayload(project: ServiceProject, songs: ImportedSong[]): string {
  const referencedIds = new Set(
    project.items.filter((i) => i.type === 'song' && i.refId).map((i) => i.refId as string)
  );
  const bundledSongs = songs.filter((s) => referencedIds.has(s.id));
  return JSON.stringify(
    {
      format: 'sanctum-project-v1',
      exportedAt: new Date().toISOString(),
      project,
      songs: bundledSongs
    },
    null,
    2
  );
}

export function importProjectJson(
  content: string,
  fileName: string,
  folderId: string,
  existingSongs: ImportedSong[]
): { project: ServiceProject; newSongs: ImportedSong[] } | null {
  try {
    const data = JSON.parse(content);
    const cleanName = fileName.replace(/\.[^.]+$/, '');

    // 1) Formato nativo Sanctum Project
    if (data?.format === 'sanctum-project-v1' && data.project) {
      const newSongs: ImportedSong[] = [];
      const idRemap = new Map<string, string>();
      const existingByTitle = new Map(existingSongs.map((s) => [s.title.toLowerCase(), s.id]));

      if (Array.isArray(data.songs)) {
        for (const s of data.songs) {
          if (!s?.title || !Array.isArray(s.slides)) continue;
          const matchId = existingByTitle.get(String(s.title).toLowerCase());
          if (matchId) {
            idRemap.set(s.id, matchId);
          } else {
            const freshId = pUid('song-imp');
            idRemap.set(s.id, freshId);
            newSongs.push({ ...s, id: freshId });
          }
        }
      }

      const prj: ServiceProject = {
        id: pUid('prj'),
        folderId,
        name: String(data.project.name || cleanName),
        date: String(data.project.date || new Date().toISOString().slice(0, 10)),
        createdAt: Date.now(),
        items: Array.isArray(data.project.items)
          ? data.project.items.map((it: ProjectItem) => ({
              ...it,
              id: pUid('pi'),
              refId: it.type === 'song' && it.refId && idRemap.has(it.refId) ? idRemap.get(it.refId) : it.refId
            }))
          : []
      };
      return { project: prj, newSongs };
    }

    // 2) Formato FreeShow .project ({ project: { name, shows: [...] }, shows: { id: {...} } })
    if (data?.project && Array.isArray(data.project.shows)) {
      const newSongs: ImportedSong[] = [];
      const fsIdToSong = new Map<string, ImportedSong>();

      if (data.shows && typeof data.shows === 'object') {
        Object.entries(data.shows).forEach(([fsId, showObj]: [string, any]) => {
          if (!showObj || typeof showObj !== 'object' || !showObj.slides) return;
          const slidesMap = showObj.slides;
          const orderedIds: string[] = [];
          const activeLayout = showObj.settings?.activeLayout;
          const layout = (activeLayout && showObj.layouts?.[activeLayout]) || (showObj.layouts ? Object.values(showObj.layouts)[0] : null);
          if (layout && Array.isArray((layout as any).slides)) {
            (layout as any).slides.forEach((entry: any) => {
              if (!entry?.id || entry.disabled) return;
              const parent = slidesMap[entry.id];
              if (!parent) return;
              orderedIds.push(entry.id);
              if (Array.isArray(parent.children)) {
                parent.children.forEach((cid: string) => {
                  if (slidesMap[cid] && !entry.children?.[cid]?.disabled) orderedIds.push(cid);
                });
              }
            });
          }
          const ids = orderedIds.length ? orderedIds : Object.keys(slidesMap);
          const slides = ids
            .map((sid, idx) => {
              const sl = slidesMap[sid];
              const lines: string[] = [];
              if (Array.isArray(sl?.items)) {
                sl.items.forEach((it: any) => {
                  if (Array.isArray(it?.lines)) {
                    it.lines.forEach((ln: any) => {
                      if (Array.isArray(ln?.text)) {
                        const txt = ln.text.map((t: any) => t?.value || '').join('').trim();
                        if (txt) lines.push(stripChords(txt));
                      }
                    });
                  }
                });
              }
              const joined = lines.join('\n').trim();
              return joined ? { id: pUid(`fsp-${idx}`), label: String(sl?.group || `Parte ${idx + 1}`), text: joined } : null;
            })
            .filter(Boolean) as ImportedSong['slides'];

          if (slides.length > 0) {
            const song: ImportedSong = {
              id: pUid('song-fsp'),
              title: String(showObj.name || 'Show FreeShow').trim(),
              artist: String(showObj.meta?.artist || showObj.meta?.author || 'FreeShow').trim(),
              key: 'C',
              slides
            };
            newSongs.push(song);
            fsIdToSong.set(fsId, song);
          }
        });
      }

      const items: ProjectItem[] = [];
      for (const entry of data.project.shows) {
        if (!entry) continue;
        if (entry.type === 'section') {
          items.push({
            id: pUid('pi'),
            type: 'section',
            title: String(entry.name || 'Sección'),
            color: entry.color || '#6366f1',
            notes: entry.notes || ''
          });
        } else {
          const song = fsIdToSong.get(entry.id);
          if (song) {
            items.push({
              id: pUid('pi'),
              type: 'song',
              title: song.title,
              subtitle: `${song.artist} · Tono ${song.key}`,
              refId: song.id
            });
          }
        }
      }

      return {
        project: {
          id: pUid('prj-fs'),
          folderId,
          name: String(data.project.name || cleanName),
          date: new Date().toISOString().slice(0, 10),
          createdAt: Date.now(),
          items
        },
        newSongs
      };
    }
  } catch (err) {
    console.error('Error importando proyecto:', err);
  }
  return null;
}