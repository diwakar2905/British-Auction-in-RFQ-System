import test from 'node:test';
import assert from 'node:assert/strict';
import { AuctionEngine } from '../services/auctionEngine.js';
import { BritishAuctionConfig, Quote, RFQ } from '../types.js';

function createMockRFQ(overrides: Partial<RFQ> = {}): RFQ {
  const baseTime = new Date('2026-12-01T12:00:00.000Z').getTime();
  return {
    id: 'rfq-1',
    referenceId: 'RFQ-2026-001',
    name: 'Mumbai to Rotterdam Ocean Freight',
    pickupServiceDate: '2026-12-10T08:00:00.000Z',
    bidStartTime: new Date(baseTime).toISOString(),
    initialBidCloseTime: new Date(baseTime + 60 * 60 * 1000).toISOString(), // 13:00
    currentBidCloseTime: new Date(baseTime + 60 * 60 * 1000).toISOString(), // 13:00
    forcedBidCloseTime: new Date(baseTime + 75 * 60 * 1000).toISOString(), // 13:15 (+15 min max)
    isBritishAuction: true,
    status: 'ACTIVE',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function createMockConfig(overrides: Partial<BritishAuctionConfig> = {}): BritishAuctionConfig {
  return {
    id: 'cfg-1',
    rfqId: 'rfq-1',
    triggerWindowMinutes: 10, // last 10 minutes (12:50 to 13:00)
    extensionDurationMinutes: 5, // +5 minutes
    triggerType: 'BID_RECEIVED',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function createMockQuote(carrier: string, total: number, timeStr: string): Quote {
  return {
    id: `q-${carrier}-${total}`,
    rfqId: 'rfq-1',
    carrierName: carrier,
    freightCharges: total * 0.7,
    originCharges: total * 0.15,
    destinationCharges: total * 0.15,
    totalAmount: total,
    transitTimeDays: 14,
    validityOfQuote: '2026-12-31',
    rankAtSubmission: 'L1',
    submittedAt: timeStr,
  };
}

test('British Auction: Outside trigger window should NOT extend auction', () => {
  const rfq = createMockRFQ();
  const config = createMockConfig({ triggerWindowMinutes: 10, extensionDurationMinutes: 5 });
  // Bid at 12:40 (20 minutes before 13:00 close; window starts at 12:50)
  const quote = createMockQuote('Carrier A', 1000, '2026-12-01T12:40:00.000Z');

  const result = AuctionEngine.evaluateExtension(rfq, config, [], quote);
  assert.equal(result.shouldExtend, false);
  assert.equal(result.newCloseTime, rfq.currentBidCloseTime);
  assert.match(result.reason, /outside the trigger window/i);
});

test('Mode A (BID_RECEIVED): Any bid within trigger window extends auction', () => {
  const rfq = createMockRFQ();
  const config = createMockConfig({
    triggerType: 'BID_RECEIVED',
    triggerWindowMinutes: 10,
    extensionDurationMinutes: 5,
  });
  // Bid at 12:55 (5 mins before 13:00 close)
  const quote = createMockQuote('Carrier B', 1200, '2026-12-01T12:55:00.000Z');

  const result = AuctionEngine.evaluateExtension(rfq, config, [], quote);
  assert.equal(result.shouldExtend, true);
  // Expected new close: 13:00 + 5 mins = 13:05
  assert.equal(result.newCloseTime, '2026-12-01T13:05:00.000Z');
  assert.equal(result.isClampedToForcedClose, false);
});

test('Mode B (ANY_RANK_CHANGE): New bid beating existing rank extends, but bottom bid does not', () => {
  const rfq = createMockRFQ();
  const config = createMockConfig({
    triggerType: 'ANY_RANK_CHANGE',
    triggerWindowMinutes: 10,
    extensionDurationMinutes: 5,
  });

  const existingQuotes = [
    createMockQuote('Carrier A', 1000, '2026-12-01T12:30:00.000Z'),
    createMockQuote('Carrier B', 1200, '2026-12-01T12:35:00.000Z'),
  ];

  // 1. Bid placed at 12:56 with price $1100 (beats Carrier B for L2 -> Rank Change!)
  const midQuote = createMockQuote('Carrier C', 1100, '2026-12-01T12:56:00.000Z');
  const resultRankChange = AuctionEngine.evaluateExtension(rfq, config, existingQuotes, midQuote);
  assert.equal(resultRankChange.shouldExtend, true);
  assert.equal(resultRankChange.newCloseTime, '2026-12-01T13:05:00.000Z');

  // 2. Bid placed at 12:57 with price $1500 (worse than all -> No rank change)
  const bottomQuote = createMockQuote('Carrier D', 1500, '2026-12-01T12:57:00.000Z');
  const resultNoChange = AuctionEngine.evaluateExtension(rfq, config, existingQuotes, bottomQuote);
  assert.equal(resultNoChange.shouldExtend, false);
  assert.match(resultNoChange.reason, /without altering existing supplier ranks/i);
});

test('Mode C (L1_RANK_CHANGE): Only new lowest price triggers extension', () => {
  const rfq = createMockRFQ();
  const config = createMockConfig({
    triggerType: 'L1_RANK_CHANGE',
    triggerWindowMinutes: 10,
    extensionDurationMinutes: 5,
  });

  const existingQuotes = [
    createMockQuote('Carrier A', 1000, '2026-12-01T12:30:00.000Z'), // Current L1 = $1000
    createMockQuote('Carrier B', 1200, '2026-12-01T12:35:00.000Z'),
  ];

  // Bid at 12:55 with price $1050 (beats B for L2, but does NOT beat L1)
  const nonL1Quote = createMockQuote('Carrier C', 1050, '2026-12-01T12:55:00.000Z');
  const resultNonL1 = AuctionEngine.evaluateExtension(rfq, config, existingQuotes, nonL1Quote);
  assert.equal(resultNonL1.shouldExtend, false);
  assert.match(resultNonL1.reason, /did not beat current lowest bid L1/i);

  // Bid at 12:58 with price $950 (beats L1 $1000 -> L1 changed!)
  const l1Quote = createMockQuote('Carrier D', 950, '2026-12-01T12:58:00.000Z');
  const resultL1 = AuctionEngine.evaluateExtension(rfq, config, existingQuotes, l1Quote);
  assert.equal(resultL1.shouldExtend, true);
  assert.equal(resultL1.newCloseTime, '2026-12-01T13:05:00.000Z');
});

test('Validation & Forced Close: Extension must NEVER exceed Forced Bid Close Time', () => {
  // Current close: 13:12. Forced close: 13:15. Extension duration: 5 minutes.
  // 13:12 + 5 mins = 13:17, which exceeds 13:15! It must clamp to 13:15!
  const rfq = createMockRFQ({
    currentBidCloseTime: '2026-12-01T13:12:00.000Z',
    forcedBidCloseTime: '2026-12-01T13:15:00.000Z',
  });
  const config = createMockConfig({
    triggerType: 'BID_RECEIVED',
    triggerWindowMinutes: 10,
    extensionDurationMinutes: 5,
  });

  // Bid placed at 13:10 (inside 13:02-13:12 trigger window)
  const quote = createMockQuote('Carrier X', 800, '2026-12-01T13:10:00.000Z');
  const result = AuctionEngine.evaluateExtension(rfq, config, [], quote);

  assert.equal(result.shouldExtend, true);
  assert.equal(result.isClampedToForcedClose, true);
  assert.equal(result.newCloseTime, '2026-12-01T13:15:00.000Z');
  assert.match(result.reason, /clamped to Forced Bid Close Time ceiling/i);
});

test('Auction Status Lifecycle Transitions', () => {
  const rfq = createMockRFQ({
    bidStartTime: '2026-12-01T10:00:00.000Z',
    currentBidCloseTime: '2026-12-01T11:00:00.000Z',
    forcedBidCloseTime: '2026-12-01T11:30:00.000Z',
  });

  assert.equal(AuctionEngine.computeStatus(rfq, new Date('2026-12-01T09:30:00.000Z')), 'UPCOMING');
  assert.equal(AuctionEngine.computeStatus(rfq, new Date('2026-12-01T10:30:00.000Z')), 'ACTIVE');
  assert.equal(AuctionEngine.computeStatus(rfq, new Date('2026-12-01T11:15:00.000Z')), 'CLOSED');
  assert.equal(AuctionEngine.computeStatus(rfq, new Date('2026-12-01T11:45:00.000Z')), 'FORCE_CLOSED');
});
