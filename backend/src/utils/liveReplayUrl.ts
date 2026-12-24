import { createHash, createHmac } from 'node:crypto';
import type { LiveReplayConfig } from './liveReplayHelper.js';

const ALGORITHM = 'AWS4-HMAC-SHA256';
const MAX_EXPIRES_SECONDS = 900;

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac('sha256', key).update(value, 'utf8').digest();
}

function encodePath(path: string): string {
  return path
    .split('/')
    .map((part) => encodeURIComponent(decodeURIComponent(part))
      .replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`))
    .join('/');
}

function encodeQuery(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function buildObjectUrl(config: LiveReplayConfig, objectKey: string): URL {
  let url: URL;
  if (config.endpoint) {
    url = new URL(config.endpoint);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      throw new Error('Replay storage endpoint must use HTTP or HTTPS.');
    }
    const basePath = url.pathname.replace(/\/+$/, '');
    if (config.forcePathStyle) {
      url.pathname = `${basePath}/${config.bucket}/${objectKey}`;
    } else {
      url.hostname = `${config.bucket}.${url.hostname}`;
      url.pathname = `${basePath}/${objectKey}`;
    }
  } else {
    url = new URL(`https://${config.bucket}.s3.${config.region}.amazonaws.com/${objectKey}`);
  }
  url.search = '';
  url.hash = '';
  url.pathname = encodePath(url.pathname);
  return url;
}

/**
 * Creates a short-lived S3-compatible GET URL without exposing the secret key.
 * The bucket must remain private; access is limited to the authenticated host
 * by the route that calls this helper.
 */
export function createLiveReplayPresignedUrl(
  config: LiveReplayConfig,
  objectKey: string,
  expiresSeconds = 300,
  now = new Date(),
): { url: string; expiresAt: string } {
  if (!objectKey || objectKey.startsWith('/') || objectKey.split('/').includes('..')) {
    throw new Error('Invalid replay object key.');
  }
  if (!Number.isInteger(expiresSeconds) || expiresSeconds < 1 || expiresSeconds > MAX_EXPIRES_SECONDS) {
    throw new Error('Replay URL expiry must be between 1 and 900 seconds.');
  }

  const url = buildObjectUrl(config, objectKey);
  const host = url.host;
  const date = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = date.slice(0, 8);
  const scope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const params: Record<string, string> = {
    'X-Amz-Algorithm': ALGORITHM,
    'X-Amz-Credential': `${config.accessKey}/${scope}`,
    'X-Amz-Date': date,
    'X-Amz-Expires': String(expiresSeconds),
    'X-Amz-SignedHeaders': 'host',
  };
  const canonicalQuery = Object.entries(params)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${encodeQuery(key)}=${encodeQuery(value)}`)
    .join('&');
  const canonicalRequest = [
    'GET',
    url.pathname,
    canonicalQuery,
    `host:${host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');
  const stringToSign = [
    ALGORITHM,
    date,
    scope,
    sha256(canonicalRequest),
  ].join('\n');
  const dateKey = hmac(`AWS4${config.secretKey}`, dateStamp);
  const regionKey = hmac(dateKey, config.region);
  const serviceKey = hmac(regionKey, 's3');
  const signingKey = hmac(serviceKey, 'aws4_request');
  const signature = createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');

  url.search = `${canonicalQuery}&X-Amz-Signature=${signature}`;
  return {
    url: url.toString(),
    expiresAt: new Date(now.getTime() + expiresSeconds * 1000).toISOString(),
  };
}
