# SANCTUM AUDIO — Plataforma Profesional de Reproducción Multitrack para Iglesias

Ecosistema completo compuesto por:
1. **`apps/api`**: Backend REST + WebSockets (Fastify, Prisma, PostgreSQL, Socket.IO, StorageService S3/Local).
2. **`packages/shared`**: Tipos TypeScript, validación Zod, escala cromática y reconocimiento automático de instrumentos.
3. **`packages/audio-core`**: Motor DSP Web Audio multicanal (`AudioEngine`), metrónomo polimétrico (`ClickGuideEngine`), sintetizador continuo de pads (`PadPlayerEngine`), controlador WebMIDI y generador SMPTE/LTC (`MIDIService`), caché persistente IndexedDB (`OfflineStorage`) y sincronización NTP en tiempo real (`DeviceManager`).
4. **`apps/director`**: Aplicación de escritorio (Electron + React) para producción y control en vivo.
5. **`apps/player`**: Aplicación multiplataforma (React + Capacitor iOS/Android) para escenario y modo offline.
6. **`apps/web`**: Sitio web oficial, portal cloud de organizaciones, documentación MIDI/SMPTE y panel administrativo.

## Inicio Rápido

```bash
# 1. Levantar base de datos PostgreSQL y almacenamiento S3 MinIO
docker compose up -d

# 2. Configurar variables de entorno e instalar dependencias
cp .env.example .env
npm install

# 3. Generar cliente Prisma y aplicar esquema
npm run db:generate
npm run db:push

# 4. Compilar paquetes compartidos
npm run build

# 5. Ejecutar servicios en paralelo
npm run dev:api       # http://localhost:4000
npm run dev:web       # http://localhost:3000
npm run dev:director  # http://localhost:5173
npm run dev:player    # http://localhost:5174
```
