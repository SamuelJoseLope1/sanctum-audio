import { io, Socket } from 'socket.io-client';
import { RealtimeSessionState } from '@sanctum/shared';

export class DeviceManager {
  private socket: Socket | null = null;
  private clockOffsetMs = 0;
  private organizationId = '';
  private deviceId = '';
  private role: 'DIRECTOR' | 'PLAYER' = 'PLAYER';

  connect(params: {
    apiUrl: string;
    organizationId: string;
    userId: string;
    deviceId: string;
    deviceName: string;
    role: 'DIRECTOR' | 'PLAYER';
    onStateUpdate: (state: RealtimeSessionState) => void;
    onDevicesUpdate?: (devices: any[]) => void;
    onConnectionChange?: (connected: boolean) => void;
  }) {
    this.organizationId = params.organizationId;
    this.deviceId = params.deviceId;
    this.role = params.role;

    if (this.socket) {
      this.socket.disconnect();
    }

    this.socket = io(params.apiUrl, {
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000
    });

    this.socket.on('connect', () => {
      params.onConnectionChange?.(true);
      this.socket?.emit('session:join', {
        organizationId: params.organizationId,
        userId: params.userId,
        deviceId: params.deviceId,
        deviceName: params.deviceName,
        role: params.role
      });
      this.syncClock();
    });

    this.socket.on('disconnect', () => {
      params.onConnectionChange?.(false);
    });

    this.socket.on('clock:pong', (data: { clientSentAt: number; serverTime: number }) => {
      const now = Date.now();
      const rtt = now - data.clientSentAt;
      this.clockOffsetMs = data.serverTime + rtt / 2 - now;
    });

    this.socket.on('session:state', (state: RealtimeSessionState) => {
      params.onStateUpdate(state);
    });

    this.socket.on('session:devices', (devices: any[]) => {
      params.onDevicesUpdate?.(devices);
    });
  }

  syncClock() {
    this.socket?.emit('clock:ping', Date.now());
  }

  getEstimatedServerTime(): number {
    return Date.now() + this.clockOffsetMs;
  }

  sendCommand(command: string, patch: Partial<RealtimeSessionState>) {
    if (!this.socket || !this.organizationId) return;
    this.socket.emit('session:command', {
      organizationId: this.organizationId,
      command,
      patch
    });
  }

  disconnect() {
    this.socket?.disconnect();
    this.socket = null;
  }
}

export const deviceManager = new DeviceManager();
