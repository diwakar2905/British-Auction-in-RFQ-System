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
  SupplierLeaderboardEntry,
} from '../types.js';
import { AuctionEngine } from './auctionEngine.js';
import {
  CreateRFQSchema,
  formatZodError,
  SimulateTimerSchema,
  SubmitQuoteSchema,
} from '../validation.js';

export class RFQService {
  /**
   * Create an RFQ with British Auction configuration.
   */
  public static createRFQ(input: CreateRFQInput): RFQ {
    const parsed = CreateRFQSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error(formatZodError(parsed.error));
    }

    const validInput = parsed.data;
    const id = uuidv4();
    const referenceId =
      validInput.referenceId || `RFQ-${Date.now().toString(36).toUpperCase()}`;
    const now = new Date().toISOString();

    const startTime = new Date(validInput.bidStartTime);
    const closeTime = new Date(validInput.bidCloseTime);
    const forcedCloseTime = new Date(validInput.forcedBidCloseTime);

    const isBritishAuction = validInput.isBritishAuction !== false;

    const triggerWindow =
      isBritishAuction && validInput.config
        ? validInput.config.triggerWindowMinutes
        : 10;
    const extensionDuration =
      isBritishAuction && validInput.config
        ? validInput.config.extensionDurationMinutes
        : 5;
    const triggerType =
      isBritishAuction && validInput.config
        ? validInput.config.triggerType
        : 'BID_RECEIVED';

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
        validInput.name,
        new Date(validInput.pickupServiceDate).toISOString(),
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
        `RFQ '${validInput.name}' created with ${
          isBritishAuction
            ? `British Auction enabled (Window: ${triggerWindow}m, Ext: +${extensionDuration}m, Mode: ${triggerType})`
            : 'standard bidding'
        }`,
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
   * Get an RFQ by ID along with supplier-level leaderboard, full quote history, and activity log.
   */
  public static getRFQById(id: string): {
    rfq: RFQ;
    leaderboard: SupplierLeaderboardEntry[];
    quotes: RankedQuote[];
    logs: ActivityLog[];
  } {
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
      SELECT * FROM quotes WHERE rfq_id = ? ORDER BY submitted_at DESC, total_amount ASC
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

    const leaderboard = AuctionEngine.getSupplierLeaderboard(quotes);
    const supplierRankMap = new Map(
      leaderboard.map((entry) => [entry.carrierName.trim().toLowerCase(), entry.rank])
    );

    // Attach current supplier rank to historical quotes while preserving chronological order
    const quotesWithCurrentRank: RankedQuote[] = quotes.map((q) => ({
      ...q,
      currentRank: supplierRankMap.get(q.carrierName.trim().toLowerCase()) || q.rankAtSubmission,
    }));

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

    return { rfq, leaderboard, quotes: quotesWithCurrentRank, logs };
  }

  /**
   * Submit a quote and evaluate British Auction extensions atomically.
   */
  public static submitQuote(
    rfqId: string,
    input: SubmitQuoteInput,
    now: Date = new Date()
  ): {
    quote: RankedQuote;
    extensionResult: ExtensionEvaluationResult;
    rfq: RFQ;
  } {
    const parsed = SubmitQuoteSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error(formatZodError(parsed.error));
    }

    const validInput = parsed.data;
    const totalAmount = Number(
      (
        validInput.freightCharges +
        validInput.originCharges +
        validInput.destinationCharges
      ).toFixed(2)
    );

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
      const forcedCloseMs = new Date(rfq.forcedBidCloseTime).getTime();

      if (submissionMs < startMs) {
        throw new Error('Bidding has not yet opened for this RFQ');
      }
      if (submissionMs >= forcedCloseMs) {
        throw new Error('Auction has reached Forced Bid Close Time; no bids accepted');
      }
      if (submissionMs >= closeMs) {
        throw new Error('Auction bidding time has already closed');
      }

      const quoteId = uuidv4();
      const existingQuotes = details.quotes;

      const newQuote: Quote = {
        id: quoteId,
        rfqId,
        carrierName: validInput.carrierName,
        freightCharges: validInput.freightCharges,
        originCharges: validInput.originCharges,
        destinationCharges: validInput.destinationCharges,
        totalAmount,
        transitTimeDays: validInput.transitTimeDays,
        validityOfQuote: validInput.validityOfQuote,
        rankAtSubmission: 'L1',
        submittedAt: submissionTimestamp,
      };

