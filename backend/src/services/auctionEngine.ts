import {
  BritishAuctionConfig,
  ExtensionEvaluationResult,
  Quote,
  RankedQuote,
  RFQ,
} from '../types.js';

export class AuctionEngine {
  /**
   * Sort quotes by total price ascending (lowest quote wins L1 in reverse auction).
   * Tie-breaker: earlier submission timestamp wins higher rank.
   */
  public static rankQuotes(quotes: Quote[]): RankedQuote[] {
    const sorted = [...quotes].sort((a, b) => {
      if (a.totalAmount !== b.totalAmount) {
        return a.totalAmount - b.totalAmount;
      }
      return new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime();
    });

    return sorted.map((q, idx) => ({
      ...q,
      currentRank: `L${idx + 1}`,
    }));
  }

  /**
   * Determine supplier-level leaderboard (best bid per supplier).
   */
  public static getSupplierLeaderboard(quotes: Quote[]): { carrierName: string; lowestQuote: Quote; rank: string }[] {
    const supplierBestMap = new Map<string, Quote>();

    for (const q of quotes) {
      const existing = supplierBestMap.get(q.carrierName);
      if (!existing || q.totalAmount < existing.totalAmount) {
        supplierBestMap.set(q.carrierName, q);
      }
    }

    const uniqueSuppliers = Array.from(supplierBestMap.values()).sort((a, b) => {
      if (a.totalAmount !== b.totalAmount) {
        return a.totalAmount - b.totalAmount;
      }
      return new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime();
    });

    return uniqueSuppliers.map((q, idx) => ({
      carrierName: q.carrierName,
      lowestQuote: q,
      rank: `L${idx + 1}`,
    }));
  }

