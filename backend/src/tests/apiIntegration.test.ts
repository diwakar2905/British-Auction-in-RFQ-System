import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

// Prepare isolated temp DB path before starting server
const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'british-auction-test-'));
const testDbPath = path.join(testDir, 'test-auction.db');

import { createApp } from '../app.js';
import { db, initDatabase, reconnectDatabase } from '../db.js';
import { RFQService } from '../services/rfqService.js';

let server: http.Server;
let baseUrl: string;

async function apiRequest(
  endpoint: string,
  method: 'GET' | 'POST' = 'GET',
  body?: unknown
): Promise<{ status: number; json: any }> {
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  return { status: res.status, json };
}

before(async () => {
  reconnectDatabase(testDbPath);
  initDatabase();
  const app = createApp();
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
  if (db.open) {
    db.close();
  }
  fs.rmSync(testDir, { recursive: true, force: true });
});

test('Validation: Forced close earlier than or equal to normal close is rejected', async () => {
  const now = Date.now();
  const res = await apiRequest('/api/rfqs', 'POST', {
    name: 'Invalid Forced Close RFQ',
    pickupServiceDate: new Date(now + 86400000).toISOString(),
    bidStartTime: new Date(now - 60000).toISOString(),
    bidCloseTime: new Date(now + 3600000).toISOString(),
    forcedBidCloseTime: new Date(now + 1800000).toISOString(), // Earlier than close!
    isBritishAuction: true,
    config: {
      triggerWindowMinutes: 10,
      extensionDurationMinutes: 5,
      triggerType: 'BID_RECEIVED',
    },
  });

  assert.equal(res.status, 400);
  assert.equal(res.json.success, false);
  assert.match(res.json.error, /Forced Bid Close/i);
});

test('Validation: Empty RFQ name and invalid trigger configuration are rejected', async () => {
  const now = Date.now();
  const validTimeline = {
    pickupServiceDate: new Date(now + 86400000).toISOString(),
    bidStartTime: new Date(now - 60000).toISOString(),
    bidCloseTime: new Date(now + 3600000).toISOString(),
    forcedBidCloseTime: new Date(now + 7200000).toISOString(),
  };

  // Empty RFQ name
  const emptyNameRes = await apiRequest('/api/rfqs', 'POST', {
    ...validTimeline,
    name: '   ',
    isBritishAuction: true,
    config: { triggerWindowMinutes: 10, extensionDurationMinutes: 5, triggerType: 'BID_RECEIVED' },
  });
  assert.equal(emptyNameRes.status, 400);
  assert.match(emptyNameRes.json.error, /RFQ Name is required/i);

  // Invalid triggerType
  const badTriggerRes = await apiRequest('/api/rfqs', 'POST', {
    ...validTimeline,
    name: 'Valid Name',
    isBritishAuction: true,
    config: { triggerWindowMinutes: 10, extensionDurationMinutes: 5, triggerType: 'UNKNOWN_MODE' },
  });
  assert.equal(badTriggerRes.status, 400);
  assert.match(badTriggerRes.json.error, /Invalid triggerType/i);

  // Non-positive or fractional trigger window
  const badWindowRes = await apiRequest('/api/rfqs', 'POST', {
    ...validTimeline,
    name: 'Valid Name',
    isBritishAuction: true,
    config: { triggerWindowMinutes: 0, extensionDurationMinutes: 5, triggerType: 'BID_RECEIVED' },
  });
  assert.equal(badWindowRes.status, 400);
});

