import http from 'http';
import { createApp } from './app.js';
import { initSocket } from './socket.js';
import { RFQService } from './services/rfqService.js';

const PORT = process.env.PORT || 4000;
const app = createApp();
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
    RFQService.seedDemoData();
    console.log('Seeded demo RFQs successfully.');
  }
} catch (err) {
  console.error('Error in initial auto-seed:', err);
}

server.listen(PORT, () => {
  console.log(`[British Auction RFQ Engine] running on http://localhost:${PORT}`);
});
