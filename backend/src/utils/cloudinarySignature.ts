import { createHash } from 'node:crypto';

export function createCloudinaryUploadSignature(input: {
  folder: string;
  publicId: string;
  timestamp: number;
  uploadPreset: string;
  apiSecret: string;
}): string {
  if (!input.folder || !input.publicId || !Number.isSafeInteger(input.timestamp) || input.timestamp <= 0 || !input.apiSecret || !input.uploadPreset) {
    throw new Error('Invalid Cloudinary signature input.');
  }

  const parameters = {
    folder: input.folder,
    public_id: input.publicId,
    timestamp: String(input.timestamp),
    upload_preset: input.uploadPreset,
  };
  const toSign = Object.entries(parameters)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join('&');

  return createHash('sha256').update(toSign + input.apiSecret, 'utf8').digest('hex');
}