test('Validation: Negative charges, fractional transit days, and invalid validity dates are rejected', async () => {
  const now = Date.now();
  const rfqRes = await apiRequest('/api/rfqs', 'POST', {
    name: 'Validation Target RFQ',
    pickupServiceDate: new Date(now + 86400000).toISOString(),
    bidStartTime: new Date(now - 60000).toISOString(),
    bidCloseTime: new Date(now + 3600000).toISOString(),
    forcedBidCloseTime: new Date(now + 7200000).toISOString(),
    isBritishAuction: true,
    config: { triggerWindowMinutes: 10, extensionDurationMinutes: 5, triggerType: 'BID_RECEIVED' },
  });
  assert.equal(rfqRes.status, 201);
  const rfqId = rfqRes.json.data.id;

  // Negative freight charge
  const negFreight = await apiRequest(`/api/rfqs/${rfqId}/quotes`, 'POST', {
    carrierName: 'Carrier A',
    freightCharges: -100,
    originCharges: 200,
    destinationCharges: 200,
    transitTimeDays: 5,
    validityOfQuote: '2026-12-31',
  });
  assert.equal(negFreight.status, 400);
  assert.match(negFreight.json.error, /cannot be negative/i);

  // Fractional transit days
  const fracTransit = await apiRequest(`/api/rfqs/${rfqId}/quotes`, 'POST', {
    carrierName: 'Carrier A',
    freightCharges: 1000,
    originCharges: 100,
    destinationCharges: 100,
    transitTimeDays: 5.5,
    validityOfQuote: '2026-12-31',
  });
  assert.equal(fracTransit.status, 400);
  assert.match(fracTransit.json.error, /whole number/i);

  // Invalid quote validity date (Feb 30 doesn't exist)
  const badDate = await apiRequest(`/api/rfqs/${rfqId}/quotes`, 'POST', {
    carrierName: 'Carrier A',
    freightCharges: 1000,
    originCharges: 100,
    destinationCharges: 100,
    transitTimeDays: 5,
    validityOfQuote: '2026-02-30',
  });
  assert.equal(badDate.status, 400);
  assert.match(badDate.json.error, /Invalid quote validity date/i);
});

test('Timing Rules: Bid before auction starts, after auction closes, and at forced close time are rejected', async () => {
  const now = Date.now();

  // 1. Upcoming RFQ (starts in 1 hour)
  const upcomingRes = await apiRequest('/api/rfqs', 'POST', {
    name: 'Upcoming RFQ',
    pickupServiceDate: new Date(now + 7 * 86400000).toISOString(),
    bidStartTime: new Date(now + 3600000).toISOString(),
    bidCloseTime: new Date(now + 7200000).toISOString(),
    forcedBidCloseTime: new Date(now + 10800000).toISOString(),
    isBritishAuction: true,
    config: { triggerWindowMinutes: 10, extensionDurationMinutes: 5, triggerType: 'BID_RECEIVED' },
  });
  assert.equal(upcomingRes.status, 201);
  const upcomingId = upcomingRes.json.data.id;

  const earlyBid = await apiRequest(`/api/rfqs/${upcomingId}/quotes`, 'POST', {
    carrierName: 'Early Carrier',
    freightCharges: 1000,
    originCharges: 100,
    destinationCharges: 100,
    transitTimeDays: 10,
    validityOfQuote: '2026-12-31',
  });
  assert.equal(earlyBid.status, 400);
  assert.match(earlyBid.json.error, /not yet opened/i);

  // 2. Service-level check for bid after close & bid at exact forced close time
  const activeRfq = RFQService.createRFQ({
    name: 'Closed Timing Check RFQ',
    pickupServiceDate: new Date(now + 7 * 86400000).toISOString(),
    bidStartTime: new Date(now - 3600000).toISOString(),
    bidCloseTime: new Date(now + 600000).toISOString(),
    forcedBidCloseTime: new Date(now + 1200000).toISOString(),
    isBritishAuction: true,
    config: { triggerWindowMinutes: 10, extensionDurationMinutes: 5, triggerType: 'BID_RECEIVED' },
  });

  const exactForcedClose = new Date(activeRfq.forcedBidCloseTime);
  assert.throws(
    () =>
      RFQService.submitQuote(
        activeRfq.id,
        {
          carrierName: 'Late Carrier',
          freightCharges: 900,
          originCharges: 50,
          destinationCharges: 50,
          transitTimeDays: 5,
          validityOfQuote: '2026-12-31',
        },
        exactForcedClose
      ),
    /Forced Bid Close Time/i
  );

  const afterClose = new Date(new Date(activeRfq.currentBidCloseTime).getTime() + 1000);
  assert.throws(
    () =>
      RFQService.submitQuote(
        activeRfq.id,
        {
          carrierName: 'After Close Carrier',
          freightCharges: 900,
          originCharges: 50,
          destinationCharges: 50,
          transitTimeDays: 5,
          validityOfQuote: '2026-12-31',
        },
        afterClose
      ),
    /already closed/i
  );
});

