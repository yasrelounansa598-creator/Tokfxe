import type { User } from 'firebase/auth';
import type { WalletTransaction } from '../types';

interface WalletSummaryResponse {
  coinBalance: string | number;
  diamondsEarned: string | number;
  currency: 'coins';
}

interface WalletHistoryResponse {
  transactions: Array<{
    id: string | number;
    type: WalletTransaction['type'] | 'admin_adjustment' | 'refund';
    currency: 'coins' | 'diamonds' | 'gifts';
    amount: string | number;
    description: string;
    created_at: string;
  }>;
}

export interface WalletSnapshot {
  coinBalance: number;
  diamondsEarned: number;
  transactions: WalletTransaction[];
  inventory: Record<string, number>;
  supporterXp: number;
  creatorXp: number;
  supporterLevel: number;
  creatorLevel: number;
}

const apiBaseUrl = (): string => {
  const value = import.meta.env.VITE_TOKFXE_API_URL?.trim();
  // Use the current site origin; Nginx proxies /api/ to the backend.
  return value ? value.replace(/\/+$/, '') : '';
};

async function request<T>(user: User, path: string): Promise<T> {
  const token = await user.getIdToken();
  const response = await fetch(`${apiBaseUrl()}/api/wallet${path}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });

  const payload = await response.json().catch(() => null) as
    | { error?: { code?: string; message?: string } }
    | T
    | null;

  if (!response.ok) {
    const errorPayload = payload as { error?: { code?: string; message?: string } } | null;
    if (errorPayload?.error?.code === 'WALLET_NOT_READY' || errorPayload?.error?.code === 'USER_NOT_SYNCED') {
      throw new Error('حسابك لم تتم مزامنته مع قاعدة بيانات Tokfxe بعد. لم يتم تحميل رصيد تجريبي.');
    }
    throw new Error(errorPayload?.error?.message || 'تعذر الاتصال بخادم المحفظة.');
  }

  if (!payload) throw new Error('استجابة خادم المحفظة غير صالحة.');
  return payload as T;
}

export interface CreatorProgressSnapshot {
  supporterXp: number;
  creatorXp: number;
  supporterLevel: number;
  creatorLevel: number;
}

export async function loadPublicCreatorProgress(user: User, uid: string): Promise<CreatorProgressSnapshot> {
  const cleanUid = uid.trim();
  if (!cleanUid || cleanUid.length > 128) throw new Error('معرّف المستخدم غير صالح.');
  const progress = await request<CreatorProgressSnapshot>(user, `/progress/${encodeURIComponent(cleanUid)}`);
  const values = [progress.supporterXp, progress.creatorXp, progress.supporterLevel, progress.creatorLevel];
  if (!values.every((value) => Number.isSafeInteger(Number(value)) && Number(value) >= 0)) {
    throw new Error('بيانات مستويات المستخدم غير صالحة.');
  }
  return {
    supporterXp: Number(progress.supporterXp),
    creatorXp: Number(progress.creatorXp),
    supporterLevel: Number(progress.supporterLevel),
    creatorLevel: Number(progress.creatorLevel),
  };
}

async function syncWalletUser(user: User): Promise<void> {
  const token = await user.getIdToken();
  const response = await fetch(`${apiBaseUrl()}/api/users/sync`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });
  const payload = await response.json().catch(() => null) as
    | { error?: { message?: string } }
    | { synced?: boolean }
    | null;
  if (!response.ok) {
    const errorPayload = payload as { error?: { message?: string } } | null;
    throw new Error(errorPayload?.error?.message || 'تعذرت مزامنة حسابك مع خادم Tokfxe.');
  }
  if (!(payload as { synced?: boolean } | null)?.synced) {
    throw new Error('لم يؤكد خادم Tokfxe مزامنة الحساب.');
  }
}

export async function loadWallet(user: User): Promise<WalletSnapshot> {
  await syncWalletUser(user);
  const [summary, history, inventoryResponse, progress] = await Promise.all([
    request<WalletSummaryResponse>(user, ''),
    request<WalletHistoryResponse>(user, '/transactions?limit=50&offset=0'),
    request<{ items: Array<{ giftId: string; quantity: string | number }> }>(user, '/inventory'),
    request<{ supporterXp: string | number; creatorXp: string | number; supporterLevel: number; creatorLevel: number }>(user, '/progress'),
  ]);

  const coinBalance = Number(summary.coinBalance);
  const diamondsEarned = Number(summary.diamondsEarned);
  if (!Number.isSafeInteger(coinBalance) || coinBalance < 0 ||
      !Number.isSafeInteger(diamondsEarned) || diamondsEarned < 0 ||
      !Array.isArray(history.transactions) || !Array.isArray(inventoryResponse.items)) {
    throw new Error('بيانات المحفظة المستلمة غير صالحة.');
  }

  const transactions: WalletTransaction[] = history.transactions.map((transaction) => {
    const amount = Number(transaction.amount);
    const createdAt = new Date(transaction.created_at);
    if (!Number.isSafeInteger(amount) || !Number.isFinite(createdAt.getTime())) {
      throw new Error('يوجد سجل معاملة غير صالح في استجابة الخادم.');
    }
    return {
      id: String(transaction.id),
      type: transaction.type === 'admin_adjustment' || transaction.type === 'refund'
        ? 'purchase'
        : transaction.type,
      currency: transaction.currency,
      amount,
      description: transaction.description,
      timestamp: createdAt.toLocaleString('ar-DZ'),
    };
  });

  const inventory: Record<string, number> = {};
  for (const item of inventoryResponse.items) {
    const quantity = Number(item.quantity);
    if (!Number.isSafeInteger(quantity) || quantity < 0) throw new Error('بيانات مخزون الهدايا غير صالحة.');
    inventory[item.giftId] = quantity;
  }
  return { coinBalance, diamondsEarned, transactions, inventory, supporterXp: Number(progress.supporterXp), creatorXp: Number(progress.creatorXp), supporterLevel: progress.supporterLevel, creatorLevel: progress.creatorLevel };
}

export interface GiftInventoryActionResult {
  coinBalance?: number;
  remainingQuantity?: number;
  streamDiamondsCount?: number;
}

const pendingInventoryActionKeys = new Map<string, string>();

async function postInventoryAction(
  user: User,
  action: 'purchase' | 'send',
  body: Record<string, unknown>,
): Promise<{ result: GiftInventoryActionResult; signature: string }> {
  const signature = `${user.uid}:${action}:${JSON.stringify(body)}`;
  const idempotencyKey = pendingInventoryActionKeys.get(signature) ?? crypto.randomUUID();
  pendingInventoryActionKeys.set(signature, idempotencyKey);
  const token = await user.getIdToken();
  const response = await fetch(`${apiBaseUrl()}/api/wallet/inventory/${action}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ ...body, idempotencyKey }),
  });

  const payload = await response.json().catch(() => null) as
    | { error?: { message?: string } }
    | GiftInventoryActionResult
    | null;

  if (!response.ok) {
    const errorPayload = payload as { error?: { message?: string } } | null;
    throw new Error(errorPayload?.error?.message || 'تعذر تنفيذ عملية الهدية على الخادم.');
  }

  if (!payload) throw new Error('استجابة خادم الهدايا غير صالحة.');
  return { result: payload as GiftInventoryActionResult, signature };
}

