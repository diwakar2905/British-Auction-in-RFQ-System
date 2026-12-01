import express, { Express } from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { initDatabase } from './db.js';
import { rfqRouter } from './routes/rfqRoutes.js';

export function createApp(): Express {
  const app = express();

  app.use(cors());
  app.use(express.json());

  // Initialize Database & Tables
  initDatabase();

  // Mount API Routes
  app.use('/api', rfqRouter);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', serverTime: new Date().toISOString() });
  });

  // Serve frontend static build if available
  const frontendDist = path.resolve(process.cwd(), 'frontend/dist');
  const altFrontendDist = path.resolve(process.cwd(), '../frontend/dist');
  const finalDist = fs.existsSync(frontendDist)
    ? frontendDist
    : fs.existsSync(altFrontendDist)
    ? altFrontendDist
    : null;

  if (finalDist) {
    app.use(express.static(finalDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
        return next();
      }
      res.sendFile(path.join(finalDist, 'index.html'));
    });
  }

  return app;
}
