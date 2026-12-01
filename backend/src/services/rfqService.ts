import { v4 as uuidv4 } from 'uuid';
import { db } from '../db.js';
import {
  ActivityLog,
  CreateRFQInput,
  ExtensionEvaluationResult,
  Quote,
  RankedQuote,
  RFQ,
  SubmitQuoteInput,
} from '../types.js';
import { AuctionEngine } from './auctionEngine.js';

export class RFQService {
  /**
   * Create an RFQ with British Auction configuration.
   */
  public static createRFQ(input: CreateRFQInput): RFQ {
    const id = uuidv4();
    const referenceId = input.referenceId || `RFQ-${Date.now().toString(36).toUpperCase()}`;
    const now = new Date().toISOString();

    const startTime = new Date(input.bidStartTime);
    const closeTime = new Date(input.bidCloseTime);
    const forcedCloseTime = new Date(input.forcedBidCloseTime);

    // Validation Rules
    if (isNaN(startTime.getTime()) || isNaN(closeTime.getTime()) || isNaN(forcedCloseTime.getTime())) {
      throw new Error('Invalid date/time provided for RFQ timeline');
    }

    if (closeTime.getTime() <= startTime.getTime()) {
      throw new Error('Bid Close Date & Time must be strictly later than Bid Start Date & Time');
    }

    if (forcedCloseTime.getTime() <= closeTime.getTime()) {
      throw new Error('Forced Bid Close Date & Time must always be strictly greater than Bid Close Time');
    }

    const isBritishAuction = input.isBritishAuction !== false;

    let triggerWindow = 10;
    let extensionDuration = 5;
    let triggerType = 'BID_RECEIVED';

    if (isBritishAuction && input.config) {
      if (input.config.triggerWindowMinutes <= 0) {
        throw new Error('Trigger Window (X) must be greater than 0 minutes');
      }
      if (input.config.extensionDurationMinutes <= 0) {
        throw new Error('Extension Duration (Y) must be greater than 0 minutes');
      }
      triggerWindow = input.config.triggerWindowMinutes;
      extensionDuration = input.config.extensionDurationMinutes;
      triggerType = input.config.triggerType || 'BID_RECEIVED';
    }

    const initialStatus = startTime.getTime() > Date.now() ? 'UPCOMING' : 'ACTIVE';

    const insertRFQ = db.transaction(() => {
      db.prepare(`
        INSERT INTO rfqs (
          id, reference_id, name, pickup_service_date,
          bid_start_time, initial_bid_close_time, current_bid_close_time, forced_bid_close_time,
          is_british_auction, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        referenceId,
        input.name,
        new Date(input.pickupServiceDate).toISOString(),
        startTime.toISOString(),
        closeTime.toISOString(),
        closeTime.toISOString(),
        forcedCloseTime.toISOString(),
        isBritishAuction ? 1 : 0,
        initialStatus,
        now,
        now
      );

      if (isBritishAuction) {
        const configId = uuidv4();
        db.prepare(`
          INSERT INTO british_auction_configs (
            id, rfq_id, trigger_window_minutes, extension_duration_minutes, trigger_type, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(configId, id, triggerWindow, extensionDuration, triggerType, now, now);
      }

      // Log RFQ creation in activity logs
      const logId = uuidv4();
      db.prepare(`
        INSERT INTO activity_logs (
          id, rfq_id, event_type, reason, created_at
        ) VALUES (?, ?, 'RFQ_CREATED', ?, ?)
      `).run(
        logId,
        id,
        `RFQ '${input.name}' created with ${isBritishAuction ? `British Auction enabled (Window: ${triggerWindow}m, Ext: +${extensionDuration}m, Mode: ${triggerType})` : 'standard bidding'}`,
        now
      );
    });

    insertRFQ();
    return this.getRFQById(id).rfq;
  }

  /**
   * List all British Auctions / RFQs with lowest bid and current status.
   */
  public static listRFQs(): RFQ[] {
    this.checkAndExpireAuctions();

    const rows = db.prepare(`
      SELECT 
        r.*,
        c.id as config_id,
        c.trigger_window_minutes,
        c.extension_duration_minutes,
        c.trigger_type,
        (SELECT MIN(total_amount) FROM quotes WHERE rfq_id = r.id) as lowest_bid,
        (SELECT carrier_name FROM quotes WHERE rfq_id = r.id ORDER BY total_amount ASC, submitted_at ASC LIMIT 1) as lowest_bidder,
        (SELECT COUNT(*) FROM quotes WHERE rfq_id = r.id) as total_bids_count
      FROM rfqs r
      LEFT JOIN british_auction_configs c ON c.rfq_id = r.id
      ORDER BY r.created_at DESC
    `).all() as any[];

    return rows.map(this.mapRowToRFQ);
  }

  /**
   * Get an RFQ by ID along with its ranked quotes, config, and activity log.
   */
  public static getRFQById(id: string): { rfq: RFQ; quotes: RankedQuote[]; logs: ActivityLog[] } {
    this.checkAndExpireAuctions(id);

    const rfqRow = db.prepare(`
      SELECT 
        r.*,
        c.id as config_id,
        c.trigger_window_minutes,
        c.extension_duration_minutes,
        c.trigger_type,
        (SELECT MIN(total_amount) FROM quotes WHERE rfq_id = r.id) as lowest_bid,
        (SELECT carrier_name FROM quotes WHERE rfq_id = r.id ORDER BY total_amount ASC, submitted_at ASC LIMIT 1) as lowest_bidder,
        (SELECT COUNT(*) FROM quotes WHERE rfq_id = r.id) as total_bids_count
      FROM rfqs r
      LEFT JOIN british_auction_configs c ON c.rfq_id = r.id
      WHERE r.id = ?
    `).get(id) as any;

    if (!rfqRow) {
      throw new Error(`RFQ not found with ID ${id}`);
    }

    const rfq = this.mapRowToRFQ(rfqRow);

    const quoteRows = db.prepare(`
      SELECT * FROM quotes WHERE rfq_id = ? ORDER BY total_amount ASC, submitted_at ASC
    `).all(id) as any[];

    const quotes: Quote[] = quoteRows.map((q) => ({
      id: q.id,
      rfqId: q.rfq_id,
      carrierName: q.carrier_name,
      freightCharges: q.freight_charges,
      originCharges: q.origin_charges,
      destinationCharges: q.destination_charges,
      totalAmount: q.total_amount,
      transitTimeDays: q.transit_time_days,
      validityOfQuote: q.validity_of_quote,
      rankAtSubmission: q.rank_at_submission,
      submittedAt: q.submitted_at,
    }));

    const rankedQuotes = AuctionEngine.rankQuotes(quotes);

    const logRows = db.prepare(`
      SELECT * FROM activity_logs WHERE rfq_id = ? ORDER BY created_at DESC
    `).all(id) as any[];

    const logs: ActivityLog[] = logRows.map((l) => ({
      id: l.id,
      rfqId: l.rfq_id,
      quoteId: l.quote_id,
      eventType: l.event_type,
      oldCloseTime: l.old_close_time,
      newCloseTime: l.new_close_time,
      reason: l.reason,
      metadata: l.metadata,
      createdAt: l.created_at,
    }));

    return { rfq, quotes: rankedQuotes, logs };
  }

  /**
   * Submit a quote and evaluate British Auction extensions atomically.
   */
  public static submitQuote(
    rfqId: string,
    input: SubmitQuoteInput
  ): { quote: RankedQuote; extensionResult: ExtensionEvaluationResult; rfq: RFQ } {
    const totalAmount = Number((input.freightCharges + input.originCharges + input.destinationCharges).toFixed(2));
    if (totalAmount <= 0) {
      throw new Error('Total quote amount must be greater than zero');
    }
    if (!input.carrierName || input.carrierName.trim().length === 0) {
      throw new Error('Carrier Name is required');
    }
    if (input.transitTimeDays <= 0) {
      throw new Error('Transit time must be at least 1 day');
    }

    const now = new Date();
    const submissionTimestamp = now.toISOString();

    let resultQuote: RankedQuote;
    let extensionResult: ExtensionEvaluationResult;
    let updatedRFQ: RFQ;

    const executeQuoteTx = db.transaction(() => {
      const details = this.getRFQById(rfqId);
      const rfq = details.rfq;

      // Status check
      if (rfq.status === 'CLOSED' || rfq.status === 'FORCE_CLOSED') {
        throw new Error(`Cannot submit bid: RFQ is ${rfq.status}`);
      }

      const submissionMs = now.getTime();
      const startMs = new Date(rfq.bidStartTime).getTime();
      const closeMs = new Date(rfq.currentBidCloseTime).getTime();

      if (submissionMs < startMs) {
        throw new Error('Bidding has not yet opened for this RFQ');
      }
      if (submissionMs > closeMs) {
        throw new Error('Auction bidding time has already closed');
      }

      const quoteId = uuidv4();
      const existingQuotes = details.quotes;

      const newQuote: Quote = {
        id: quoteId,
        rfqId,
        carrierName: input.carrierName.trim(),
        freightCharges: input.freightCharges,
        originCharges: input.originCharges,
        destinationCharges: input.destinationCharges,
        totalAmount,
        transitTimeDays: input.transitTimeDays,
        validityOfQuote: input.validityOfQuote,
        rankAtSubmission: 'L1', // placeholder, computed below
        submittedAt: submissionTimestamp,
      };

      // Determine rank at submission
      const allQuotesWithNew = [...existingQuotes, newQuote];
      const rankedAll = AuctionEngine.rankQuotes(allQuotesWithNew);
      const assignedRank = rankedAll.find((q) => q.id === quoteId)?.currentRank || 'L1';
      newQuote.rankAtSubmission = assignedRank;

      // Evaluate British Auction extension
      if (rfq.isBritishAuction && rfq.config) {
        extensionResult = AuctionEngine.evaluateExtension(
          rfq,
          rfq.config,
          existingQuotes,
          newQuote,
          now
        );
      } else {
        extensionResult = {
          shouldExtend: false,
          reason: 'Standard RFQ (British Auction not enabled)',
          oldCloseTime: rfq.currentBidCloseTime,
          newCloseTime: rfq.currentBidCloseTime,
          isClampedToForcedClose: false,
          extensionDurationMsAdded: 0,
        };
      }

      // If auction extended, update current_bid_close_time in DB
      if (extensionResult.shouldExtend) {
        db.prepare(`
          UPDATE rfqs 
          SET current_bid_close_time = ?, updated_at = ?
          WHERE id = ?
        `).run(extensionResult.newCloseTime, submissionTimestamp, rfqId);
      }

      // Insert Quote
      db.prepare(`
        INSERT INTO quotes (
          id, rfq_id, carrier_name, freight_charges, origin_charges, destination_charges,
          total_amount, transit_time_days, validity_of_quote, rank_at_submission, submitted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        quoteId,
        rfqId,
        newQuote.carrierName,
        newQuote.freightCharges,
        newQuote.originCharges,
        newQuote.destinationCharges,
        newQuote.totalAmount,
        newQuote.transitTimeDays,
        newQuote.validityOfQuote,
        newQuote.rankAtSubmission,
        submissionTimestamp
      );

      // Log Quote Submission
      const bidLogId = uuidv4();
      db.prepare(`
        INSERT INTO activity_logs (
          id, rfq_id, quote_id, event_type, reason, metadata, created_at
        ) VALUES (?, ?, ?, 'BID_SUBMISSION', ?, ?, ?)
      `).run(
        bidLogId,
        rfqId,
        quoteId,
        `Bid of $${totalAmount.toLocaleString()} submitted by '${newQuote.carrierName}' (${assignedRank})`,
        JSON.stringify({
          carrierName: newQuote.carrierName,
          totalAmount,
          freight: input.freightCharges,
          origin: input.originCharges,
          destination: input.destinationCharges,
          rank: assignedRank,
        }),
        submissionTimestamp
      );

      // If extended, log TIME_EXTENSION event
      if (extensionResult.shouldExtend) {
        const extLogId = uuidv4();
        db.prepare(`
          INSERT INTO activity_logs (
            id, rfq_id, quote_id, event_type, old_close_time, new_close_time, reason, metadata, created_at
          ) VALUES (?, ?, ?, 'TIME_EXTENSION', ?, ?, ?, ?, ?)
        `).run(
          extLogId,
          rfqId,
          quoteId,
          extensionResult.isClampedToForcedClose ? 'FORCED_CLOSE' : 'TIME_EXTENSION',
          extensionResult.oldCloseTime,
          extensionResult.newCloseTime,
          extensionResult.reason,
          JSON.stringify({
            addedMinutes: Math.round(extensionResult.extensionDurationMsAdded / 60000),
            isClamped: extensionResult.isClampedToForcedClose,
          }),
          submissionTimestamp
        );
      }

      resultQuote = { ...newQuote, currentRank: assignedRank };
      updatedRFQ = this.getRFQById(rfqId).rfq;
    });

    executeQuoteTx();
    return { quote: resultQuote!, extensionResult: extensionResult!, rfq: updatedRFQ! };
  }

  /**
   * Helper to check and expire active auctions whose close time or forced close time has elapsed.
   */
  public static checkAndExpireAuctions(specificRfqId?: string): void {
    const now = new Date();
    const nowIso = now.toISOString();

    const query = specificRfqId
      ? `SELECT * FROM rfqs WHERE id = '${specificRfqId}' AND status IN ('UPCOMING', 'ACTIVE')`
      : `SELECT * FROM rfqs WHERE status IN ('UPCOMING', 'ACTIVE')`;

    const activeRows = db.prepare(query).all() as any[];

    for (const r of activeRows) {
      const rfq = this.mapRowToRFQ(r);
      const computed = AuctionEngine.computeStatus(rfq, now);

      if (computed !== rfq.status) {
        db.prepare(`UPDATE rfqs SET status = ?, updated_at = ? WHERE id = ?`).run(
          computed,
          nowIso,
          rfq.id
        );

        if (computed === 'CLOSED' || computed === 'FORCE_CLOSED') {
          const logId = uuidv4();
          db.prepare(`
            INSERT INTO activity_logs (id, rfq_id, event_type, reason, created_at)
            VALUES (?, ?, ?, ?, ?)
          `).run(
            logId,
            rfq.id,
            computed === 'FORCE_CLOSED' ? 'FORCED_CLOSE' : 'AUCTION_CLOSED',
            computed === 'FORCE_CLOSED'
              ? `Auction reached absolute Forced Bid Close Time (${rfq.forcedBidCloseTime}) and was terminated.`
              : `Auction reached Bid Close Time (${rfq.currentBidCloseTime}) with no active extension triggers. Bidding closed.`,
            nowIso
          );
        }
      }
    }
  }

  /**
   * Quick simulator / demo helper to adjust close time so testers can test the trigger window in real-time.
   */
  public static setAuctionCloseTimeToMinutesFromNow(rfqId: string, minutesFromNow: number): RFQ {
    const now = Date.now();
    const newClose = new Date(now + minutesFromNow * 60 * 1000).toISOString();
    db.prepare(`
      UPDATE rfqs 
      SET current_bid_close_time = ?, updated_at = ?
      WHERE id = ?
    `).run(newClose, new Date().toISOString(), rfqId);

    return this.getRFQById(rfqId).rfq;
  }

  private static mapRowToRFQ(row: any): RFQ {
    return {
      id: row.id,
      referenceId: row.reference_id,
      name: row.name,
      pickupServiceDate: row.pickup_service_date,
      bidStartTime: row.bid_start_time,
      initialBidCloseTime: row.initial_bid_close_time,
      currentBidCloseTime: row.current_bid_close_time,
      forcedBidCloseTime: row.forced_bid_close_time,
      isBritishAuction: Boolean(row.is_british_auction),
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      lowestBid: row.lowest_bid != null ? Number(row.lowest_bid) : null,
      lowestBidder: row.lowest_bidder || null,
      totalBidsCount: row.total_bids_count != null ? Number(row.total_bids_count) : 0,
      config: row.config_id
        ? {
            id: row.config_id,
            rfqId: row.id,
            triggerWindowMinutes: row.trigger_window_minutes,
            extensionDurationMinutes: row.extension_duration_minutes,
            triggerType: row.trigger_type,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
          }
        : undefined,
    };
  }
}