test('End-to-End L1 Extension, Supplier-Level Leaderboard, and Bid History separation', async () => {
  const now = Date.now();
  // Close in 5 minutes, trigger window 10 minutes (already inside window!), forced close in 20 mins
  const createRes = await apiRequest('/api/rfqs', 'POST', {
    name: 'Mode C L1 Integration RFQ',
    pickupServiceDate: new Date(now + 7 * 86400000).toISOString(),
    bidStartTime: new Date(now - 600000).toISOString(),
    bidCloseTime: new Date(now + 5 * 60000).toISOString(),
    forcedBidCloseTime: new Date(now + 20 * 60000).toISOString(),
    isBritishAuction: true,
    config: {
      triggerWindowMinutes: 10,
      extensionDurationMinutes: 5,
      triggerType: 'L1_RANK_CHANGE',
    },
  });
  assert.equal(createRes.status, 201);
  const rfqId = createRes.json.data.id;
  const initialCloseMs = new Date(createRes.json.data.currentBidCloseTime).getTime();

  // 1. Supplier A places first bid ($1000) -> establishes initial L1 -> extends +5m
  const bid1 = await apiRequest(`/api/rfqs/${rfqId}/quotes`, 'POST', {
    carrierName: 'Supplier A',
    freightCharges: 800,
    originCharges: 100,
    destinationCharges: 100,
    transitTimeDays: 10,
    validityOfQuote: '2026-12-31',
  });
  assert.equal(bid1.status, 201);
  assert.equal(bid1.json.data.extensionResult.shouldExtend, true);
  const closeAfterBid1Ms = new Date(bid1.json.data.rfq.currentBidCloseTime).getTime();
  assert.equal(closeAfterBid1Ms, initialCloseMs + 5 * 60000);

  // 2. Supplier B places bid ($1100) -> L2 -> no extension
  const bid2 = await apiRequest(`/api/rfqs/${rfqId}/quotes`, 'POST', {
    carrierName: 'Supplier B',
    freightCharges: 900,
    originCharges: 100,
    destinationCharges: 100,
    transitTimeDays: 12,
    validityOfQuote: '2026-12-31',
  });
  assert.equal(bid2.status, 201);
  assert.equal(bid2.json.data.extensionResult.shouldExtend, false);

  // 3. Supplier A (existing L1!) reduces price to $900 -> L1 supplier identity unchanged -> NO extension!
  const bid3 = await apiRequest(`/api/rfqs/${rfqId}/quotes`, 'POST', {
    carrierName: 'Supplier A',
    freightCharges: 700,
    originCharges: 100,
    destinationCharges: 100,
    transitTimeDays: 10,
    validityOfQuote: '2026-12-31',
  });
  assert.equal(bid3.status, 201);
  assert.equal(bid3.json.data.extensionResult.shouldExtend, false);
  assert.equal(new Date(bid3.json.data.rfq.currentBidCloseTime).getTime(), closeAfterBid1Ms);

  // 4. Supplier B bids $850 -> beats Supplier A -> L1 supplier changes! -> extends +5m!
  const bid4 = await apiRequest(`/api/rfqs/${rfqId}/quotes`, 'POST', {
    carrierName: 'Supplier B',
    freightCharges: 650,
    originCharges: 100,
    destinationCharges: 100,
    transitTimeDays: 11,
    validityOfQuote: '2026-12-31',
  });
  assert.equal(bid4.status, 201);
  assert.equal(bid4.json.data.extensionResult.shouldExtend, true);
  assert.equal(new Date(bid4.json.data.rfq.currentBidCloseTime).getTime(), closeAfterBid1Ms + 5 * 60000);

  // 5. Verify GET /api/rfqs/:id returns 2 unique suppliers in leaderboard AND 4 historical quotes
  const detailsRes = await apiRequest(`/api/rfqs/${rfqId}`);
  assert.equal(detailsRes.status, 200);
  const { leaderboard, quotes, logs } = detailsRes.json.data;

  assert.equal(leaderboard.length, 2);
  assert.equal(leaderboard[0].carrierName, 'Supplier B');
  assert.equal(leaderboard[0].rank, 'L1');
  assert.equal(leaderboard[0].lowestQuote.totalAmount, 850);
  assert.equal(leaderboard[0].totalBidsBySupplier, 2);

  assert.equal(leaderboard[1].carrierName, 'Supplier A');
  assert.equal(leaderboard[1].rank, 'L2');
  assert.equal(leaderboard[1].lowestQuote.totalAmount, 900);
  assert.equal(leaderboard[1].totalBidsBySupplier, 2);

  assert.equal(quotes.length, 4);
  assert.ok(logs.some((l: any) => l.eventType === 'TIME_EXTENSION'));
});