      // Determine supplier-level rank at submission
      const allQuotesWithNew = [...existingQuotes, newQuote];
      const newLeaderboard = AuctionEngine.getSupplierLeaderboard(allQuotesWithNew);
      const assignedRank =
        newLeaderboard.find(
          (e) =>
            e.carrierName.trim().toLowerCase() ===
            newQuote.carrierName.trim().toLowerCase()
        )?.rank || 'L1';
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
        `Bid of $${totalAmount.toLocaleString()} submitted by '${newQuote.carrierName}' (Supplier Rank: ${assignedRank})`,
        JSON.stringify({
          carrierName: newQuote.carrierName,
          totalAmount,
          freight: validInput.freightCharges,
          origin: validInput.originCharges,
          destination: validInput.destinationCharges,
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
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          extLogId,
          rfqId,
          quoteId,
          'TIME_EXTENSION',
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
   * Check and expire active/upcoming auctions using parameterized queries.
   */
  public static checkAndExpireAuctions(specificRfqId?: string): void {
    const now = new Date();
    const nowIso = now.toISOString();

    const activeRows = specificRfqId
      ? (db
          .prepare(
            `SELECT * FROM rfqs WHERE id = ? AND status IN ('UPCOMING', 'ACTIVE')`
          )
          .all(specificRfqId) as any[])
      : (db
          .prepare(`SELECT * FROM rfqs WHERE status IN ('UPCOMING', 'ACTIVE')`)
          .all() as any[]);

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
   * Demo helper to adjust close time while strictly enforcing Forced Bid Close ceiling
   * and preventing modifications to closed auctions.
   */
  public static setAuctionCloseTimeToMinutesFromNow(
    rfqId: string,
    minutesFromNow: number
  ): RFQ {
    const parsed = SimulateTimerSchema.safeParse({ minutesFromNow });
    if (!parsed.success) {
      throw new Error(formatZodError(parsed.error));
    }

    const { rfq } = this.getRFQById(rfqId);

    if (rfq.status === 'CLOSED' || rfq.status === 'FORCE_CLOSED') {
      throw new Error(`Cannot modify timer: RFQ is already ${rfq.status}`);
    }

    const nowMs = Date.now();
    const forcedCloseMs = new Date(rfq.forcedBidCloseTime).getTime();

    if (nowMs >= forcedCloseMs) {
      throw new Error('Cannot modify timer: Forced Bid Close Time has already passed');
    }

    const candidateCloseMs = nowMs + parsed.data.minutesFromNow * 60 * 1000;
    const cappedCloseMs = Math.min(candidateCloseMs, forcedCloseMs);
    const newCloseIso = new Date(cappedCloseMs).toISOString();

    db.prepare(`
      UPDATE rfqs 
      SET current_bid_close_time = ?, updated_at = ?
      WHERE id = ?
    `).run(newCloseIso, new Date(nowMs).toISOString(), rfqId);

    return this.getRFQById(rfqId).rfq;
  }

  /**
   * Idempotently seed demo RFQs without reference_id collisions on repeated calls.
   */
  public static seedDemoData(): RFQ[] {
    const now = Date.now();
    const uniqueRef = (base: string): string => {
      const existing = db
        .prepare(`SELECT 1 FROM rfqs WHERE reference_id = ?`)
        .get(base);
      if (!existing) return base;
      const suffix = `${Date.now().toString(36).toUpperCase().slice(-4)}${Math.random()
        .toString(36)
        .slice(2, 5)
        .toUpperCase()}`;
      return `${base}-${suffix}`;
    };

    const rfq1 = this.createRFQ({
      referenceId: uniqueRef('RFQ-ROTTERDAM-2026'),
      name: 'Ocean Freight: JNPT Mumbai to Port of Rotterdam (40ft FCL)',
      pickupServiceDate: new Date(now + 7 * 86400000).toISOString(),
      bidStartTime: new Date(now - 30 * 60000).toISOString(),
      bidCloseTime: new Date(now + 8 * 60000).toISOString(),
      forcedBidCloseTime: new Date(now + 25 * 60000).toISOString(),
      isBritishAuction: true,
      config: {
        triggerWindowMinutes: 10,
        extensionDurationMinutes: 5,
        triggerType: 'L1_RANK_CHANGE',
      },
    });

    this.submitQuote(rfq1.id, {
      carrierName: 'Maersk Logistics',
      freightCharges: 1400,
      originCharges: 250,
      destinationCharges: 200,
      transitTimeDays: 22,
      validityOfQuote: '2026-12-31',
    });

    this.submitQuote(rfq1.id, {
      carrierName: 'Hapag-Lloyd Ocean',
      freightCharges: 1300,
      originCharges: 250,
      destinationCharges: 180,
      transitTimeDays: 24,
      validityOfQuote: '2026-12-31',
    });

    const rfq2 = this.createRFQ({
      referenceId: uniqueRef('RFQ-SINGAPORE-2026'),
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

    this.submitQuote(rfq2.id, {
      carrierName: 'Lufthansa Cargo',
      freightCharges: 2800,
      originCharges: 350,
      destinationCharges: 300,
      transitTimeDays: 3,
      validityOfQuote: '2026-12-25',
    });

    const rfq3 = this.createRFQ({
      referenceId: uniqueRef('RFQ-CHICAGO-2026'),
      name: 'Domestic FTL Truckload: Los Angeles, CA to Chicago, IL (Dry Van)',
      pickupServiceDate: new Date(now + 2 * 86400000).toISOString(),
      bidStartTime: new Date(now - 10 * 60000).toISOString(),
      bidCloseTime: new Date(now + 4 * 60000).toISOString(),
      forcedBidCloseTime: new Date(now + 12 * 60000).toISOString(),
      isBritishAuction: true,
      config: {
        triggerWindowMinutes: 5,
        extensionDurationMinutes: 3,
        triggerType: 'BID_RECEIVED',
      },
    });

    this.submitQuote(rfq3.id, {
      carrierName: 'Knight-Swift Transport',
      freightCharges: 3100,
      originCharges: 150,
      destinationCharges: 150,
      transitTimeDays: 4,
      validityOfQuote: '2026-12-20',
    });

    return [rfq1, rfq2, rfq3];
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
