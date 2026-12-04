import { localDb } from "./localDb";

export interface LocalMediaRecord {
  id: string;
  blob: Blob;
  mimeType: string;
  size: number;
  createdAt: number;
  ownerId: string;
}

export async function saveMediaLocally(file: Blob, ownerId: string): Promise<LocalMediaRecord> {
  if (!file.size) throw new Error("Cannot save an empty media file.");
  if (!ownerId.trim()) throw new Error("A media owner ID is required.");

  const record: LocalMediaRecord = {
    id: crypto.randomUUID(),
    blob: file,
    mimeType: file.type || "application/octet-stream",
    size: file.size,
    createdAt: Date.now(),
    ownerId,
  };
  await localDb.put("media", record.id, record);
  return record;
}

export async function getLocalMedia(id: string): Promise<LocalMediaRecord | undefined> {
  return localDb.get<LocalMediaRecord>("media", id);
}

export async function deleteLocalMedia(id: string): Promise<void> {
  await localDb.delete("media", id);
}

/** Create a temporary URL; callers must revoke it when the media is no longer displayed. */
export async function createLocalMediaUrl(id: string): Promise<string | null> {
  const record = await getLocalMedia(id);
  return record ? URL.createObjectURL(record.blob) : null;
}

export async function getLocalMediaUsage(): Promise<{ items: number; bytes: number }> {
  const records = await localDb.getAll<LocalMediaRecord>("media");
  return records.reduce(
    (usage, record) => ({ items: usage.items + 1, bytes: usage.bytes + (record.size || record.blob?.size || 0) }),
    { items: 0, bytes: 0 },
  );
}
