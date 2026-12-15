import 'dotenv/config';
import Fastify, { FastifyRequest, FastifyReply } from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import {
  RegisterSchema,
  LoginSchema,
  detectInstrumentCategory,
  getDefaultBusForCategory
} from '@sanctum/shared';
import { storageService } from './services/StorageService';
import { realtimeService } from './services/RealtimeService';

const prisma = new PrismaClient();
const app = Fastify({ logger: true });

// Serialización segura de BigInt para JSON
(BigInt.prototype as any).toJSON = function () {
  return Number(this);
};

async function bootstrap() {
  await storageService.init();

  const corsOrigins = (process.env.CORS_ORIGIN || 'http://localhost:3000,http://localhost:5173,http://localhost:5174').split(',');

  await app.register(cors, {
    origin: corsOrigins,
    credentials: true
  });

  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute'
  });

  await app.register(jwt, {
    secret: process.env.JWT_SECRET || 'sanctum_dev_jwt_secret_change_in_prod_2026'
  });

  await app.register(multipart, {
    limits: {
      fileSize: 500 * 1024 * 1024 // 500MB por archivo WAV multitrack
    }
  });

  // Decorator de autenticación
  app.decorate('authenticate', async function (request: FastifyRequest, reply: FastifyReply) {
    try {
      await request.jwtVerify();
    } catch (err) {
      return reply.status(401).send({ error: 'Token inválido o expirado' });
    }
  });

  // Helper de aislamiento de organización y verificación de membresía
  async function verifyOrgAccess(userId: string, organizationId: string, requiredRoles?: string[]) {
    const membership = await prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId } }
    });
    if (!membership) {
      throw { statusCode: 403, message: 'No tienes acceso a esta iglesia/organización' };
    }
    if (requiredRoles && !requiredRoles.includes(membership.role)) {
      throw { statusCode: 403, message: 'Permisos insuficientes para esta acción' };
    }
    return membership;
  }

  // ==========================================
  // 1. HEALTH & STATUS DE SERVICIOS
  // ==========================================
  app.get('/api/health', async () => {
    let dbStatus = 'OK';
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      dbStatus = 'ERROR';
    }
    return {
      status: dbStatus === 'OK' ? 'OPERATIONAL' : 'DEGRADED',
      timestamp: new Date().toISOString(),
      services: {
        api: 'OPERATIONAL',
        database: dbStatus,
        realtimeSync: 'OPERATIONAL',
        storageEngine: process.env.STORAGE_DRIVER || 'local'
      },
      activeLiveSessions: realtimeService.getActiveSessionsCount()
    };
  });

  // ==========================================
  // 2. AUTENTICACIÓN, CUENTAS Y ORGANIZACIONES
  // ==========================================
  app.post('/api/auth/register', async (request, reply) => {
    const parsed = RegisterSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Datos inválidos', details: parsed.error.flatten() });
    }
    const { email, password, fullName, organizationName } = parsed.data;

    const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (existing) {
      return reply.status(409).send({ error: 'El correo electrónico ya está registrado' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const verificationToken = uuidv4();
    const orgTitle = organizationName || `Ministerio de ${fullName}`;
    const slug = `${orgTitle.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Math.floor(1000 + Math.random() * 9000)}`;

    const user = await prisma.user.create({
      data: {
        email: email.toLowerCase(),
        passwordHash,
        fullName,
        verificationToken,
        memberships: {
          create: {
            role: 'OWNER',
            organization: {
              create: {
                name: orgTitle,
                slug,
                                busConfigJson: JSON.stringify([
                  { id: 'bus-click', name: 'Click (Músicos)', outputChannelStart: 0, isStereo: false, volume: 1.0, muted: false },
                  { id: 'bus-guide', name: 'Guía Vocal (Músicos)', outputChannelStart: 1, isStereo: false, volume: 1.0, muted: false },
                  { id: 'bus-rhythm', name: 'Batería y Bajo (FOH)', outputChannelStart: 2, isStereo: true, volume: 1.0, muted: false },
                  { id: 'bus-music', name: 'Instrumentos y Pads (FOH)', outputChannelStart: 4, isStereo: true, volume: 1.0, muted: false }
                ])
              }
            }
          }
        }
      },
      include: {
        memberships: { include: { organization: true } }
      }
    });

    const token = app.jwt.sign({ userId: user.id, email: user.email, isSuperAdmin: user.isSuperAdmin });

    return reply.status(201).send({
      token,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        emailVerified: user.emailVerified,
        isSuperAdmin: user.isSuperAdmin
      },
      organizations: user.memberships.map((m) => ({
        ...m.organization,
        role: m.role
      }))
    });
  });

  app.post('/api/auth/login', async (request, reply) => {
    const parsed = LoginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Credenciales inválidas' });
    }
    const { email, password, deviceName, devicePlatform } = parsed.data;

    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: { memberships: { include: { organization: true } } }
    });

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return reply.status(401).send({ error: 'Correo o contraseña incorrectos' });
    }

    let device = null;
    if (deviceName && user.memberships.length > 0) {
      device = await prisma.device.create({
        data: {
          userId: user.id,
          organizationId: user.memberships[0].organizationId,
          name: deviceName,
          platform: devicePlatform || 'WEB'
        }
      });
    }

    const token = app.jwt.sign({ userId: user.id, email: user.email, isSuperAdmin: user.isSuperAdmin });

    return {
      token,
      device,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        emailVerified: user.emailVerified,
        isSuperAdmin: user.isSuperAdmin
      },
      organizations: user.memberships.map((m) => ({
        ...m.organization,
        role: m.role
      }))
    };
  });

  app.post('/api/auth/forgot-password', async (request, reply) => {
    const { email } = request.body as { email: string };
    const user = await prisma.user.findUnique({ where: { email: email?.toLowerCase() } });
    if (user) {
      const resetToken = uuidv4();
      await prisma.user.update({
        where: { id: user.id },
        data: {
          resetPasswordToken: resetToken,
          resetTokenExpiresAt: new Date(Date.now() + 3600 * 1000)
        }
      });
    }
    return { message: 'Si el correo existe, se enviaron instrucciones de recuperación.' };
  });

  app.post('/api/auth/reset-password', async (request, reply) => {
    const { token, newPassword } = request.body as { token: string; newPassword: string };
    const user = await prisma.user.findFirst({
      where: {
        resetPasswordToken: token,
        resetTokenExpiresAt: { gt: new Date() }
      }
    });
    if (!user) {
      return reply.status(400).send({ error: 'Token de recuperación inválido o expirado' });
    }
    const passwordHash = await bcrypt.hash(newPassword, 12);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, resetPasswordToken: null, resetTokenExpiresAt: null }
    });
    return { message: 'Contraseña actualizada correctamente' };
  });

  app.get('/api/me', { preHandler: [(app as any).authenticate] }, async (request: any) => {
    const user = await prisma.user.findUnique({
      where: { id: request.user.userId },
      include: {
        memberships: { include: { organization: true } },
        devices: true
      }
    });
    return {
      user: {
        id: user?.id,
        email: user?.email,
        fullName: user?.fullName,
        emailVerified: user?.emailVerified,
        isSuperAdmin: user?.isSuperAdmin
      },
      organizations: user?.memberships.map((m) => ({ ...m.organization, role: m.role })) || [],
      devices: user?.devices || []
    };
  });

  // ==========================================
  // 3. ORGANIZACIONES, INVITACIONES, ROLES Y PLANES
  // ==========================================
  app.post('/api/organizations', { preHandler: [(app as any).authenticate] }, async (request: any, reply) => {
    const { name } = request.body as { name: string };
    if (!name || name.trim().length < 2) {
      return reply.status(400).send({ error: 'Nombre de organización requerido' });
    }
    const slug = `${name.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const org = await prisma.organization.create({
      data: {
        name,
        slug,
        members: {
          create: { userId: request.user.userId, role: 'OWNER' }
        }
      }
    });
    return reply.status(201).send(org);
  });

  app.get('/api/organizations/:orgId/members', { preHandler: [(app as any).authenticate] }, async (request: any) => {
    const { orgId } = request.params;
    await verifyOrgAccess(request.user.userId, orgId);
    const members = await prisma.organizationMember.findMany({
      where: { organizationId: orgId },
      include: { user: { select: { id: true, email: true, fullName: true } } }
    });
    return members;
  });

  app.post('/api/organizations/:orgId/invitations', { preHandler: [(app as any).authenticate] }, async (request: any, reply) => {
    const { orgId } = request.params;
    const { email, role } = request.body as { email: string; role: 'ADMIN' | 'MUSIC_DIRECTOR' | 'MUSICIAN' };
    await verifyOrgAccess(request.user.userId, orgId, ['OWNER', 'ADMIN']);

    const invitation = await prisma.invitation.create({
      data: {
        organizationId: orgId,
        email: email.toLowerCase(),
        role: role || 'MUSICIAN',
        token: uuidv4(),
        expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000)
      }
    });

    // Si el usuario ya existe, vincularlo directamente también para facilidad operativa
    const existingUser = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (existingUser) {
      await prisma.organizationMember.upsert({
        where: { organizationId_userId: { organizationId: orgId, userId: existingUser.id } },
        update: { role: role || 'MUSICIAN' },
        create: { organizationId: orgId, userId: existingUser.id, role: role || 'MUSICIAN' }
      });
    }

    return reply.status(201).send(invitation);
  });

  app.patch('/api/admin/organizations/:orgId/features', { preHandler: [(app as any).authenticate] }, async (request: any, reply) => {
    const user = await prisma.user.findUnique({ where: { id: request.user.userId } });
    if (!user?.isSuperAdmin) {
      return reply.status(403).send({ error: 'Solo el administrador principal puede habilitar esta opción' });
    }
    const { orgId } = request.params;
    const { enableVocalKeyCatalog } = request.body as { enableVocalKeyCatalog: boolean };
    return await prisma.organization.update({
      where: { id: orgId },
      data: { enableVocalKeyCatalog: Boolean(enableVocalKeyCatalog) }
    });
  });

  app.put('/api/organizations/:orgId/buses', { preHandler: [(app as any).authenticate] }, async (request: any) => {
    const { orgId } = request.params;
    const { buses } = request.body as { buses: any[] };
    await verifyOrgAccess(request.user.userId, orgId, ['OWNER', 'ADMIN', 'MUSIC_DIRECTOR']);
    return await prisma.organization.update({
      where: { id: orgId },
      data: { busConfigJson: JSON.stringify(buses) }
    });
  });

  // ==========================================
  // 4. BIBLIOTECA MUSICAL, CANCIONES Y SUBIDA DE STEMS
  // ==========================================
  app.get('/api/organizations/:orgId/songs', { preHandler: [(app as any).authenticate] }, async (request: any) => {
    const { orgId } = request.params;
    const { search, category, key, vocalRange } = request.query as { search?: string; category?: string; key?: string; vocalRange?: string };
    await verifyOrgAccess(request.user.userId, orgId);

    const apiBaseUrl = `${request.protocol}://${request.headers.host}`;

    const songs = await prisma.song.findMany({
      where: {
        organizationId: orgId,
        isDeleted: false,
        ...(category ? { category } : {}),
        ...(key ? { originalKey: key } : {}),
        ...(vocalRange ? { vocalRange } : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: 'insensitive' } },
                { artist: { contains: search, mode: 'insensitive' } }
              ]
            }
          : {})
      },
      include: {
        tracks: { orderBy: { orderIndex: 'asc' } },
        arrangements: {
          include: {
            sections: { orderBy: { orderIndex: 'asc' } },
            automations: true,
            midiCues: { orderBy: { triggerTime: 'asc' } }
          }
        }
      },
      orderBy: { updatedAt: 'desc' }
    });

    // Adjuntar URLs firmadas o de streaming para cada pista
    for (const song of songs) {
      for (const track of song.tracks as any[]) {
        track.fileUrl = await storageService.getDownloadUrl(track.fileKey, apiBaseUrl);
      }
    }

    return songs;
  });

  app.post('/api/organizations/:orgId/songs', { preHandler: [(app as any).authenticate] }, async (request: any, reply) => {
    const { orgId } = request.params;
    const body = request.body as {
      title: string;
      artist?: string;
      bpm?: number;
      originalKey?: string;
      vocalRange?: string;
      timeSignature?: string;
      category?: string;
      tags?: string[];
    };
    await verifyOrgAccess(request.user.userId, orgId, ['OWNER', 'ADMIN', 'MUSIC_DIRECTOR']);

    const song = await prisma.song.create({
      data: {
        organizationId: orgId,
        title: body.title,
        artist: body.artist || '',
        bpm: body.bpm || 120,
        originalKey: body.originalKey || 'C',
        vocalRange: body.vocalRange || 'HOMBRE',
        timeSignature: body.timeSignature || '4/4',
        category: body.category || 'Alabanza',
        tags: body.tags || [],
        arrangements: {
          create: {
            name: 'Arreglo Original',
            isDefault: true,
            bpm: body.bpm || 120,
            musicalKey: body.originalKey || 'C',
            timeSignature: body.timeSignature || '4/4'
          }
        }
      },
      include: {
        tracks: true,
        arrangements: { include: { sections: true, automations: true, midiCues: true } }
      }
    });

    return reply.status(201).send(song);
  });

  
  app.patch('/api/organizations/:orgId/songs/:songId/classification', { preHandler: [(app as any).authenticate] }, async (request: any) => {
    const { orgId, songId } = request.params;
    const { originalKey, vocalRange } = request.body as { originalKey?: string; vocalRange?: string };
    await verifyOrgAccess(request.user.userId, orgId, ['OWNER', 'ADMIN', 'MUSIC_DIRECTOR']);
    return await prisma.song.update({
      where: { id: songId },
      data: {
        ...(originalKey ? { originalKey } : {}),
        ...(vocalRange ? { vocalRange } : {})
      }
    });
  });

  app.delete('/api/organizations/:orgId/songs/:songId', { preHandler: [(app as any).authenticate] }, async (request: any) => {
    const { orgId, songId } = request.params;
    await verifyOrgAccess(request.user.userId, orgId, ['OWNER', 'ADMIN', 'MUSIC_DIRECTOR']);
    await prisma.song.update({ where: { id: songId }, data: { isDeleted: true } });
    return { deleted: true };
  });

  // Subida múltiple de pistas (archivos o carpetas completas) con reconocimiento automático
  app.post('/api/organizations/:orgId/songs/:songId/tracks/upload', { preHandler: [(app as any).authenticate] }, async (request: any, reply) => {
    const { orgId, songId } = request.params;
    await verifyOrgAccess(request.user.userId, orgId, ['OWNER', 'ADMIN', 'MUSIC_DIRECTOR']);

    const org = await prisma.organization.findUnique({ where: { id: orgId } });
    const song = await prisma.song.findFirst({ where: { id: songId, organizationId: orgId } });
    if (!org || !song) {
      return reply.status(404).send({ error: 'Canción u organización no encontrada' });
    }

    const parts = request.files();
    const uploadedTracks = [];
    let addedBytes = BigInt(0);

    const existingCount = await prisma.track.count({ where: { songId } });
    let index = existingCount;

    for await (const part of parts) {
      const buffer = await part.toBuffer();
      const fileSize = BigInt(buffer.length);

      if (org.storageUsedBytes + addedBytes + fileSize > org.storageQuotaBytes) {
        return reply.status(413).send({
          error: 'Cuota de almacenamiento de la organización excedida. Actualiza tu plan para subir más pistas.'
        });
      }

      const cleanBaseName = part.filename.replace(/\.[^/.]+$/, '');
      const category = detectInstrumentCategory(cleanBaseName);
      const busId = getDefaultBusForCategory(category);
      const fileKey = storageService.buildTrackKey(orgId, songId, song.version, part.filename);

      await storageService.uploadBuffer(fileKey, buffer, part.mimetype || 'audio/wav');
      addedBytes += fileSize;

      const track = await prisma.track.create({
        data: {
          songId,
          name: cleanBaseName,
          category,
          fileKey,
          mimeType: part.mimetype || 'audio/wav',
          fileSizeBytes: fileSize,
          busId,
          orderIndex: index++
        }
      });
      uploadedTracks.push(track);
    }

    await prisma.organization.update({
      where: { id: orgId },
      data: { storageUsedBytes: { increment: addedBytes } }
    });

    return reply.status(201).send({ tracks: uploadedTracks });
  });

  // Stream de audio local (cuando STORAGE_DRIVER='local')
  app.get('/api/storage/stream/:encodedKey', async (request: any, reply) => {
    const key = decodeURIComponent(request.params.encodedKey);
    const { stream, contentType, size } = await storageService.getStream(key);
    reply.header('Content-Type', contentType);
    reply.header('Content-Length', size);
    reply.header('Accept-Ranges', 'bytes');
    return reply.send(stream);
  });

  // Actualizar metadatos de canción y configuración de pistas
  app.put('/api/organizations/:orgId/songs/:songId', { preHandler: [(app as any).authenticate] }, async (request: any) => {
    const { orgId, songId } = request.params;
    const body = request.body as any;
    await verifyOrgAccess(request.user.userId, orgId, ['OWNER', 'ADMIN', 'MUSIC_DIRECTOR']);

    const updated = await prisma.song.update({
      where: { id: songId },
      data: {
        title: body.title,
        artist: body.artist,
        bpm: body.bpm,
        originalKey: body.originalKey,
        timeSignature: body.timeSignature,
        durationSeconds: body.durationSeconds,
        category: body.category,
        tags: body.tags,
        trimStartSeconds: body.trimStartSeconds ?? 0,
        trimEndSeconds: body.trimEndSeconds ?? 0,
        version: { increment: 1 }
      }
    });

    if (Array.isArray(body.tracks)) {
      for (const t of body.tracks) {
        await prisma.track.update({
          where: { id: t.id },
          data: {
            name: t.name,
            category: t.category,
            defaultVolume: t.defaultVolume,
            defaultPan: t.defaultPan,
            defaultMuted: t.defaultMuted,
            defaultSolo: t.defaultSolo,
            busId: t.busId,
            orderIndex: t.orderIndex
          }
        });
      }
    }

    return updated;
  });

  // Duplicar canción completa con pistas y arreglos
  app.post('/api/organizations/:orgId/songs/:songId/duplicate', { preHandler: [(app as any).authenticate] }, async (request: any, reply) => {
    const { orgId, songId } = request.params;
    await verifyOrgAccess(request.user.userId, orgId, ['OWNER', 'ADMIN', 'MUSIC_DIRECTOR']);

    const source = await prisma.song.findFirst({
      where: { id: songId, organizationId: orgId },
      include: {
        tracks: true,
        arrangements: { include: { sections: true, automations: true, midiCues: true } }
      }
    });
    if (!source) return reply.status(404).send({ error: 'Canción no encontrada' });

    const copy = await prisma.song.create({
      data: {
        organizationId: orgId,
        title: `${source.title} (Copia)`,
        artist: source.artist,
        bpm: source.bpm,
        originalKey: source.originalKey,
        timeSignature: source.timeSignature,
        durationSeconds: source.durationSeconds,
        category: source.category,
        tags: source.tags,
        tracks: {
          create: source.tracks.map((t) => ({
            name: t.name,
            category: t.category,
            fileKey: t.fileKey,
            mimeType: t.mimeType,
            fileSizeBytes: t.fileSizeBytes,
            durationSeconds: t.durationSeconds,
            defaultVolume: t.defaultVolume,
            defaultPan: t.defaultPan,
            defaultMuted: t.defaultMuted,
            busId: t.busId,
            orderIndex: t.orderIndex
          }))
        },
        arrangements: {
          create: source.arrangements.map((arr) => ({
            name: arr.name,
            isDefault: arr.isDefault,
            bpm: arr.bpm,
            musicalKey: arr.musicalKey,
            timeSignature: arr.timeSignature,
            sections: {
              create: arr.sections.map((s) => ({
                name: s.name,
                type: s.type,
                startTime: s.startTime,
                endTime: s.endTime,
                loopEnabled: s.loopEnabled,
                loopCount: s.loopCount,
                color: s.color,
                orderIndex: s.orderIndex
              }))
            }
          }))
        }
      },
      include: { tracks: true, arrangements: { include: { sections: true } } }
    });

    return reply.status(201).send(copy);
  });

  // Guardar Arreglo, Secciones, Automatizaciones y MIDI Cues
  app.put('/api/organizations/:orgId/arrangements/:arrangementId', { preHandler: [(app as any).authenticate] }, async (request: any) => {
    const { orgId, arrangementId } = request.params;
    const body = request.body as any;
    await verifyOrgAccess(request.user.userId, orgId, ['OWNER', 'ADMIN', 'MUSIC_DIRECTOR']);

    await prisma.$transaction(async (tx) => {
      await tx.arrangement.update({
        where: { id: arrangementId },
        data: {
          name: body.name,
          bpm: body.bpm,
          musicalKey: body.musicalKey,
          timeSignature: body.timeSignature
        }
      });

      if (Array.isArray(body.sections)) {
        await tx.section.deleteMany({ where: { arrangementId } });
        if (body.sections.length > 0) {
          await tx.section.createMany({
            data: body.sections.map((s: any, idx: number) => ({
              arrangementId,
              name: s.name,
              type: s.type || 'VERSE',
              startTime: Number(s.startTime),
              endTime: Number(s.endTime),
              loopEnabled: Boolean(s.loopEnabled),
              loopCount: Number(s.loopCount || 0),
              color: s.color || '#3b82f6',
              orderIndex: idx
            }))
          });
        }
      }

      if (Array.isArray(body.automations)) {
        await tx.automationEvent.deleteMany({ where: { arrangementId } });
        if (body.automations.length > 0) {
          await tx.automationEvent.createMany({
            data: body.automations.map((a: any) => ({
              arrangementId,
              name: a.name,
              triggerType: a.triggerType,
              triggerTime: a.triggerTime ?? null,
              triggerSectionId: a.triggerSectionId ?? null,
              targetType: a.targetType,
              targetId: a.targetId ?? null,
              value: Number(a.value || 0),
              stringValue: a.stringValue ?? null,
              rampDurationMs: Number(a.rampDurationMs || 0)
            }))
          });
        }
      }

      if (Array.isArray(body.midiCues)) {
        await tx.midiCue.deleteMany({ where: { arrangementId } });
        if (body.midiCues.length > 0) {
          await tx.midiCue.createMany({
            data: body.midiCues.map((m: any) => ({
              arrangementId,
              name: m.name,
              triggerTime: Number(m.triggerTime),
              channel: Number(m.channel || 1),
              messageType: m.messageType || 'NOTE_ON',
              data1: Number(m.data1 || 60),
              data2: Number(m.data2 || 127),
              integrationTarget: m.integrationTarget || 'GENERIC'
            }))
          });
        }
      }
    });

    return await prisma.arrangement.findUnique({
      where: { id: arrangementId },
      include: { sections: { orderBy: { orderIndex: 'asc' } }, automations: true, midiCues: true }
    });
  });

  // ==========================================
  // 5. REPERTORIOS (SETLISTS)
  // ==========================================
  app.get('/api/organizations/:orgId/setlists', { preHandler: [(app as any).authenticate] }, async (request: any) => {
    const { orgId } = request.params;
    await verifyOrgAccess(request.user.userId, orgId);

    return await prisma.setlist.findMany({
      where: { organizationId: orgId },
      include: {
        items: {
          orderBy: { orderIndex: 'asc' },
          include: {
            song: { include: { tracks: true, arrangements: { include: { sections: true } } } },
            arrangement: { include: { sections: true, automations: true, midiCues: true } }
          }
        }
      },
      orderBy: { updatedAt: 'desc' }
    });
  });

  app.post('/api/organizations/:orgId/setlists', { preHandler: [(app as any).authenticate] }, async (request: any, reply) => {
    const { orgId } = request.params;
    const { title, serviceDate, items } = request.body as any;
    await verifyOrgAccess(request.user.userId, orgId, ['OWNER', 'ADMIN', 'MUSIC_DIRECTOR']);

    const setlist = await prisma.setlist.create({
      data: {
        organizationId: orgId,
        title,
        serviceDate: serviceDate ? new Date(serviceDate) : null,
        items: {
          create: (items || []).map((item: any, idx: number) => ({
            songId: item.songId,
            arrangementId: item.arrangementId,
            orderIndex: idx,
            scheduledKey: item.scheduledKey,
            scheduledBpm: Number(item.scheduledBpm),
            transitionType: item.transitionType || 'MANUAL',
            crossfadeSeconds: Number(item.crossfadeSeconds || 3.0),
            notes: item.notes || ''
          }))
        }
      },
      include: { items: true }
    });

    return reply.status(201).send(setlist);
  });

  app.put('/api/organizations/:orgId/setlists/:setlistId', { preHandler: [(app as any).authenticate] }, async (request: any) => {
    const { orgId, setlistId } = request.params;
    const { title, serviceDate, items } = request.body as any;
    await verifyOrgAccess(request.user.userId, orgId, ['OWNER', 'ADMIN', 'MUSIC_DIRECTOR']);

    await prisma.$transaction(async (tx) => {
      await tx.setlist.update({
        where: { id: setlistId },
        data: {
          title,
          serviceDate: serviceDate ? new Date(serviceDate) : null
        }
      });

      if (Array.isArray(items)) {
        await tx.setlistItem.deleteMany({ where: { setlistId } });
        if (items.length > 0) {
          await tx.setlistItem.createMany({
            data: items.map((item: any, idx: number) => ({
              setlistId,
              songId: item.songId,
              arrangementId: item.arrangementId,
              orderIndex: idx,
              scheduledKey: item.scheduledKey,
              scheduledBpm: Number(item.scheduledBpm),
              transitionType: item.transitionType || 'MANUAL',
              crossfadeSeconds: Number(item.crossfadeSeconds || 3.0),
              notes: item.notes || ''
            }))
          });
        }
      }
    });

    return await prisma.setlist.findUnique({
      where: { id: setlistId },
      include: { items: { orderBy: { orderIndex: 'asc' }, include: { song: true, arrangement: true } } }
    });
  });

  // ==========================================
  // 6. PANEL ADMINISTRATIVO GLOBAL Y AUDITORÍA
  // ==========================================
  app.get('/api/admin/overview', { preHandler: [(app as any).authenticate] }, async (request: any, reply) => {
    const currentUser = await prisma.user.findUnique({ where: { id: request.user.userId } });
    if (!currentUser?.isSuperAdmin) {
      return reply.status(403).send({ error: 'Acceso restringido al administrador principal' });
    }
    const [usersCount, orgsCount, songsCount, setlistsCount, organizations, auditLogs] = await Promise.all([
      prisma.user.count(),
      prisma.organization.count(),
      prisma.song.count({ where: { isDeleted: false } }),
      prisma.setlist.count(),
      prisma.organization.findMany({
        include: { _count: { select: { members: true, songs: true, setlists: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50
      }),
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: { user: { select: { email: true, fullName: true } } }
      })
    ]);

    return {
      metrics: {
        usersCount,
        orgsCount,
        songsCount,
        setlistsCount,
        activeLiveSessions: realtimeService.getActiveSessionsCount()
      },
      organizations,
      auditLogs
    };
  });

  const port = Number(process.env.PORT || 4000);
  await app.listen({ port, host: '0.0.0.0' });
  realtimeService.init(app.server, corsOrigins);
  console.log(`Sanctum Audio API & Realtime Engine running on port ${port}`);
}

bootstrap().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