  /**
   * Evaluates whether a new bid triggers a British Auction time extension.
   *
   * @param rfq The current RFQ state
   * @param config The British Auction configuration (X, Y, triggerType)
   * @param existingQuotes Quotes submitted prior to the new quote
   * @param newQuote The newly submitted quote
   * @param submissionTime The exact timestamp when bid was processed
   */
  public static evaluateExtension(
    rfq: RFQ,
    config: BritishAuctionConfig,
    existingQuotes: Quote[],
    newQuote: Quote,
    submissionTime: Date = new Date(newQuote.submittedAt)
  ): ExtensionEvaluationResult {
    const defaultNoExtension: ExtensionEvaluationResult = {
      shouldExtend: false,
      reason: 'No extension conditions met',
      oldCloseTime: rfq.currentBidCloseTime,
      newCloseTime: rfq.currentBidCloseTime,
      isClampedToForcedClose: false,
      extensionDurationMsAdded: 0,
    };

    if (!rfq.isBritishAuction) {
      return { ...defaultNoExtension, reason: 'British Auction is disabled for this RFQ' };
    }

    const currentCloseMs = new Date(rfq.currentBidCloseTime).getTime();
    const forcedCloseMs = new Date(rfq.forcedBidCloseTime).getTime();
    const submissionMs = submissionTime.getTime();

    // Already reached or exceeded forced close or current close
    if (submissionMs > currentCloseMs) {
      return { ...defaultNoExtension, reason: 'Bid submitted after current close time' };
    }
    if (currentCloseMs >= forcedCloseMs) {
      return {
        ...defaultNoExtension,
        reason: 'Auction has already reached the absolute Forced Bid Close Time ceiling. No extensions permitted.',
      };
    }

    // Check Trigger Window X (in minutes)
    const triggerWindowMs = config.triggerWindowMinutes * 60 * 1000;
    const windowStartMs = currentCloseMs - triggerWindowMs;

    const isInsideWindow = submissionMs >= windowStartMs && submissionMs <= currentCloseMs;

    if (!isInsideWindow) {
      const minutesRemaining = Math.max(0, Math.round((currentCloseMs - submissionMs) / 60000));
      return {
        ...defaultNoExtension,
        reason: `Bid submitted outside the trigger window (${minutesRemaining}m remaining, trigger window is last ${config.triggerWindowMinutes}m)`,
      };
    }

    // Evaluate trigger condition
    let triggerFired = false;
    let triggerExplanation = '';

    const prevRanked = this.rankQuotes(existingQuotes);
    const newRanked = this.rankQuotes([...existingQuotes, newQuote]);

    const prevL1 = prevRanked.length > 0 ? prevRanked[0] : null;
    const newL1 = newRanked[0];

    switch (config.triggerType) {
      case 'BID_RECEIVED': {
        // Mode A: Any bid received in the last X minutes triggers extension
        triggerFired = true;
        triggerExplanation = `New bid of $${newQuote.totalAmount.toLocaleString()} received from '${newQuote.carrierName}' during the final ${config.triggerWindowMinutes}-minute window (Mode: Bid Received)`;
        break;
      }

      case 'ANY_RANK_CHANGE': {
        // Mode B: Any change in supplier ranking during last X minutes
        if (existingQuotes.length === 0) {
          // First bid sets the initial ranking
          triggerFired = true;
          triggerExplanation = `'${newQuote.carrierName}' established the initial leaderboard at L1 ($${newQuote.totalAmount.toLocaleString()}) inside the ${config.triggerWindowMinutes}-minute window`;
        } else {
          // Compare previous supplier ranking vs new supplier ranking
          const prevLeaderboard = this.getSupplierLeaderboard(existingQuotes);
          const newLeaderboard = this.getSupplierLeaderboard([...existingQuotes, newQuote]);

          const prevRankMap = new Map(prevLeaderboard.map((e) => [e.carrierName, e.rank]));
          const newRankMap = new Map(newLeaderboard.map((e) => [e.carrierName, e.rank]));

          // Check if any previously existing supplier's rank changed (e.g. displaced or jumped ahead)
          let rankChangedSupplier = '';
          for (const [carrier, oldRank] of prevRankMap.entries()) {
            const newRank = newRankMap.get(carrier);
            if (newRank && newRank !== oldRank) {
              rankChangedSupplier = `${carrier} shifted from ${oldRank} to ${newRank}`;
              break;
            }
          }

          const newQuoteSupplierRank = newRankMap.get(newQuote.carrierName);

          // If an existing supplier changed rank OR if a new supplier enters above the bottom rank
          if (rankChangedSupplier) {
            triggerFired = true;
            triggerExplanation = `Supplier ranking changed in trigger window: ${rankChangedSupplier} after '${newQuote.carrierName}' bid $${newQuote.totalAmount.toLocaleString()} (Mode: Any Rank Change)`;
          } else if (!prevRankMap.has(newQuote.carrierName) && newQuoteSupplierRank && newQuoteSupplierRank !== `L${newLeaderboard.length}`) {
            triggerFired = true;
            triggerExplanation = `New supplier '${newQuote.carrierName}' claimed ${newQuoteSupplierRank} ($${newQuote.totalAmount.toLocaleString()}), altering existing positions (Mode: Any Rank Change)`;
          } else {
            triggerExplanation = `Bid from '${newQuote.carrierName}' ($${newQuote.totalAmount.toLocaleString()}) placed at rank ${newQuoteSupplierRank || 'bottom'} without altering existing supplier ranks`;
          }
        }
        break;
      }

      case 'L1_RANK_CHANGE': {
        // Mode C: Auction extends ONLY when the lowest-priced supplier (L1) changes
        if (!prevL1) {
          // First quote establishes L1
          triggerFired = true;
          triggerExplanation = `'${newQuote.carrierName}' established initial lowest bidder (L1) at $${newQuote.totalAmount.toLocaleString()} during trigger window`;
        } else if (newL1.id === newQuote.id) {
          // The new bid beat the previous lowest bid
          const priceDiff = prevL1.totalAmount - newQuote.totalAmount;
          triggerFired = true;
          if (prevL1.carrierName === newQuote.carrierName) {
            triggerExplanation = `Lowest bidder '${newQuote.carrierName}' improved their L1 price by $${priceDiff.toLocaleString()} (New L1: $${newQuote.totalAmount.toLocaleString()}) during trigger window`;
          } else {
            triggerExplanation = `'${newQuote.carrierName}' underbid previous L1 '${prevL1.carrierName}' by $${priceDiff.toLocaleString()} to claim L1 ($${newQuote.totalAmount.toLocaleString()}) during trigger window`;
          }
        } else {
          triggerExplanation = `Bid from '${newQuote.carrierName}' ($${newQuote.totalAmount.toLocaleString()}) did not beat current lowest bid L1 of $${prevL1.totalAmount.toLocaleString()} by '${prevL1.carrierName}'`;
        }
        break;
      }
    }

    if (!triggerFired) {
      return {
        ...defaultNoExtension,
        reason: `Trigger condition not met: ${triggerExplanation}`,
      };
    }

    // Calculate new close time
    const extensionMs = config.extensionDurationMinutes * 60 * 1000;
    const candidateCloseMs = currentCloseMs + extensionMs;

    let targetCloseMs = candidateCloseMs;
    let isClamped = false;
    let finalReason = '';

    if (candidateCloseMs >= forcedCloseMs) {
      targetCloseMs = forcedCloseMs;
      isClamped = true;
      const actualExtensionMins = Math.round((forcedCloseMs - currentCloseMs) / 60000);
      finalReason = `${triggerExplanation} -> Extension clamped to Forced Bid Close Time ceiling (+${actualExtensionMins}m added, capped at ${new Date(forcedCloseMs).toISOString()}).`;
    } else {
      finalReason = `${triggerExplanation} -> Auction successfully extended by ${config.extensionDurationMinutes} minutes (New close: ${new Date(targetCloseMs).toISOString()}).`;
    }

    const addedMs = targetCloseMs - currentCloseMs;

    return {
      shouldExtend: addedMs > 0,
      reason: addedMs > 0 ? finalReason : 'Already at Forced Bid Close Time; no additional time could be added.',
      oldCloseTime: rfq.currentBidCloseTime,
      newCloseTime: new Date(targetCloseMs).toISOString(),
      isClampedToForcedClose: isClamped,
      extensionDurationMsAdded: Math.max(0, addedMs),
    };
  }

  /**
   * Helper to compute dynamic status based on current wall-clock time
   */
  public static computeStatus(rfq: RFQ, now: Date = new Date()): RFQ['status'] {
    const nowMs = now.getTime();
    const startMs = new Date(rfq.bidStartTime).getTime();
    const closeMs = new Date(rfq.currentBidCloseTime).getTime();
    const forcedCloseMs = new Date(rfq.forcedBidCloseTime).getTime();

    if (nowMs < startMs) {
      return 'UPCOMING';
    }
    if (nowMs >= forcedCloseMs) {
      return 'FORCE_CLOSED';
    }
    if (nowMs >= closeMs) {
      return 'CLOSED';
    }
    return 'ACTIVE';
  }
}