test('Simulate-Timer Endpoint: Caps at Forced Close, rejects invalid inputs and closed auctions', async () => {
  const now = Date.now();
  const createRes = await apiRequest('/api/rfqs', 'POST', {
    name: 'Timer Guard RFQ',
    pickupServiceDate: new Date(now + 86400000).toISOString(),
    bidStartTime: new Date(now - 60000).toISOString(),
    bidCloseTime: new Date(now + 5 * 60000).toISOString(),
    forcedBidCloseTime: new Date(now + 10 * 60000).toISOString(), // Forced close in 10 mins
    isBritishAuction: true,
    config: { triggerWindowMinutes: 5, extensionDurationMinutes: 3, triggerType: 'BID_RECEIVED' },
  });
  const rfqId = createRes.json.data.id;
  const forcedCloseMs = new Date(createRes.json.data.forcedBidCloseTime).getTime();

  // Attempt to push close time to 30 mins from now (> 10 min forced close) -> MUST clamp to forcedCloseMs!
  const capRes = await apiRequest(`/api/rfqs/${rfqId}/simulate-timer`, 'POST', { minutesFromNow: 30 });
  assert.equal(capRes.status, 200);
  assert.equal(new Date(capRes.json.data.currentBidCloseTime).getTime(), forcedCloseMs);

  // Invalid negative minutesFromNow -> 400
  const invalidRes = await apiRequest(`/api/rfqs/${rfqId}/simulate-timer`, 'POST', { minutesFromNow: -5 });
  assert.equal(invalidRes.status, 400);

  // Mark RFQ CLOSED in DB and verify simulate-timer rejects modification
  db.prepare(`UPDATE rfqs SET status = 'CLOSED' WHERE id = ?`).run(rfqId);
  const closedRes = await apiRequest(`/api/rfqs/${rfqId}/simulate-timer`, 'POST', { minutesFromNow: 2 });
  assert.equal(closedRes.status, 400);
  assert.match(closedRes.json.error, /already CLOSED/i);
});

test('Security: SQL Injection payload on getRFQById is safely parameterized', async () => {
  const maliciousId = encodeURIComponent(`' OR '1'='1`);
  const res = await apiRequest(`/api/rfqs/${maliciousId}`);
  assert.equal(res.status, 404);
  assert.equal(res.json.success, false);
});

test('Idempotency: POST /api/seed can be called repeatedly without unique constraint failure', async () => {
  const seed1 = await apiRequest('/api/seed', 'POST');
  assert.equal(seed1.status, 200);
  assert.equal(seed1.json.success, true);

  const seed2 = await apiRequest('/api/seed', 'POST');
  assert.equal(seed2.status, 200);
  assert.equal(seed2.json.success, true);
});

