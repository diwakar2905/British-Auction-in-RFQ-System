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

      // Fetch full fresh details to broadcast to live viewers
      const fullDetails = RFQService.getRFQById(id);

      broadcastRFQEvent(id, 'bid_submitted', {
        quote: result.quote,
        extensionResult: result.extensionResult,
        rfq: result.rfq,
        quotes: fullDetails.quotes,
        logs: fullDetails.logs,
      });

      res.status(201).json({
        success: true,
        data: {
          quote: result.quote,
          extensionResult: result.extensionResult,
          rfq: result.rfq,
        },
      });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  public static async setCloseTime(req: Request, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const { minutesFromNow } = req.body;
      const updated = RFQService.setAuctionCloseTimeToMinutesFromNow(id, Number(minutesFromNow) || 2);
      const fullDetails = RFQService.getRFQById(id);

      broadcastRFQEvent(id, 'timer_adjusted', {
        rfq: updated,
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
      const now = Date.now();

      // Sample RFQ 1: Active auction inside trigger window for quick testing!
      // Close in 8 minutes, Trigger window: 10 minutes, Extension: 5 mins, Mode: L1_RANK_CHANGE
      const rfq1 = RFQService.createRFQ({
        referenceId: 'RFQ-ROTTERDAM-2026',
        name: 'Ocean Freight: JNPT Mumbai to Port of Rotterdam (40ft FCL)',
        pickupServiceDate: new Date(now + 7 * 86400000).toISOString(),
        bidStartTime: new Date(now - 30 * 60000).toISOString(),
        bidCloseTime: new Date(now + 8 * 60000).toISOString(), // 8 mins left (Inside 10m window!)
        forcedBidCloseTime: new Date(now + 25 * 60000).toISOString(), // Forced close in 25 mins
        isBritishAuction: true,
        config: {
          triggerWindowMinutes: 10,
          extensionDurationMinutes: 5,
          triggerType: 'L1_RANK_CHANGE',
        },
      });

      // Seed initial bids for RFQ 1
      RFQService.submitQuote(rfq1.id, {
        carrierName: 'Maersk Logistics',
        freightCharges: 1400,
        originCharges: 250,
        destinationCharges: 200,
        transitTimeDays: 22,
        validityOfQuote: '2026-12-31',
      });

      RFQService.submitQuote(rfq1.id, {
        carrierName: 'Hapag-Lloyd Ocean',
        freightCharges: 1300,
        originCharges: 250,
        destinationCharges: 180,
        transitTimeDays: 24,
        validityOfQuote: '2026-12-31',
      });

      // Sample RFQ 2: Any Rank Change mode
      const rfq2 = RFQService.createRFQ({
        referenceId: 'RFQ-SINGAPORE-2026',
        name: 'Air Cargo Express: Frankfurt (FRA) to Singapore (SIN) - 500kg Pharma',
        pickupServiceDate: new Date(now + 3 * 86400000).toISOString(),
        bidStartTime: new Date(now - 15 * 60000).toISOString(),
        bidCloseTime: new Date(now + 15 * 60000).toISOString(),
        forcedBidCloseTime: new Date(now + 45 * 60000).toISOString(),
        isBritishAuction: true,
        config: {
          triggerWindowMinutes: 10,
          extensionDurationMinutes: 5,
          triggerType: 'ANY_RANK_CHANGE',
        },
      });

      RFQService.submitQuote(rfq2.id, {
        carrierName: 'Lufthansa Cargo',
        freightCharges: 2800,
        originCharges: 350,
        destinationCharges: 300,
        transitTimeDays: 3,
        validityOfQuote: '2026-12-25',
      });

      // Sample RFQ 3: Bid Received mode (short timer for instant live demo)
      const rfq3 = RFQService.createRFQ({
        referenceId: 'RFQ-CHICAGO-2026',
        name: 'Domestic FTL Truckload: Los Angeles, CA to Chicago, IL (Dry Van)',
        pickupServiceDate: new Date(now + 2 * 86400000).toISOString(),
        bidStartTime: new Date(now - 10 * 60000).toISOString(),
        bidCloseTime: new Date(now + 4 * 60000).toISOString(), // 4 mins left
        forcedBidCloseTime: new Date(now + 12 * 60000).toISOString(),
        isBritishAuction: true,
        config: {
          triggerWindowMinutes: 5,
          extensionDurationMinutes: 3,
          triggerType: 'BID_RECEIVED',
        },
      });

      RFQService.submitQuote(rfq3.id, {
        carrierName: 'Knight-Swift Transport',
        freightCharges: 3100,
        originCharges: 150,
        destinationCharges: 150,
        transitTimeDays: 4,
        validityOfQuote: '2026-12-20',
      });

      res.json({ success: true, message: 'Demo RFQs with quotes and British Auction rules created successfully!' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  }
}
