import { applyOutputDeviceToMedia } from './audioOutputRouter';



export interface FastStemTrack {

  id: string;

  name: string;

  url: string;

  audio: HTMLAudioElement;

}



export class FastSequencePlayer {

  private tracks: FastStemTrack[] = [];

  private outputDeviceId = 'default';



  async setOutputDevice(deviceId: string): Promise<void> {

    this.outputDeviceId = deviceId || 'default';

    await Promise.all(

      this.tracks.map((t) => applyOutputDeviceToMedia(t.audio, this.outputDeviceId))

    );

  }



  loadFilesInstantly(files: FileList | File[]): FastStemTrack[] {

    this.stopAndClear();

    const list = Array.from(files || []);

    this.tracks = list.map((file, idx) => {

      const url = URL.createObjectURL(file);

      const audio = new Audio();

      audio.preload = 'auto';

      audio.src = url;

      applyOutputDeviceToMedia(audio, this.outputDeviceId);

      return {

        id: 'stem-' + idx + '-' + Date.now(),

        name: file.name,

        url,

        audio

      };

    });

    return this.tracks;

  }



  async playAll(): Promise<void> {

    await Promise.all(

      this.tracks.map(async (t) => {

        try {

          await applyOutputDeviceToMedia(t.audio, this.outputDeviceId);

          await t.audio.play();

        } catch {}

      })

    );

  }



  pauseAll(): void {

    this.tracks.forEach((t) => {

      try {

        t.audio.pause();

      } catch {}

    });

  }



  stopAndClear(): void {

    this.tracks.forEach((t) => {

      try {

        t.audio.pause();

        t.audio.currentTime = 0;

        URL.revokeObjectURL(t.url);

      } catch {}

    });

    this.tracks = [];

  }

}



export function broadcastSongSync(songTitle: string, key = 'C', bpm = 120): void {

  try {

    const ch = new BroadcastChannel('sanctum-sync');

    ch.postMessage({ type: 'SONG_SYNC', songTitle, key, bpm });

    ch.close();

  } catch {}

}

