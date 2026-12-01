import { Request, Response } from 'express';
import { RFQService } from '../services/rfqService.js';
import { broadcastRFQEvent } from '../socket.js';

export class RFQController {
  public static async create(req: Request, res: Response): Promise<void> {
    try {
      const rfq = RFQService.createRFQ(req.body);
      broadcastRFQEvent(rfq.id, 'rfq_created', rfq);
      res.status(201).json({ success: true, data: rfq });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  public static async list(req: Request, res: Response): Promise<void> {
    try {
      const rfqs = RFQService.listRFQs();
      res.json({ success: true, data: rfqs });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  public static async getById(req: Request, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const data = RFQService.getRFQById(id);
      res.json({ success: true, data });
    } catch (err: any) {
      res.status(404).json({ success: false, error: err.message });
    }
  }

  public static async submitQuote(req: Request, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const result = RFQService.submitQuote(id, req.body);

      const fullDetails = RFQService.getRFQById(id);

      broadcastRFQEvent(id, 'bid_submitted', {
        quote: result.quote,
        extensionResult: result.extensionResult,
        rfq: result.rfq,
        leaderboard: fullDetails.leaderboard,
        quotes: fullDetails.quotes,
        logs: fullDetails.logs,
      });

      res.status(201).json({
        success: true,
        data: {
          quote: result.quote,
          extensionResult: result.extensionResult,
          rfq: result.rfq,
          leaderboard: fullDetails.leaderboard,
        },
      });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  public static async setCloseTime(req: Request, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const minutesFromNow = req.body?.minutesFromNow;
      const updated = RFQService.setAuctionCloseTimeToMinutesFromNow(id, minutesFromNow);
      const fullDetails = RFQService.getRFQById(id);

      broadcastRFQEvent(id, 'timer_adjusted', {
        rfq: updated,
        leaderboard: fullDetails.leaderboard,
        quotes: fullDetails.quotes,
        logs: fullDetails.logs,
      });

      res.json({ success: true, data: updated });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  public static async seedDemo(req: Request, res: Response): Promise<void> {
    try {
      const created = RFQService.seedDemoData();
      res.json({
        success: true,
        message: 'Demo RFQs with quotes and British Auction rules created successfully!',
        data: created,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  }
}
