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
    currency: 'coins' | 'diamonds';
    amount: string | number;
    description: string;
    created_at: string;
  }>;
}

export interface WalletSnapshot {
  coinBalance: number;
  diamondsEarned: number;
  transactions: WalletTransaction[];
}

const apiBaseUrl = (): string => {
  const value = import.meta.env.VITE_TOKFXE_API_URL?.trim();
  if (!value) {
    throw new Error('خادم المحفظة غير مضبوط بعد. يلزم تحديد VITE_TOKFXE_API_URL عند نشر الواجهة.');
  }
  return value.replace(/\/+$/, '');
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
  const [summary, history] = await Promise.all([
    request<WalletSummaryResponse>(user, ''),
    request<WalletHistoryResponse>(user, '/transactions?limit=50&offset=0'),
  ]);

  const coinBalance = Number(summary.coinBalance);
  const diamondsEarned = Number(summary.diamondsEarned);
  if (!Number.isSafeInteger(coinBalance) || coinBalance < 0 ||
      !Number.isSafeInteger(diamondsEarned) || diamondsEarned < 0 ||
      !Array.isArray(history.transactions)) {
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

  return { coinBalance, diamondsEarned, transactions };
}

export interface SendGiftResult {
  coinBalance: number;
}

export async function sendWalletGift(
  user: User,
  giftId: string,
  receiverUid: string,
): Promise<SendGiftResult> {
  await syncWalletUser(user);
  const token = await user.getIdToken();
  const response = await fetch(`${apiBaseUrl()}/api/wallet/gifts`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      giftId,
      receiverUid,
      idempotencyKey: crypto.randomUUID(),
    }),
  });

  const payload = await response.json().catch(() => null) as
    | { coinBalance?: string | number; error?: { message?: string; code?: string } }
    | null;
  if (!response.ok) {
    throw new Error(payload?.error?.message || 'تعذر إرسال الهدية من خادم المحفظة.');
  }

  const coinBalance = Number(payload?.coinBalance);
  if (payload?.coinBalance === undefined || !Number.isSafeInteger(coinBalance) || coinBalance < 0) {
    throw new Error('استجابة إرسال الهدية من الخادم غير صالحة.');
  }
  return { coinBalance };
}
