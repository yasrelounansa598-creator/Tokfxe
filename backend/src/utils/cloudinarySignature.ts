import { createHash } from 'node:crypto';

export function createCloudinaryUploadSignature(input: {
  folder: string;
  publicId: string;
  timestamp: number;
  apiSecret: string;
}): string {
  if (!input.folder || !input.publicId || !Number.isSafeInteger(input.timestamp) || input.timestamp <= 0 || !input.apiSecret) {
    throw new Error('Invalid Cloudinary signature input.');
  }

  const parameters = {
    folder: input.folder,
    public_id: input.publicId,
    timestamp: String(input.timestamp),
  };
  const toSign = Object.entries(parameters)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join('&');

  return createHash('sha1').update(toSign + input.apiSecret, 'utf8').digest('hex');
}
