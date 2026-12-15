import { MidiCueDTO } from '@sanctum/shared';

export interface MidiDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
  state: string;
}

export class MIDIService {
  private midiAccess: MIDIAccess | null = null;
  private selectedInputIds: Set<string> = new Set();
  private selectedOutputIds: Set<string> = new Set();
  private midiMappings: Map<string, { action: string; targetId?: string }> = new Map();
  private clockTimer: number | null = null;
  private onMappedTrigger?: (action: string, targetId?: string) => void;

  // Generador SMPTE LTC (Linear Timecode 30fps Biphase Mark)
  private ltcNode: ScriptProcessorNode | null = null;
  private ltcRunning = false;
  private ltcCurrentSeconds = 0;

  async init(onMappedTrigger?: (action: string, targetId?: string) => void): Promise<boolean> {
    this.onMappedTrigger = onMappedTrigger;
    if (typeof navigator === 'undefined' || !('requestMIDIAccess' in navigator)) {
      return false;
    }
    try {
      this.midiAccess = await navigator.requestMIDIAccess({ sysex: false });
      this.midiAccess.inputs.forEach((input) => {
        this.selectedInputIds.add(input.id);
        input.onmidimessage = (msg) => this.handleIncomingMidi(msg);
      });
      this.midiAccess.outputs.forEach((output) => {
        this.selectedOutputIds.add(output.id);
      });
      return true;
    } catch {
      return false;
    }
  }

  getDevices(): { inputs: MidiDeviceInfo[]; outputs: MidiDeviceInfo[] } {
    if (!this.midiAccess) return { inputs: [], outputs: [] };
    const inputs: MidiDeviceInfo[] = [];
    const outputs: MidiDeviceInfo[] = [];

    this.midiAccess.inputs.forEach((i) =>
      inputs.push({ id: i.id, name: i.name || 'MIDI In', manufacturer: i.manufacturer || '', state: i.state })
    );
    this.midiAccess.outputs.forEach((o) =>
      outputs.push({ id: o.id, name: o.name || 'MIDI Out', manufacturer: o.manufacturer || '', state: o.state })
    );
    return { inputs, outputs };
  }

  addMapping(channel: number, data1: number, action: string, targetId?: string) {
    this.midiMappings.set(`${channel}:${data1}`, { action, targetId });
  }

  private handleIncomingMidi(event: MIDIMessageEvent) {
    if (!event.data || event.data.length < 2) return;
    const status = event.data[0];
    const channel = (status & 0x0f) + 1;
    const command = status & 0xf0;
    const data1 = event.data[1];
    const data2 = event.data[2] ?? 0;

    // Note On (0x90) con velocity > 0 o CC (0xB0) con valor >= 64
    if ((command === 0x90 && data2 > 0) || (command === 0xb0 && data2 >= 64)) {
      const mapping = this.midiMappings.get(`${channel}:${data1}`);
      if (mapping && this.onMappedTrigger) {
        this.onMappedTrigger(mapping.action, mapping.targetId);
      }
    }
  }

  sendCue(cue: MidiCueDTO) {
    if (!this.midiAccess) return;
    const ch = Math.max(0, Math.min(15, cue.channel - 1));
    let statusByte = 0x90 | ch;
    if (cue.messageType === 'NOTE_OFF') statusByte = 0x80 | ch;
    if (cue.messageType === 'CC') statusByte = 0xb0 | ch;
    if (cue.messageType === 'PROGRAM_CHANGE') statusByte = 0xc0 | ch;

    const bytes = cue.messageType === 'PROGRAM_CHANGE'
      ? [statusByte, cue.data1 & 0x7f]
      : [statusByte, cue.data1 & 0x7f, cue.data2 & 0x7f];

    this.midiAccess.outputs.forEach((output) => {
      if (this.selectedOutputIds.has(output.id)) {
        output.send(bytes);
      }
    });
  }

  // Envía 24 pulsos MIDI Clock por negra (24 PPQN) para sincronizar pedaleras/consolas externas
  startMidiClock(bpm: number) {
    this.stopMidiClock();
    if (!this.midiAccess) return;
    this.sendRawBytes([0xfa]); // MIDI Start
    const intervalMs = (60 / bpm / 24) * 1000;
    this.clockTimer = window.setInterval(() => {
      this.sendRawBytes([0xf8]); // MIDI Timing Clock
    }, intervalMs);
  }

  stopMidiClock() {
    if (this.clockTimer !== null) {
      clearInterval(this.clockTimer);
      this.clockTimer = null;
      this.sendRawBytes([0xfc]); // MIDI Stop
    }
  }

  private sendRawBytes(bytes: number[]) {
    this.midiAccess?.outputs.forEach((output) => {
      if (this.selectedOutputIds.has(output.id)) {
        output.send(bytes);
      }
    });
  }

  // Genera señal SMPTE LTC (30 fps) codificada en audio para ProPresenter / Resolume / GrandMA
  startSMPTEOutput(ctx: AudioContext, destinationNode: AudioNode, getPositionSeconds: () => number) {
    this.stopSMPTEOutput();
    this.ltcRunning = true;
    const bufferSize = 2048;
    const node = ctx.createScriptProcessor(bufferSize, 0, 1);
    let phase = 0;

    node.onaudioprocess = (e) => {
      const out = e.outputBuffer.getChannelData(0);
      if (!this.ltcRunning) {
        out.fill(0);
        return;
      }
      const pos = getPositionSeconds();
      const totalFrames = Math.floor(pos * 30);
      const frames = totalFrames % 30;
      const secs = Math.floor(pos) % 60;
      const mins = Math.floor(pos / 60) % 60;
      const hours = Math.floor(pos / 3600) % 24;

      // Construcción de palabra LTC de 80 bits por frame (2400 bits/seg a 30fps)
      const bits = this.encodeLTCFrame(hours, mins, secs, frames);
      const samplesPerBit = ctx.sampleRate / 2400;

      for (let i = 0; i < out.length; i++) {
        const bitIdx = Math.floor((phase / samplesPerBit)) % 80;
        const bitVal = bits[bitIdx];
        const subPhase = (phase % samplesPerBit) / samplesPerBit;
        // Codificación Biphase Mark (BMC)
        const polarity = bitVal === 1 ? (subPhase < 0.5 ? 0.6 : -0.6) : 0.6;
        out[i] = polarity;
        phase++;
      }
    };

    node.connect(destinationNode);
    this.ltcNode = node;
  }

  stopSMPTEOutput() {
    this.ltcRunning = false;
    if (this.ltcNode) {
      try { this.ltcNode.disconnect(); } catch {}
      this.ltcNode = null;
    }
  }

  private encodeLTCFrame(h: number, m: number, s: number, f: number): Uint8Array {
    const bits = new Uint8Array(80);
    const setBCD = (val: number, unitsOffset: number, tensOffset: number, tensBits: number) => {
      const units = val % 10;
      const tens = Math.floor(val / 10);
      for (let i = 0; i < 4; i++) bits[unitsOffset + i] = (units >> i) & 1;
      for (let i = 0; i < tensBits; i++) bits[tensOffset + i] = (tens >> i) & 1;
    };
    setBCD(f, 0, 8, 2);
    setBCD(s, 16, 24, 3);
    setBCD(m, 32, 40, 3);
    setBCD(h, 48, 56, 2);
    // Sync word fijo de SMPTE LTC (bits 64..79 = 0x3FFD)
    const syncWord = [0,0,1,1, 1,1,1,1, 1,1,1,1, 1,1,0,1];
    for (let i = 0; i < 16; i++) bits[64 + i] = syncWord[i];
    return bits;
  }
}
