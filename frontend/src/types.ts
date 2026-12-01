export type TriggerType = 'BID_RECEIVED' | 'ANY_RANK_CHANGE' | 'L1_RANK_CHANGE';

export type RFQStatus = 'UPCOMING' | 'ACTIVE' | 'CLOSED' | 'FORCE_CLOSED';

export type ActivityEventType =
  | 'RFQ_CREATED'
  | 'BID_SUBMISSION'
  | 'TIME_EXTENSION'
  | 'AUCTION_CLOSED'
  | 'FORCED_CLOSE';

export interface BritishAuctionConfig {
  id: string;
  rfqId: string;
  triggerWindowMinutes: number; // X
  extensionDurationMinutes: number; // Y
  triggerType: TriggerType;
  createdAt: string;
  updatedAt: string;
}

export interface RFQ {
  id: string;
  referenceId: string;
  name: string;
  pickupServiceDate: string;
  bidStartTime: string;
  initialBidCloseTime: string;
  currentBidCloseTime: string;
  forcedBidCloseTime: string;
  isBritishAuction: boolean;
  status: RFQStatus;
  createdAt: string;
  updatedAt: string;
  config?: BritishAuctionConfig;
  lowestBid?: number | null;
  lowestBidder?: string | null;
  totalBidsCount?: number;
}

export interface RankedQuote {
  id: string;
  rfqId: string;
  carrierName: string;
  freightCharges: number;
  originCharges: number;
  destinationCharges: number;
  totalAmount: number;
  transitTimeDays: number;
  validityOfQuote: string;
  rankAtSubmission: string;
  currentRank: string;
  submittedAt: string;
}

export interface SupplierLeaderboardEntry {
  rank: string;
  carrierName: string;
  lowestQuote: RankedQuote;
  totalBidsBySupplier: number;
}

export interface ActivityLog {
  id: string;
  rfqId: string;
  quoteId?: string | null;
  eventType: ActivityEventType;
  oldCloseTime?: string | null;
  newCloseTime?: string | null;
  reason: string;
  metadata?: string | null;
  createdAt: string;
}

export interface CreateRFQPayload {
  referenceId?: string;
  name: string;
  pickupServiceDate: string;
  bidStartTime: string;
  bidCloseTime: string;
  forcedBidCloseTime: string;
  isBritishAuction: boolean;
  config?: {
    triggerWindowMinutes: number;
    extensionDurationMinutes: number;
    triggerType: TriggerType;
  };
}

export interface SubmitQuotePayload {
  carrierName: string;
  freightCharges: number;
  originCharges: number;
  destinationCharges: number;
  transitTimeDays: number;
  validityOfQuote: string;
}
