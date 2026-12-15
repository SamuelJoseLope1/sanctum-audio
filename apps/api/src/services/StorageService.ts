import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  CopyObjectCommand,
  HeadObjectCommand
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import fs from 'fs/promises';
import path from 'path';
import { Readable } from 'stream';

export interface StorageObjectMeta {
  key: string;
  sizeBytes: number;
  contentType: string;
}

export class StorageService {
  private driver: 's3' | 'local';
  private localBasePath: string;
  private s3Client?: S3Client;
  private bucket: string;

  constructor() {
    this.driver = (process.env.STORAGE_DRIVER as 's3' | 'local') || 'local';
    this.localBasePath = path.resolve(process.env.LOCAL_STORAGE_PATH || './storage_data');
    this.bucket = process.env.S3_BUCKET || 'sanctum-stems';

    if (this.driver === 's3') {
      this.s3Client = new S3Client({
        region: process.env.S3_REGION || 'us-east-1',
        endpoint: process.env.S3_ENDPOINT,
        forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY || '',
          secretAccessKey: process.env.S3_SECRET_KEY || ''
        }
      });
    }
  }

  async init(): Promise<void> {
    if (this.driver === 'local') {
      await fs.mkdir(this.localBasePath, { recursive: true });
    }
  }

  buildTrackKey(organizationId: string, songId: string, version: number, filename: string): string {
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    return `orgs/${organizationId}/songs/${songId}/v${version}/${Date.now()}_${safeName}`;
  }

  async uploadBuffer(key: string, buffer: Buffer, contentType: string): Promise<StorageObjectMeta> {
    if (this.driver === 's3' && this.s3Client) {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: buffer,
          ContentType: contentType
        })
      );
      return { key, sizeBytes: buffer.length, contentType };
    }

    const fullPath = path.join(this.localBasePath, key);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, buffer);
    return { key, sizeBytes: buffer.length, contentType };
  }

  async getDownloadUrl(key: string, apiBaseUrl: string): Promise<string> {
    if (this.driver === 's3' && this.s3Client) {
      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: key
      });
      return await getSignedUrl(this.s3Client, command, { expiresIn: 3600 * 6 });
    }
    return `${apiBaseUrl}/api/storage/stream/${encodeURIComponent(key)}`;
  }

  async getStream(key: string): Promise<{ stream: Readable; contentType: string; size: number }> {
    if (this.driver === 's3' && this.s3Client) {
      const response = await this.s3Client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key
        })
      );
      return {
        stream: response.Body as Readable,
        contentType: response.ContentType || 'audio/wav',
        size: Number(response.ContentLength || 0)
      };
    }

    const fullPath = path.join(this.localBasePath, key);
    const stat = await fs.stat(fullPath);
    const { createReadStream } = await import('fs');
    return {
      stream: createReadStream(fullPath),
      contentType: 'audio/wav',
      size: stat.size
    };
  }

  async deleteObject(key: string): Promise<void> {
    if (this.driver === 's3' && this.s3Client) {
      await this.s3Client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: key
        })
      );
      return;
    }
    const fullPath = path.join(this.localBasePath, key);
    await fs.rm(fullPath, { force: true });
  }
}

export const storageService = new StorageService();
