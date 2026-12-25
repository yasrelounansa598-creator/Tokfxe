import assert from 'node:assert/strict';
import test from 'node:test';
import { matchesGiftPurchase, matchesGiftSend } from '../src/utils/giftIdempotency.js';

test('purchase idempotency accepts only the original gift and quantity', () => {
  const record = { gift_id: 'gift-rose', quantity: '2', transaction_type: 'purchase' };
  assert.equal(matchesGiftPurchase(record, 'gift-rose', 2), true);
  assert.equal(matchesGiftPurchase(record, 'gift-crown', 2), false);
  assert.equal(matchesGiftPurchase(record, 'gift-rose', 3), false);
  assert.equal(matchesGiftPurchase({ ...record, transaction_type: 'sent' }, 'gift-rose', 2), false);
});

test('send idempotency accepts only the original gift, quantity, receiver, and stream', () => {
  const record = {
    gift_id: 'gift-neon-heart',
    quantity: 4,
    transaction_type: 'sent',
    counterparty_user_id: '42',
    stream_uid: 'stream-123',
  };
  assert.equal(matchesGiftSend(record, 'gift-neon-heart', 4, 42, 'stream-123'), true);
  assert.equal(matchesGiftSend(record, 'gift-rose', 4, 42, 'stream-123'), false);
  assert.equal(matchesGiftSend(record, 'gift-neon-heart', 3, 42, 'stream-123'), false);
  assert.equal(matchesGiftSend(record, 'gift-neon-heart', 4, 43, 'stream-123'), false);
  assert.equal(matchesGiftSend(record, 'gift-neon-heart', 4, 42, 'another-stream'), false);
  assert.equal(matchesGiftSend(record, 'gift-neon-heart', 4, 42), false);
  assert.equal(matchesGiftSend({ ...record, transaction_type: 'purchase' }, 'gift-neon-heart', 4, 42, 'stream-123'), false);
});
