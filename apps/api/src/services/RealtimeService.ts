import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { RealtimeSessionState } from '@sanctum/shared';

export class RealtimeService {
  private io!: Server;
  // Estado en memoria indexado por organizationId para recuperación inmediata tras reconexión
  private activeSessions: Map<string, RealtimeSessionState> = new Map();
  private connectedClients: Map<string, { socketId: string; userId: string; deviceId: string; role: 'DIRECTOR' | 'PLAYER'; organizationId: string }> = new Map();

  init(httpServer: HttpServer, corsOrigin: string[]) {
    this.io = new Server(httpServer, {
      cors: {
        origin: corsOrigin,
        credentials: true
      }
    });

    this.io.on('connection', (socket: Socket) => {
      socket.on('session:join', (payload: {
        organizationId: string;
        userId: string;
        deviceId: string;
        deviceName: string;
        role: 'DIRECTOR' | 'PLAYER';
      }) => {
        const { organizationId, userId, deviceId, deviceName, role } = payload;
        const room = `org:${organizationId}`;
        socket.join(room);

        this.connectedClients.set(socket.id, {
          socketId: socket.id,
          userId,
          deviceId,
          role,
          organizationId
        });

        // Inicializar estado de sesión de la iglesia si no existe
        if (!this.activeSessions.has(organizationId)) {
          this.activeSessions.set(organizationId, {
            sessionId: `sess_${organizationId}`,
            organizationId,
            directorDeviceId: role === 'DIRECTOR' ? deviceId : '',
            setlistId: null,
            activeSongId: null,
            activeArrangementId: null,
            activeSectionId: null,
            isPlaying: false,
            positionSeconds: 0,
            serverTimestamp: Date.now(),
            tempoMultiplier: 1.0,
            semitoneShift: 0,
            loopSectionId: null,
            padActive: false,
            padKey: 'C',
            padVolume: 0.5,
            trackOverrides: {}
          });
        } else if (role === 'DIRECTOR') {
          const current = this.activeSessions.get(organizationId)!;
          current.directorDeviceId = deviceId;
        }

        // Enviar estado actual inmediatamente al cliente recién conectado o reconectado
        socket.emit('session:state', this.activeSessions.get(organizationId));

        // Notificar lista actualizada de dispositivos conectados
        this.broadcastConnectedDevices(organizationId);
      });

      // Ping NTP para sincronización exacta de reloj entre Director y Players
      socket.on('clock:ping', (clientSentAt: number) => {
        socket.emit('clock:pong', {
          clientSentAt,
          serverTime: Date.now()
        });
      });

      // Comandos emitidos por el Director (o Player con permisos)
      socket.on('session:command', (payload: {
        organizationId: string;
        command: string;
        patch: Partial<RealtimeSessionState>;
      }) => {
        const { organizationId, command, patch } = payload;
        const current = this.activeSessions.get(organizationId);
        if (!current) return;

        const updated: RealtimeSessionState = {
          ...current,
          ...patch,
          trackOverrides: patch.trackOverrides
            ? { ...current.trackOverrides, ...patch.trackOverrides }
            : current.trackOverrides,
          serverTimestamp: Date.now()
        };

        this.activeSessions.set(organizationId, updated);

        // Retransmitir estado sincronizado a toda la banda
        this.io.to(`org:${organizationId}`).emit('session:state', updated);
        this.io.to(`org:${organizationId}`).emit('session:event', {
          command,
          timestamp: updated.serverTimestamp,
          patch
        });
      });

      socket.on('disconnect', () => {
        const client = this.connectedClients.get(socket.id);
        if (client) {
          this.connectedClients.delete(socket.id);
          this.broadcastConnectedDevices(client.organizationId);
        }
      });
    });
  }

  private broadcastConnectedDevices(organizationId: string) {
    const devices = Array.from(this.connectedClients.values()).filter(
      (c) => c.organizationId === organizationId
    );
    this.io.to(`org:${organizationId}`).emit('session:devices', devices);
  }

  getActiveSessionsCount(): number {
    return this.activeSessions.size;
  }
}

export const realtimeService = new RealtimeService();