export async function purchaseWalletGift(user: User, giftId: string, quantity = 1): Promise<GiftInventoryActionResult> {
  const action = await postInventoryAction(user, 'purchase', { giftId, quantity });
  const coinBalance = Number(action.result.coinBalance);
  if (!Number.isSafeInteger(coinBalance) || coinBalance < 0) throw new Error('رصيد العملات المستلم غير صالح.');
  pendingInventoryActionKeys.delete(action.signature);
  return { coinBalance };
}

export async function sendWalletGift(
  user: User,
  giftId: string,
  receiverUid: string,
  quantity = 1,
  streamUid?: string,
): Promise<GiftInventoryActionResult> {
  const action = await postInventoryAction(user, 'send', {
    giftId,
    receiverUid,
    quantity,
    ...(streamUid ? { streamUid } : {}),
  });
  const remainingQuantity = Number(action.result.remainingQuantity);
  if (!Number.isSafeInteger(remainingQuantity) || remainingQuantity < 0) throw new Error('كمية الهدية المتبقية غير صالحة.');
  const streamDiamondsCount =
    action.result.streamDiamondsCount !== undefined && Number.isSafeInteger(Number(action.result.streamDiamondsCount))
      ? Number(action.result.streamDiamondsCount)
      : undefined;
  pendingInventoryActionKeys.delete(action.signature);
  return { remainingQuantity, streamDiamondsCount };
}
