import { auth } from '../firebase/config';

type MediaFolder = 'videos' | 'photos' | 'avatars' | 'audio';

interface CloudinarySignature {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  uploadPreset: string;
  folder: string;
  publicId: string;
}

const apiBaseUrl = (): string => {
  const value = import.meta.env.VITE_TOKFXE_API_URL?.trim();
  return value ? value.replace(/\/+$/, '') : '';
};

const allowedMimeTypes: Record<MediaFolder, ReadonlySet<string>> = {
  videos: new Set(['video/mp4', 'video/webm', 'video/quicktime']),
  audio: new Set(['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/webm']),
  photos: new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  avatars: new Set(['image/jpeg', 'image/png', 'image/webp']),
};

async function detectMediaMimeType(file: File | Blob, folder: MediaFolder): Promise<string | null> {
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end));
  const startsWith = (...values: number[]) => values.every((value, index) => bytes[index] === value);

  if (startsWith(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a') return 'image/gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return 'audio/wav';
  if (ascii(0, 4) === 'OggS') return 'audio/ogg';
  if (ascii(0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (startsWith(0x1a, 0x45, 0xdf, 0xa3)) {
    return folder === 'audio' ? 'audio/webm' : 'video/webm';
  }
  if (ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12);
    if (brand === 'qt  ') return 'video/quicktime';
    return folder === 'audio' ? 'audio/mp4' : 'video/mp4';
  }
  return null;
}

async function getUploadSignature(folder: MediaFolder, userId: string): Promise<CloudinarySignature> {
  const currentUser = auth?.currentUser;
  if (!currentUser || currentUser.uid !== userId) {
    throw new Error('يجب تسجيل الدخول بحسابك قبل رفع الملفات.');
  }

  const token = await currentUser.getIdToken();
  const response = await fetch(`${apiBaseUrl()}/api/media/cloudinary/signature`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ folder }),
  });
  const payload = await response.json().catch(() => null) as
    | (CloudinarySignature & { error?: { message?: string } })
    | null;

  if (!response.ok || !payload?.signature || !payload.cloudName || !payload.apiKey
      || !payload.uploadPreset || !payload.folder || !payload.publicId
      || !Number.isSafeInteger(payload.timestamp) || payload.timestamp <= 0) {
    throw new Error(payload?.error?.message || 'تعذر الحصول على توقيع آمن لرفع الملف.');
  }
  return payload;
}

export async function uploadMediaToStorage(
  file: File | Blob,
  folder: MediaFolder,
  userId: string,
  onProgress?: (progressPercent: number) => void
): Promise<{ downloadUrl: string; storagePath: string; isFallback?: boolean }> {
  const isVideo = folder === 'videos';
  const isAudio = folder === 'audio';
  const maxBytes = isVideo ? 100 * 1024 * 1024 : isAudio ? 20 * 1024 * 1024 : 10 * 1024 * 1024;
  const allowed = allowedMimeTypes[folder];
  const declaredMimeType = file.type.trim().toLowerCase();
  const detectedMimeType = await detectMediaMimeType(file, folder);
  const mimeType = declaredMimeType && declaredMimeType !== 'application/octet-stream'
    ? declaredMimeType
    : detectedMimeType;

  if (!mimeType || !detectedMimeType || !allowed.has(mimeType) || mimeType !== detectedMimeType) {
    throw new Error(isVideo
      ? 'صيغة الفيديو غير مدعومة أو لا تطابق محتوى الملف. استخدم MP4 أو WebM أو MOV.'
      : isAudio ? 'صيغة الصوت غير مدعومة أو لا تطابق محتوى الملف.'
        : 'صيغة الصورة غير مدعومة أو لا تطابق محتوى الملف. استخدم JPEG أو PNG أو WebP.');
  }

  if (file.size <= 0 || file.size > maxBytes) {
    throw new Error(isVideo
      ? 'حجم الفيديو يجب ألا يتجاوز 100 ميغابايت.'
      : isAudio ? 'حجم الملف الصوتي يجب ألا يتجاوز 20 ميغابايت.'
        : 'حجم الصورة يجب ألا يتجاوز 10 ميغابايت.');
  }

  if (!/^[A-Za-z0-9_-]{1,128}$/.test(userId)) {
    throw new Error('معرّف المستخدم غير صالح لرفع الملف.');
  }

  const signed = await getUploadSignature(folder, userId);
  const formData = new FormData();
  formData.append('file', file);
  formData.append('api_key', signed.apiKey);
  formData.append('timestamp', String(signed.timestamp));
  formData.append('signature', signed.signature);
  formData.append('upload_preset', signed.uploadPreset);
  formData.append('folder', signed.folder);
  formData.append('public_id', signed.publicId);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(signed.cloudName)}/auto/upload`;

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint);
    xhr.timeout = 120_000;

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const response = JSON.parse(xhr.responseText) as {
          secure_url?: string;
          public_id?: string;
          error?: { message?: string };
        };
        const expectedPrefix = `https://res.cloudinary.com/${signed.cloudName}/`;
        if (xhr.status >= 200 && xhr.status < 300) {
          if (!response.secure_url?.startsWith(expectedPrefix) || !response.public_id) {
            reject(new Error('استجابة Cloudinary غير صالحة.'));
            return;
          }
          onProgress?.(100);
          resolve({
            downloadUrl: response.secure_url,
            storagePath: response.public_id,
            isFallback: false,
          });
          return;
        }
        reject(new Error(response.error?.message || 'فشل رفع الملف إلى Cloudinary.'));
      } catch (error) {
        reject(error);
      }
    };

    xhr.onerror = () => reject(new Error('حدث خطأ في الشبكة أثناء رفع الملف.'));
    xhr.ontimeout = () => reject(new Error('انتهت مهلة رفع الملف.'));
    xhr.send(formData);
  });
}
