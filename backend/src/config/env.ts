import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  FIREBASE_PROJECT_ID: z.string().min(1).default('tok-fxe'),
  HOST: z.string().min(1).default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8091),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  POSTGRES_HOST: z.string().min(1).default('tokfxe-postgres'),
  POSTGRES_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
  POSTGRES_DB: z.string().min(1).default('tokfxe'),
  POSTGRES_USER: z.string().min(1),
  POSTGRES_PASSWORD: z.string().min(1),
  DATABASE_URL: z.string().min(1).optional(),
  CLOUDINARY_CLOUD_NAME: z.string().trim().min(1).optional(),
  CLOUDINARY_API_KEY: z.string().trim().min(1).optional(),
  CLOUDINARY_API_SECRET: z.string().trim().min(1).optional(),
  CLOUDINARY_UPLOAD_PRESET_VIDEO: z.string().trim().min(1).optional(),
  CLOUDINARY_UPLOAD_PRESET_IMAGE: z.string().trim().min(1).optional(),
  CLOUDINARY_UPLOAD_PRESET_AUDIO: z.string().trim().min(1).optional(),
});

export interface AppEnv {
  FIREBASE_PROJECT_ID: string;
  NODE_ENV: 'development' | 'test' | 'production';
  HOST: string;
  PORT: number;
  CORS_ORIGINS: string[];
  POSTGRES_HOST: string;
  POSTGRES_PORT: number;
  POSTGRES_DB: string;
  POSTGRES_USER: string;
  POSTGRES_PASSWORD: string;
  DATABASE_URL: string;
  CLOUDINARY_CLOUD_NAME?: string;
  CLOUDINARY_API_KEY?: string;
  CLOUDINARY_API_SECRET?: string;
  CLOUDINARY_UPLOAD_PRESET_VIDEO?: string;
  CLOUDINARY_UPLOAD_PRESET_IMAGE?: string;
  CLOUDINARY_UPLOAD_PRESET_AUDIO?: string;
}

export function loadEnv(rawEnv: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = envSchema.safeParse(rawEnv);

  if (!parsed.success) {
    const missingFields = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`Invalid backend environment configuration. Check fields: ${missingFields}`);
  }

  const data = parsed.data;
  const derivedUrl = `postgresql://${encodeURIComponent(data.POSTGRES_USER)}:${encodeURIComponent(
    data.POSTGRES_PASSWORD
  )}@${data.POSTGRES_HOST}:${data.POSTGRES_PORT}/${data.POSTGRES_DB}`;

  const effectiveDatabaseUrl = data.DATABASE_URL ?? derivedUrl;

  let urlObj: URL;
  try {
    urlObj = new URL(effectiveDatabaseUrl);
  } catch {
    throw new Error('Invalid DATABASE_URL format.');
  }

  if (urlObj.protocol !== 'postgres:' && urlObj.protocol !== 'postgresql:') {
    throw new Error('DATABASE_URL must use postgres:// or postgresql:// protocol.');
  }

  const urlDb = urlObj.pathname.replace(/^\//, '');
  const urlPort = urlObj.port ? Number(urlObj.port) : 5432;
  const urlUser = decodeURIComponent(urlObj.username);
  const urlPassword = decodeURIComponent(urlObj.password);

  if (
    urlObj.hostname !== data.POSTGRES_HOST ||
    urlPort !== data.POSTGRES_PORT ||
    urlDb !== data.POSTGRES_DB ||
    urlUser !== data.POSTGRES_USER ||
    urlPassword !== data.POSTGRES_PASSWORD
  ) {
    throw new Error(
      'Mismatch between DATABASE_URL and POSTGRES_HOST/POSTGRES_PORT/POSTGRES_DB/POSTGRES_USER/POSTGRES_PASSWORD.'
    );
  }

  if (data.POSTGRES_DB !== 'tokfxe') {
    throw new Error('POSTGRES_DB must be set to "tokfxe" for isolated Tokfxe database.');
  }

  const corsOrigins = data.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    FIREBASE_PROJECT_ID: data.FIREBASE_PROJECT_ID,
    NODE_ENV: data.NODE_ENV,
    HOST: data.HOST,
    PORT: data.PORT,
    CORS_ORIGINS: corsOrigins,
    POSTGRES_HOST: data.POSTGRES_HOST,
    POSTGRES_PORT: data.POSTGRES_PORT,
    POSTGRES_DB: data.POSTGRES_DB,
    POSTGRES_USER: data.POSTGRES_USER,
    POSTGRES_PASSWORD: data.POSTGRES_PASSWORD,
    DATABASE_URL: effectiveDatabaseUrl,
    ...(data.CLOUDINARY_CLOUD_NAME ? { CLOUDINARY_CLOUD_NAME: data.CLOUDINARY_CLOUD_NAME } : {}),
    ...(data.CLOUDINARY_API_KEY ? { CLOUDINARY_API_KEY: data.CLOUDINARY_API_KEY } : {}),
    ...(data.CLOUDINARY_API_SECRET ? { CLOUDINARY_API_SECRET: data.CLOUDINARY_API_SECRET } : {}),
    ...(data.CLOUDINARY_UPLOAD_PRESET_VIDEO ? { CLOUDINARY_UPLOAD_PRESET_VIDEO: data.CLOUDINARY_UPLOAD_PRESET_VIDEO } : {}),
    ...(data.CLOUDINARY_UPLOAD_PRESET_IMAGE ? { CLOUDINARY_UPLOAD_PRESET_IMAGE: data.CLOUDINARY_UPLOAD_PRESET_IMAGE } : {}),
    ...(data.CLOUDINARY_UPLOAD_PRESET_AUDIO ? { CLOUDINARY_UPLOAD_PRESET_AUDIO: data.CLOUDINARY_UPLOAD_PRESET_AUDIO } : {}),
  };
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = loadEnv();
  }
  return cachedEnv;
}
