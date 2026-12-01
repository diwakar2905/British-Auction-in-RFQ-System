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
    id: `q-${carrier}-${total}-${timeStr}`,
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

test('Bid outside trigger window should NOT extend auction', () => {
  const rfq = createMockRFQ();
  const config = createMockConfig({ triggerWindowMinutes: 10, extensionDurationMinutes: 5 });
  // Bid at 12:40 (20 minutes before 13:00 close; window starts at 12:50)
  const quote = createMockQuote('Carrier A', 1000, '2026-12-01T12:40:00.000Z');

  const result = AuctionEngine.evaluateExtension(rfq, config, [], quote);
  assert.equal(result.shouldExtend, false);
  assert.equal(result.newCloseTime, rfq.currentBidCloseTime);
  assert.match(result.reason, /outside the trigger window/i);
});

test('Bid exactly at trigger window start SHOULD extend if trigger qualifies', () => {
  const rfq = createMockRFQ();
  const config = createMockConfig({
    triggerType: 'BID_RECEIVED',
    triggerWindowMinutes: 10,
    extensionDurationMinutes: 5,
  });
  // Close is 13:00, X = 10 mins -> window starts at exact 12:50:00.000Z
  const quote = createMockQuote('Carrier A', 1000, '2026-12-01T12:50:00.000Z');

  const result = AuctionEngine.evaluateExtension(rfq, config, [], quote);
  assert.equal(result.shouldExtend, true);
  assert.equal(result.newCloseTime, '2026-12-01T13:05:00.000Z');
});

test('Mode A (BID_RECEIVED): Any bid within trigger window extends auction', () => {
  const rfq = createMockRFQ();
  const config = createMockConfig({
    triggerType: 'BID_RECEIVED',
    triggerWindowMinutes: 10,
    extensionDurationMinutes: 5,
  });
  const quote = createMockQuote('Carrier B', 1200, '2026-12-01T12:55:00.000Z');

  const result = AuctionEngine.evaluateExtension(rfq, config, [], quote);
  assert.equal(result.shouldExtend, true);
  assert.equal(result.newCloseTime, '2026-12-01T13:05:00.000Z');
  assert.equal(result.isClampedToForcedClose, false);
});

test('Mode B (ANY_RANK_CHANGE): L3 becoming L2 triggers extension, bottom bid or rank-preserving price drop does not', () => {
  const rfq = createMockRFQ();
  const config = createMockConfig({
    triggerType: 'ANY_RANK_CHANGE',
    triggerWindowMinutes: 10,
    extensionDurationMinutes: 5,
  });

  const existingQuotes = [
    createMockQuote('Supplier A', 1000, '2026-12-01T12:30:00.000Z'), // L1
    createMockQuote('Supplier B', 1100, '2026-12-01T12:35:00.000Z'), // L2
    createMockQuote('Supplier C', 1300, '2026-12-01T12:40:00.000Z'), // L3
  ];

  // 1. L3 (Supplier C) bids $1050 -> becomes L2 (displaces B to L3) -> Mode B SHOULD extend!
  const l3ToL2Quote = createMockQuote('Supplier C', 1050, '2026-12-01T12:55:00.000Z');
  const resL3ToL2 = AuctionEngine.evaluateExtension(rfq, config, existingQuotes, l3ToL2Quote);
  assert.equal(resL3ToL2.shouldExtend, true);
  assert.equal(resL3ToL2.newCloseTime, '2026-12-01T13:05:00.000Z');

  // 2. Supplier B (L2 at $1100) improves price to $1050 while A is $1000 -> remains L2 -> NO Mode B extension!
  const sameRankQuote = createMockQuote('Supplier B', 1050, '2026-12-01T12:56:00.000Z');
  const resSameRank = AuctionEngine.evaluateExtension(rfq, config, existingQuotes, sameRankQuote);
  assert.equal(resSameRank.shouldExtend, false);

  // 3. New Supplier D bids $1500 (bottom L4) -> NO Mode B extension!
  const bottomQuote = createMockQuote('Supplier D', 1500, '2026-12-01T12:57:00.000Z');
  const resBottom = AuctionEngine.evaluateExtension(rfq, config, existingQuotes, bottomQuote);
  assert.equal(resBottom.shouldExtend, false);
});

