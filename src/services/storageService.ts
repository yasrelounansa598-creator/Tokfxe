
/**
 * Cloudinary Storage Service
 * Project: TOK FXE
 * Free unsigned uploads
 */

const CLOUDINARY_CLOUD_NAME = 'aurmk69h';
const CLOUDINARY_UPLOAD_PRESET = 'tke-fxe';

export async function uploadMediaToStorage(
  file: File | Blob,
  folder: 'videos' | 'photos' | 'avatars' | 'audio',
  userId: string,
  onProgress?: (progressPercent: number) => void
): Promise<{
  downloadUrl: string;
  storagePath: string;
  isFallback?: boolean;
}> {

  const isVideo = folder === 'videos';
  const isAudio = folder === 'audio';
  const maxBytes = isVideo ? 100 * 1024 * 1024 : isAudio ? 20 * 1024 * 1024 : 10 * 1024 * 1024;
  const allowedMimePrefix = isVideo ? 'video/' : isAudio ? 'audio/' : 'image/';

  if (file.type && !file.type.startsWith(allowedMimePrefix)) {
    throw new Error(isVideo
      ? 'يُسمح برفع ملفات الفيديو فقط.'
      : isAudio ? 'يُسمح برفع الملفات الصوتية فقط.' : 'يُسمح برفع الصور فقط.');
  }

  if (file.size <= 0 || file.size > maxBytes) {
    throw new Error(isVideo
      ? 'حجم الفيديو يجب ألا يتجاوز 100 ميغابايت.'
      : isAudio ? 'حجم الملف الصوتي يجب ألا يتجاوز 20 ميغابايت.'
        : 'حجم الصورة يجب ألا يتجاوز 10 ميغابايت.');
  }

  if (!userId.trim()) {
    throw new Error('معرّف المستخدم غير صالح لرفع الملف.');
  }

  const timestamp = Date.now();

  const fileName = `${userId}_${timestamp}`;

  const storagePath = `${folder}/${userId}/${fileName}`;

  const endpoint =
    `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/auto/upload`;

  const formData = new FormData();

  formData.append('file', file);
  formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
  formData.append('public_id', storagePath);

  return new Promise((resolve, reject) => {

    const xhr = new XMLHttpRequest();

    xhr.open('POST', endpoint);
    xhr.timeout = 120_000;

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const percent = Math.round(
          (event.loaded / event.total) * 100
        );

        onProgress(percent);
      }
    };

    xhr.onload = () => {
      try {
        const response = JSON.parse(xhr.responseText);

        if (xhr.status >= 200 && xhr.status < 300) {

          if (!response.secure_url || !response.public_id) {
            reject(new Error('Invalid Cloudinary response'));
            return;
          }

          if (onProgress) onProgress(100);

          resolve({
            downloadUrl: response.secure_url,
            storagePath: response.public_id,
            isFallback: false
          });

        } else {
          reject(
            new Error(
              response.error?.message ||
              'Cloudinary upload failed'
            )
          );
        }

      } catch (error) {
        reject(error);
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error during upload'));
    };

    xhr.ontimeout = () => {
      reject(new Error('Upload timed out'));
    };

    xhr.send(formData);
  });
}
