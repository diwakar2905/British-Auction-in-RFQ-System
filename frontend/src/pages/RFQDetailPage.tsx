import React, { useEffect, useState } from 'react';
import { ArrowLeft, RefreshCw, Zap, AlertTriangle } from 'lucide-react';
import { ActivityLog, RankedQuote, RFQ, SupplierLeaderboardEntry } from '../types';
import { fetchRFQDetails, simulateTimer } from '../api';
import { getSocket } from '../socket';
import { StatusBadge } from '../components/StatusBadge';
import { CountdownTimer } from '../components/CountdownTimer';
import { BritishConfigCard } from '../components/BritishConfigCard';
import { Leaderboard } from '../components/Leaderboard';
import { BidHistoryTable } from '../components/BidHistoryTable';
import { QuoteForm } from '../components/QuoteForm';
import { ActivityLogView } from '../components/ActivityLogView';

interface Props {
  rfqId: string;
  onBack: () => void;
}

export const RFQDetailPage: React.FC<Props> = ({ rfqId, onBack }) => {
  const [data, setData] = useState<{
    rfq: RFQ;
    leaderboard: SupplierLeaderboardEntry[];
    quotes: RankedQuote[];
    logs: ActivityLog[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [simulating, setSimulating] = useState(false);

  const loadDetails = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetchRFQDetails(rfqId);
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load RFQ details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetails();

    // Setup Socket.io real-time listener for this specific RFQ
    const socket = getSocket();
    socket.emit('join_rfq', rfqId);

    const handleBidSubmitted = (payload: any) => {
      setData((prev) => {
        if (!prev) return prev;
        return {
          rfq: payload.rfq,
          leaderboard: payload.leaderboard ?? prev.leaderboard,
          quotes: payload.quotes,
          logs: payload.logs,
        };
      });
    };

    const handleTimerAdjusted = (payload: any) => {
      setData((prev) => {
        if (!prev) return prev;
        return {
          rfq: payload.rfq,
          leaderboard: payload.leaderboard ?? prev.leaderboard,
          quotes: payload.quotes,
          logs: payload.logs,
        };
      });
    };

    socket.on('bid_submitted', handleBidSubmitted);
    socket.on('timer_adjusted', handleTimerAdjusted);

    return () => {
      socket.emit('leave_rfq', rfqId);
      socket.off('bid_submitted', handleBidSubmitted);
      socket.off('timer_adjusted', handleTimerAdjusted);
    };
  }, [rfqId]);

  const handleSimulate = async (mins: number) => {
    try {
      setSimulating(true);
      await simulateTimer(rfqId, mins);
      await loadDetails();
    } catch (err: any) {
      alert(`Simulation failed: ${err.message}`);
    } finally {
      setSimulating(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="text-center py-20 bg-slate-900/40 border border-slate-800 rounded-2xl">
        <RefreshCw className="w-8 h-8 text-sky-400 animate-spin mx-auto mb-3" />
        <p className="text-sm text-slate-400">Loading live auction console...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="text-center py-16 bg-slate-900/40 border border-slate-800 rounded-2xl">
        <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto mb-3" />
        <h3 className="text-base font-semibold text-white">Error Loading Auction</h3>
        <p className="text-xs text-rose-400 mt-1 max-w-sm mx-auto">{error || 'Auction not found'}</p>
        <button
          onClick={onBack}
          className="mt-4 px-4 py-2 bg-slate-800 text-white rounded-lg text-xs font-semibold hover:bg-slate-700"
        >
          Return to Auctions
        </button>
      </div>
    );
  }

  const { rfq, leaderboard, quotes, logs } = data;
  const isClosed = rfq.status === 'CLOSED' || rfq.status === 'FORCE_CLOSED';

  return (
    <div className="space-y-6">
      {/* Top Navigation & Breadcrumb */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-2 border-b border-slate-800">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors group"
        >
          <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
          <span>Back to All Auctions</span>
        </button>

        {/* Evaluator Testing Toolbar */}
        <div className="flex items-center gap-2 flex-wrap text-xs bg-slate-900 border border-slate-800 p-1.5 rounded-xl">
          <span className="text-[11px] font-bold uppercase text-amber-400 px-2 flex items-center gap-1">
            <Zap className="w-3 h-3" /> Demo Testing:
          </span>
          <button
            onClick={() => handleSimulate(2)}
            disabled={simulating || isClosed}
            className="px-2.5 py-1 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 rounded font-mono text-[11px] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            title="Sets close time to 2 minutes from now (capped at Forced Close) to test Trigger Window extensions in real-time"
          >
            Fast-forward (2m left)
          </button>
          <button
            onClick={() => handleSimulate(8)}
            disabled={simulating || isClosed}
            className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded font-mono text-[11px] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Reset (8m left)
          </button>
          <button
            onClick={loadDetails}
            className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded transition-colors"
            title="Refresh Live State"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Auction Header Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-4">
          <div>
            <div className="flex items-center gap-2.5 mb-2">
              <span className="font-mono text-xs font-bold text-sky-400 bg-sky-500/10 border border-sky-500/20 px-2.5 py-0.5 rounded">
                {rfq.referenceId}
              </span>
              <StatusBadge status={rfq.status} />
              {rfq.isBritishAuction && (
                <span className="text-xs bg-amber-500/10 text-amber-400 border border-amber-500/20 px-2 py-0.5 rounded font-semibold">
                  British Dynamic Auction
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
              {rfq.name}
            </h1>
          </div>

          <div className="flex items-center gap-4 text-xs font-mono text-slate-400 bg-slate-950/60 p-3 rounded-xl border border-slate-800/80">
            <div>
              <span className="text-[10px] text-slate-500 uppercase block font-sans font-semibold">
                Pickup / Service Date
              </span>
              <span className="text-white font-medium">
                {new Date(rfq.pickupServiceDate).toLocaleDateString()}
              </span>
            </div>
            <div className="w-px h-8 bg-slate-800"></div>
            <div>
              <span className="text-[10px] text-slate-500 uppercase block font-sans font-semibold">
                Bidding Opened
              </span>
              <span className="text-slate-300 font-medium">
                {new Date(rfq.bidStartTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          </div>
        </div>

        {/* Live Timers */}
        <CountdownTimer rfq={rfq} config={rfq.config} />
      </div>

      {/* Grid: British Config & Quote Submission Form */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <BritishConfigCard config={rfq.config} isBritishAuction={rfq.isBritishAuction} />
        <QuoteForm rfq={rfq} onQuoteSubmitted={loadDetails} />
      </div>

      {/* Supplier Leaderboard Table (Unique Suppliers L1, L2, L3...) */}
      <Leaderboard leaderboard={leaderboard} />

      {/* Historical Bid Submissions Table */}
      <BidHistoryTable quotes={quotes} />

      {/* Real-time Activity Log */}
      <ActivityLogView logs={logs} />
    </div>
  );
};