test('Mode C (L1_RANK_CHANGE): Existing L1 supplier reducing price must NOT extend; new L1 supplier MUST extend', () => {
  const rfq = createMockRFQ();
  const config = createMockConfig({
    triggerType: 'L1_RANK_CHANGE',
    triggerWindowMinutes: 10,
    extensionDurationMinutes: 5,
  });

  const existingQuotes = [
    createMockQuote('Supplier A', 1000, '2026-12-01T12:30:00.000Z'), // L1 = Supplier A ($1000)
    createMockQuote('Supplier B', 1100, '2026-12-01T12:35:00.000Z'), // L2 = Supplier B ($1100)
    createMockQuote('Supplier C', 1300, '2026-12-01T12:40:00.000Z'), // L3 = Supplier C ($1300)
  ];

  // 1. Existing L1 (Supplier A) reduces their own price to $900 -> L1 supplier identity did NOT change -> NO extension!
  const selfImproveQuote = createMockQuote('Supplier A', 900, '2026-12-01T12:54:00.000Z');
  const resSelfImprove = AuctionEngine.evaluateExtension(rfq, config, existingQuotes, selfImproveQuote);
  assert.equal(resSelfImprove.shouldExtend, false);
  assert.match(resSelfImprove.reason, /identity did not change/i);

  // 2. L3 (Supplier C) bids $1050 (becomes L2, still behind L1 Supplier A $1000) -> NO Mode C extension!
  const l3ToL2Quote = createMockQuote('Supplier C', 1050, '2026-12-01T12:55:00.000Z');
  const resL3ToL2 = AuctionEngine.evaluateExtension(rfq, config, existingQuotes, l3ToL2Quote);
  assert.equal(resL3ToL2.shouldExtend, false);

  // 3. Supplier B bids $950 (beats Supplier A $1000 -> new L1 supplier!) -> SHOULD extend!
  const newL1Quote = createMockQuote('Supplier B', 950, '2026-12-01T12:58:00.000Z');
  const resNewL1 = AuctionEngine.evaluateExtension(rfq, config, existingQuotes, newL1Quote);
  assert.equal(resNewL1.shouldExtend, true);
  assert.equal(resNewL1.newCloseTime, '2026-12-01T13:05:00.000Z');
});

test('Same supplier submitting multiple quotes yields ONE supplier rank on leaderboard', () => {
  const quotes = [
    createMockQuote('Supplier A', 1000, '2026-12-01T12:10:00.000Z'),
    createMockQuote('Supplier A', 900, '2026-12-01T12:20:00.000Z'),
    createMockQuote('Supplier B', 1100, '2026-12-01T12:25:00.000Z'),
  ];

  const leaderboard = AuctionEngine.getSupplierLeaderboard(quotes);
  assert.equal(leaderboard.length, 2);
  assert.equal(leaderboard[0].carrierName, 'Supplier A');
  assert.equal(leaderboard[0].rank, 'L1');
  assert.equal(leaderboard[0].lowestQuote.totalAmount, 900);
  assert.equal(leaderboard[0].totalBidsBySupplier, 2);

  assert.equal(leaderboard[1].carrierName, 'Supplier B');
  assert.equal(leaderboard[1].rank, 'L2');
  assert.equal(leaderboard[1].lowestQuote.totalAmount, 1100);
  assert.equal(leaderboard[1].totalBidsBySupplier, 1);
});

test('Extension crossing Forced Bid Close Time must be strictly capped at Forced Close', () => {
  const rfq = createMockRFQ({
    currentBidCloseTime: '2026-12-01T13:12:00.000Z',
    forcedBidCloseTime: '2026-12-01T13:15:00.000Z',
  });
  const config = createMockConfig({
    triggerType: 'BID_RECEIVED',
    triggerWindowMinutes: 10,
    extensionDurationMinutes: 5,
  });

  const quote = createMockQuote('Carrier X', 800, '2026-12-01T13:10:00.000Z');
  const result = AuctionEngine.evaluateExtension(rfq, config, [], quote);

  assert.equal(result.shouldExtend, true);
  assert.equal(result.isClampedToForcedClose, true);
  assert.equal(result.newCloseTime, '2026-12-01T13:15:00.000Z');
  assert.match(result.reason, /clamped to Forced Bid Close Time ceiling/i);
});

test('Bid at exact Forced Bid Close Time does not extend', () => {
  const rfq = createMockRFQ({
    currentBidCloseTime: '2026-12-01T13:15:00.000Z',
    forcedBidCloseTime: '2026-12-01T13:15:00.000Z',
  });
  const config = createMockConfig();
  const quote = createMockQuote('Carrier X', 700, '2026-12-01T13:15:00.000Z');

  const result = AuctionEngine.evaluateExtension(rfq, config, [], quote);
  assert.equal(result.shouldExtend, false);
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
