export interface GiftInventoryIdempotencyRecord {
  gift_id: string;
  quantity: number | string;
  transaction_type: string;
  counterparty_user_id?: number | string | null;
  stream_uid?: string | null;
}

export function matchesGiftPurchase(
  record: GiftInventoryIdempotencyRecord,
  giftId: string,
  quantity: number,
): boolean {
  return record.transaction_type === 'purchase'
    && record.gift_id === giftId
    && Number(record.quantity) === quantity;
}

export function matchesGiftSend(
  record: GiftInventoryIdempotencyRecord,
  giftId: string,
  quantity: number,
  receiverUserId: number | string,
  streamUid?: string,
): boolean {
  return record.transaction_type === 'sent'
    && record.gift_id === giftId
    && Number(record.quantity) === quantity
    && String(record.counterparty_user_id) === String(receiverUserId)
    && String(record.stream_uid ?? '') === String(streamUid ?? '');
}