test('Concurrency: Simultaneous supplier bids maintain consistent ranking and timing', async () => {
  const now = Date.now();
  const createRes = await apiRequest('/api/rfqs', 'POST', {
    name: 'Concurrent Bids RFQ',
    pickupServiceDate: new Date(now + 86400000).toISOString(),
    bidStartTime: new Date(now - 60000).toISOString(),
    bidCloseTime: new Date(now + 4 * 60000).toISOString(),
    forcedBidCloseTime: new Date(now + 10 * 60000).toISOString(),
    isBritishAuction: true,
    config: { triggerWindowMinutes: 10, extensionDurationMinutes: 5, triggerType: 'BID_RECEIVED' },
  });
  const rfqId = createRes.json.data.id;
  const forcedCloseMs = new Date(createRes.json.data.forcedBidCloseTime).getTime();

  // Fire 4 simultaneous bids from 4 suppliers
  const responses = await Promise.all([
    apiRequest(`/api/rfqs/${rfqId}/quotes`, 'POST', {
      carrierName: 'Carrier 1',
      freightCharges: 1400,
      originCharges: 100,
      destinationCharges: 100,
      transitTimeDays: 10,
      validityOfQuote: '2026-12-31',
    }),
    apiRequest(`/api/rfqs/${rfqId}/quotes`, 'POST', {
      carrierName: 'Carrier 2',
      freightCharges: 1100,
      originCharges: 100,
      destinationCharges: 100,
      transitTimeDays: 10,
      validityOfQuote: '2026-12-31',
    }),
    apiRequest(`/api/rfqs/${rfqId}/quotes`, 'POST', {
      carrierName: 'Carrier 3',
      freightCharges: 1200,
      originCharges: 100,
      destinationCharges: 100,
      transitTimeDays: 10,
      validityOfQuote: '2026-12-31',
    }),
    apiRequest(`/api/rfqs/${rfqId}/quotes`, 'POST', {
      carrierName: 'Carrier 4',
      freightCharges: 900,
      originCharges: 100,
      destinationCharges: 100,
      transitTimeDays: 10,
      validityOfQuote: '2026-12-31',
    }),
  ]);

  for (const r of responses) {
    assert.equal(r.status, 201);
  }

  const details = await apiRequest(`/api/rfqs/${rfqId}`);
  const { rfq, leaderboard, quotes } = details.json.data;

  assert.equal(quotes.length, 4);
  assert.equal(leaderboard.length, 4);
  assert.equal(leaderboard[0].carrierName, 'Carrier 4');
  assert.equal(leaderboard[0].lowestQuote.totalAmount, 1100);
  assert.equal(leaderboard[1].carrierName, 'Carrier 2');
  assert.equal(leaderboard[2].carrierName, 'Carrier 3');
  assert.equal(leaderboard[3].carrierName, 'Carrier 1');

  // Even with multiple rapid extensions, currentBidCloseTime must NEVER exceed forcedBidCloseTime
  assert.ok(new Date(rfq.currentBidCloseTime).getTime() <= forcedCloseMs);
});

test('Persistence: Auction data and quotes are retained across database/server restart', async () => {
  const now = Date.now();
  const created = RFQService.createRFQ({
    name: 'Restart Persistence RFQ',
    pickupServiceDate: new Date(now + 86400000).toISOString(),
    bidStartTime: new Date(now - 60000).toISOString(),
    bidCloseTime: new Date(now + 3600000).toISOString(),
    forcedBidCloseTime: new Date(now + 7200000).toISOString(),
    isBritishAuction: true,
    config: { triggerWindowMinutes: 10, extensionDurationMinutes: 5, triggerType: 'L1_RANK_CHANGE' },
  });

  RFQService.submitQuote(created.id, {
    carrierName: 'Persistent Carrier',
    freightCharges: 1500,
    originCharges: 200,
    destinationCharges: 200,
    transitTimeDays: 14,
    validityOfQuote: '2026-12-31',
  });

  // Simulate server restart by closing and reopening DB connection
  reconnectDatabase(testDbPath);
  initDatabase();

  const reloaded = RFQService.getRFQById(created.id);
  assert.equal(reloaded.rfq.name, 'Restart Persistence RFQ');
  assert.equal(reloaded.leaderboard.length, 1);
  assert.equal(reloaded.leaderboard[0].carrierName, 'Persistent Carrier');
  assert.equal(reloaded.leaderboard[0].lowestQuote.totalAmount, 1900);
  assert.ok(reloaded.logs.length >= 2);
});
