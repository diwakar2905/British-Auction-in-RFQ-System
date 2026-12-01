import express from 'express';
import http from 'http';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { initDatabase } from './db.js';
import { initSocket, getIO } from './socket.js';
import { rfqRouter } from './routes/rfqRoutes.js';
import { RFQService } from './services/rfqService.js';

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

// Initialize Database & Tables
initDatabase();

// Mount API Routes
app.use('/api', rfqRouter);

app.get('/health', (req, res) => {
  res.json({ status: 'ok', serverTime: new Date().toISOString() });
});

// Serve frontend static build if available
const frontendDist = path.resolve(process.cwd(), 'frontend/dist');
const altFrontendDist = path.resolve(process.cwd(), '../frontend/dist');
const finalDist = fs.existsSync(frontendDist) ? frontendDist : (fs.existsSync(altFrontendDist) ? altFrontendDist : null);

if (finalDist) {
  app.use(express.static(finalDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
      return next();
    }
    res.sendFile(path.join(finalDist, 'index.html'));
  });
}

const server = http.createServer(app);

// Initialize Socket.io
initSocket(server);

// Periodic check (every 2 seconds) to transition auctions past close time to CLOSED or FORCE_CLOSED
setInterval(() => {
  try {
    RFQService.checkAndExpireAuctions();
  } catch (err) {
    console.error('Error during auction expiration check:', err);
  }
}, 2000);

// Auto-seed if database has 0 RFQs
try {
  const existing = RFQService.listRFQs();
  if (existing.length === 0) {
    console.log('Database empty. Seeding realistic British Auction RFQ demo data...');
    const now = Date.now();
    const rfq = RFQService.createRFQ({
      referenceId: 'RFQ-ROTTERDAM-2026',
      name: 'Ocean Freight: JNPT Mumbai to Port of Rotterdam (40ft FCL)',
      pickupServiceDate: new Date(now + 7 * 86400000).toISOString(),
      bidStartTime: new Date(now - 30 * 60000).toISOString(),
      bidCloseTime: new Date(now + 10 * 60000).toISOString(), // 10 mins from now (inside trigger window!)
      forcedBidCloseTime: new Date(now + 25 * 60000).toISOString(),
      isBritishAuction: true,
      config: {
        triggerWindowMinutes: 10,
        extensionDurationMinutes: 5,
        triggerType: 'L1_RANK_CHANGE',
      },
    });

    RFQService.submitQuote(rfq.id, {
      carrierName: 'Maersk Line',
      freightCharges: 1400,
      originCharges: 250,
      destinationCharges: 200,
      transitTimeDays: 22,
      validityOfQuote: '2026-12-31',
    });

    RFQService.submitQuote(rfq.id, {
      carrierName: 'Hapag-Lloyd',
      freightCharges: 1300,
      originCharges: 250,
      destinationCharges: 180,
      transitTimeDays: 24,
      validityOfQuote: '2026-12-31',
    });
    console.log('Seeded demo RFQ successfully.');
  }
} catch (err) {
  console.error('Error in initial auto-seed:', err);
}

server.listen(PORT, () => {
  console.log(`[British Auction RFQ Engine] running on http://localhost:${PORT}`);
});
