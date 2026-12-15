import Dexie, { Table } from 'dexie';
import { SongDTO, SetlistDTO } from '@sanctum/shared';

export interface CachedAudioBlob {
  fileKey: string;
  songId: string;
  blob: Blob;
  sizeBytes: number;
  cachedAt: number;
}

export interface CachedSongRecord {
  id: string;
  organizationId: string;
  data: SongDTO;
  updatedAt: number;
}

export interface CachedSetlistRecord {
  id: string;
  organizationId: string;
  data: SetlistDTO;
  updatedAt: number;
}

class SanctumOfflineDB extends Dexie {
  audioBlobs!: Table<CachedAudioBlob, string>;
  songs!: Table<CachedSongRecord, string>;
  setlists!: Table<CachedSetlistRecord, string>;

  constructor() {
    super('SanctumAudioOfflineDB');
    this.version(1).stores({
      audioBlobs: 'fileKey, songId, cachedAt',
      songs: 'id, organizationId, updatedAt',
      setlists: 'id, organizationId, updatedAt'
    });
  }
}

export class OfflineStorageService {
  private db = new SanctumOfflineDB();

  async saveSongMetadata(song: SongDTO): Promise<void> {
    await this.db.songs.put({
      id: song.id,
      organizationId: song.organizationId,
      data: song,
      updatedAt: Date.now()
    });
  }

  async getCachedSongs(organizationId: string): Promise<SongDTO[]> {
    const records = await this.db.songs.where('organizationId').equals(organizationId).toArray();
    return records.map((r) => r.data);
  }

  async saveSetlist(setlist: SetlistDTO): Promise<void> {
    await this.db.setlists.put({
      id: setlist.id,
      organizationId: setlist.organizationId,
      data: setlist,
      updatedAt: Date.now()
    });
  }

  async getCachedSetlists(organizationId: string): Promise<SetlistDTO[]> {
    const records = await this.db.setlists.where('organizationId').equals(organizationId).toArray();
    return records.map((r) => r.data);
  }

  async downloadAndCacheSong(
    song: SongDTO,
    onProgress?: (loadedTracks: number, totalTracks: number) => void
  ): Promise<void> {
    await this.saveSongMetadata(song);
    let completed = 0;
    const total = song.tracks.length;

    for (const track of song.tracks) {
      const existing = await this.db.audioBlobs.get(track.fileKey);
      if (!existing && track.fileUrl) {
        const res = await fetch(track.fileUrl);
        if (!res.ok) throw new Error(`Error descargando pista ${track.name}`);
        const blob = await res.blob();
        await this.db.audioBlobs.put({
          fileKey: track.fileKey,
          songId: song.id,
          blob,
          sizeBytes: blob.size,
          cachedAt: Date.now()
        });
      }
      completed++;
      onProgress?.(completed, total);
    }
  }

  async getAudioArrayBuffer(fileKey: string, fallbackUrl?: string): Promise<ArrayBuffer> {
    const cached = await this.db.audioBlobs.get(fileKey);
    if (cached) {
      return await cached.blob.arrayBuffer();
    }
    if (!fallbackUrl) {
      throw new Error(`Archivo ${fileKey} no disponible offline y sin URL de red.`);
    }
    const response = await fetch(fallbackUrl);
    if (!response.ok) throw new Error(`Fallo al descargar stream de audio: ${response.statusText}`);
    return await response.arrayBuffer();
  }

  async isSongCachedOffline(song: SongDTO): Promise<boolean> {
    if (song.tracks.length === 0) return false;
    for (const track of song.tracks) {
      const found = await this.db.audioBlobs.get(track.fileKey);
      if (!found) return false;
    }
    return true;
  }

  async getStorageStats(): Promise<{ totalBytes: number; songsCount: number; tracksCount: number }> {
    const blobs = await this.db.audioBlobs.toArray();
    const totalBytes = blobs.reduce((acc, b) => acc + b.sizeBytes, 0);
    const songsCount = await this.db.songs.count();
    return { totalBytes, songsCount, tracksCount: blobs.length };
  }

  async purgeSongCache(songId: string): Promise<void> {
    await this.db.audioBlobs.where('songId').equals(songId).delete();
    await this.db.songs.delete(songId);
  }
}

export const offlineStorage = new OfflineStorageService();
