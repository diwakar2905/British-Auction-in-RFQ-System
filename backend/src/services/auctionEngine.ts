import {
  BritishAuctionConfig,
  ExtensionEvaluationResult,
  Quote,
  RankedQuote,
  RFQ,
  SupplierLeaderboardEntry,
} from '../types.js';

export class AuctionEngine {
  /**
   * Sort individual quotes by total price ascending.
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
   * Determine supplier-level leaderboard (one entry per unique supplier using their lowest quote).
   */
  public static getSupplierLeaderboard(quotes: Quote[]): SupplierLeaderboardEntry[] {
    const supplierBestMap = new Map<string, { lowestQuote: Quote; count: number }>();

    for (const q of quotes) {
      const key = q.carrierName.trim().toLowerCase();
      const existing = supplierBestMap.get(key);
      if (!existing) {
        supplierBestMap.set(key, { lowestQuote: q, count: 1 });
      } else {
        const isStrictlyLower = q.totalAmount < existing.lowestQuote.totalAmount;
        const isEqualAndEarlier =
          q.totalAmount === existing.lowestQuote.totalAmount &&
          new Date(q.submittedAt).getTime() < new Date(existing.lowestQuote.submittedAt).getTime();

        supplierBestMap.set(key, {
          lowestQuote: isStrictlyLower || isEqualAndEarlier ? q : existing.lowestQuote,
          count: existing.count + 1,
        });
      }
    }

    const uniqueSuppliers = Array.from(supplierBestMap.values()).sort((a, b) => {
      if (a.lowestQuote.totalAmount !== b.lowestQuote.totalAmount) {
        return a.lowestQuote.totalAmount - b.lowestQuote.totalAmount;
      }
      return (
        new Date(a.lowestQuote.submittedAt).getTime() -
        new Date(b.lowestQuote.submittedAt).getTime()
      );
    });

    return uniqueSuppliers.map((entry, idx) => ({
      rank: `L${idx + 1}`,
      carrierName: entry.lowestQuote.carrierName,
      lowestQuote: entry.lowestQuote,
      totalBidsBySupplier: entry.count,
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
    if (submissionMs >= currentCloseMs) {
      return { ...defaultNoExtension, reason: 'Bid submitted at or after current close time' };
    }
    if (submissionMs >= forcedCloseMs || currentCloseMs >= forcedCloseMs) {
      return {
        ...defaultNoExtension,
        reason: 'Auction has already reached the absolute Forced Bid Close Time ceiling. No extensions permitted.',
      };
    }

    // Check Trigger Window X (in minutes)
    const triggerWindowMs = config.triggerWindowMinutes * 60 * 1000;
    const windowStartMs = currentCloseMs - triggerWindowMs;

    const isInsideWindow = submissionMs >= windowStartMs && submissionMs < currentCloseMs;

    if (!isInsideWindow) {
      const minutesRemaining = Math.max(0, Math.round((currentCloseMs - submissionMs) / 60000));
      return {
        ...defaultNoExtension,
        reason: `Bid submitted outside the trigger window (${minutesRemaining}m remaining, trigger window is last ${config.triggerWindowMinutes}m)`,
      };
    }

    // Evaluate trigger condition based on supplier-level leaderboard
    let triggerFired = false;
    let triggerExplanation = '';

    const prevLeaderboard = this.getSupplierLeaderboard(existingQuotes);
    const newLeaderboard = this.getSupplierLeaderboard([...existingQuotes, newQuote]);

    const prevL1 = prevLeaderboard.length > 0 ? prevLeaderboard[0] : null;
    const newL1 = newLeaderboard[0];

    switch (config.triggerType) {
      case 'BID_RECEIVED': {
        // Mode A: Any bid received in the last X minutes triggers extension
        triggerFired = true;
        triggerExplanation = `New bid of $${newQuote.totalAmount.toLocaleString()} received from '${newQuote.carrierName}' during the final ${config.triggerWindowMinutes}-minute window (Mode: Bid Received)`;
        break;
      }

      case 'ANY_RANK_CHANGE': {
        // Mode B: Any change in supplier ranking during last X minutes
        if (prevLeaderboard.length === 0) {
          triggerFired = true;
          triggerExplanation = `'${newQuote.carrierName}' established the initial supplier leaderboard at L1 ($${newQuote.totalAmount.toLocaleString()}) inside the ${config.triggerWindowMinutes}-minute window`;
        } else {
          const prevRankMap = new Map(
            prevLeaderboard.map((e) => [e.carrierName.trim().toLowerCase(), e.rank])
          );
          const newRankMap = new Map(
            newLeaderboard.map((e) => [e.carrierName.trim().toLowerCase(), e.rank])
          );

          const newSupplierKey = newQuote.carrierName.trim().toLowerCase();
          const newSupplierRank = newRankMap.get(newSupplierKey);

          let rankChangedSupplier = '';
          for (const [carrierKey, oldRank] of prevRankMap.entries()) {
            const updatedRank = newRankMap.get(carrierKey);
            if (updatedRank && updatedRank !== oldRank) {
              const displayName =
                newLeaderboard.find((e) => e.carrierName.trim().toLowerCase() === carrierKey)
                  ?.carrierName || carrierKey;
              rankChangedSupplier = `${displayName} shifted from ${oldRank} to ${updatedRank}`;
              break;
            }
          }

          if (rankChangedSupplier) {
            triggerFired = true;
            triggerExplanation = `Supplier ranking changed in trigger window: ${rankChangedSupplier} after '${newQuote.carrierName}' bid $${newQuote.totalAmount.toLocaleString()} (Mode: Any Rank Change)`;
          } else if (
            !prevRankMap.has(newSupplierKey) &&
            newSupplierRank &&
            newSupplierRank !== `L${newLeaderboard.length}`
          ) {
            triggerFired = true;
            triggerExplanation = `New supplier '${newQuote.carrierName}' claimed ${newSupplierRank} ($${newQuote.totalAmount.toLocaleString()}), altering existing supplier standings (Mode: Any Rank Change)`;
          } else {
            triggerExplanation = `Bid from '${newQuote.carrierName}' ($${newQuote.totalAmount.toLocaleString()}) left supplier rank at ${newSupplierRank || 'unchanged'} without altering existing supplier rankings`;
          }
        }
        break;
      }

      case 'L1_RANK_CHANGE': {
        // Mode C: Auction extends ONLY when the lowest-priced supplier (L1) identity changes
        if (!prevL1) {
          triggerFired = true;
          triggerExplanation = `'${newQuote.carrierName}' established initial lowest bidder (L1) at $${newQuote.totalAmount.toLocaleString()} during trigger window`;
        } else {
          const prevL1Key = prevL1.carrierName.trim().toLowerCase();
          const newL1Key = newL1.carrierName.trim().toLowerCase();

          if (prevL1Key !== newL1Key) {
            const priceDiff = prevL1.lowestQuote.totalAmount - newL1.lowestQuote.totalAmount;
            triggerFired = true;
            triggerExplanation = `'${newL1.carrierName}' underbid previous L1 '${prevL1.carrierName}' by $${priceDiff.toLocaleString()} to become the new L1 supplier ($${newL1.lowestQuote.totalAmount.toLocaleString()}) during trigger window`;
          } else if (
            newQuote.carrierName.trim().toLowerCase() === prevL1Key &&
            newQuote.totalAmount < prevL1.lowestQuote.totalAmount
          ) {
            triggerExplanation = `Existing L1 supplier '${prevL1.carrierName}' reduced their own price to $${newQuote.totalAmount.toLocaleString()}; lowest-priced supplier identity did not change`;
          } else {
            triggerExplanation = `Bid from '${newQuote.carrierName}' ($${newQuote.totalAmount.toLocaleString()}) did not unseat current L1 supplier '${prevL1.carrierName}' ($${prevL1.lowestQuote.totalAmount.toLocaleString()})`;
          }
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
