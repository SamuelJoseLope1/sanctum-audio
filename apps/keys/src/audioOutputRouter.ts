export interface AudioSinkDevice {

  deviceId: string;

  label: string;

}



export async function listAudioOutputDevices(): Promise<AudioSinkDevice[]> {

  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {

    return [{ deviceId: 'default', label: 'Salida predeterminada del sistema' }];

  }

  try {

    const devices = await navigator.mediaDevices.enumerateDevices();

    const outputs = devices

      .filter((d) => d.kind === 'audiooutput')

      .map((d, i) => ({

        deviceId: d.deviceId || 'default',

        label: d.label && d.label.trim().length > 0 ? d.label : 'Salida de audio #' + (i + 1)

      }));

    if (outputs.length === 0) {

      return [{ deviceId: 'default', label: 'Salida predeterminada del sistema' }];

    }

    return outputs;

  } catch {

    return [{ deviceId: 'default', label: 'Salida predeterminada del sistema' }];

  }

}



export async function applyOutputDeviceToMedia(

  mediaEl: HTMLMediaElement | null | undefined,

  deviceId: string

): Promise<boolean> {

  if (!mediaEl) return false;

  const targetId = deviceId || 'default';

  const anyEl = mediaEl as any;

  if (typeof anyEl.setSinkId === 'function') {

    try {

      await anyEl.setSinkId(targetId);

      return true;

    } catch {

      return false;

    }

  }

  return false;

}



export async function applyOutputDeviceToContext(

  ctx: AudioContext | null | undefined,

  deviceId: string

): Promise<boolean> {

  if (!ctx) return false;

  const targetId = deviceId || 'default';

  const anyCtx = ctx as any;

  if (typeof anyCtx.setSinkId === 'function') {

    try {

      await anyCtx.setSinkId(targetId);

      return true;

    } catch {

      return false;

    }

  }

  return false;

}



export async function applyOutputDeviceGlobal(

  deviceId: string,

  extraContexts: (AudioContext | null | undefined)[] = []

): Promise<void> {

  const targetId = deviceId || 'default';

  const mediaEls = Array.from(document.querySelectorAll('audio, video')) as HTMLMediaElement[];

  for (const el of mediaEls) {

    await applyOutputDeviceToMedia(el, targetId);

  }

  const winCtx = (window as any).__sanctumAudioCtx as AudioContext | undefined;

  const allCtx = [winCtx, ...extraContexts];

  for (const c of allCtx) {

    await applyOutputDeviceToContext(c, targetId);

  }

}

