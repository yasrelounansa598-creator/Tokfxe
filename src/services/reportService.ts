import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  query,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/firestore';

export type ReportTargetType = 'video' | 'comment' | 'user';

export interface StoredContentReport {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  reporterUid: string;
  reporterName: string;
  reason: string;
  details: string;
  createdAt: string;
  status: 'pending' | 'resolved' | 'dismissed';
  resolution?: 'reviewed';
  resolvedBy?: string;
  resolvedAt?: string;
}

export async function createContentReport(input: {
  targetType: ReportTargetType;
  targetId: string;
  reporterUid: string;
  reporterName: string;
  reason: string;
  details?: string;
}): Promise<string> {
  if (!db) throw new Error('FIRESTORE_UNAVAILABLE');
  if (!input.reporterUid || !input.targetId.trim() || !input.reason.trim()) {
    throw new Error('INVALID_REPORT');
  }

  const report = {
    targetType: input.targetType,
    targetId: input.targetId.trim().slice(0, 160),
    reporterUid: input.reporterUid,
    reporterName: input.reporterName.trim().slice(0, 100),
    reason: input.reason.trim().slice(0, 120),
    details: (input.details || '').trim().slice(0, 1000),
    createdAt: new Date().toISOString(),
    status: 'pending' as const,
  };

  const ref = await addDoc(collection(db, 'reports'), report);
  return ref.id;
}

export function subscribeToModerationReports(
  onChange: (reports: StoredContentReport[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  if (!db) {
    onError(new Error('FIRESTORE_UNAVAILABLE'));
    return () => undefined;
  }

  return onSnapshot(
    query(collection(db, 'reports')),
    (snapshot) => {
      const reports = snapshot.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      } as StoredContentReport));
      reports.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onChange(reports);
    },
    (error) => onError(error),
  );
}

export async function markContentReportReviewed(
  reportId: string,
  adminUid: string,
): Promise<void> {
  if (!db) throw new Error('FIRESTORE_UNAVAILABLE');
  if (!reportId || !adminUid) throw new Error('INVALID_REPORT_REVIEW');

  await updateDoc(doc(db, 'reports', reportId), {
    status: 'dismissed',
    resolution: 'reviewed',
    resolvedBy: adminUid,
    resolvedAt: new Date().toISOString(),
  });
}
