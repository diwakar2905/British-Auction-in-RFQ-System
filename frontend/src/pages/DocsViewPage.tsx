import React from 'react';
import { ArrowLeft, BookOpen, Database, Cpu, ShieldCheck } from 'lucide-react';

interface Props {
  onBack: () => void;
}

export const DocsViewPage: React.FC<Props> = ({ onBack }) => {
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors group"
      >
        <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
        <span>Back to All Auctions</span>
      </button>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-8">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-500/10 text-sky-400 text-xs font-semibold mb-2 border border-sky-500/20">
            <BookOpen className="w-3.5 h-3.5" />
            Engineering Documentation
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">
            High-Level Design & Database Schema
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            System architecture, state machine, and database schema for the British Auction in RFQ System.
          </p>
        </div>

        {/* Section 1: HLD Overview */}
        <section className="space-y-4">
          <div className="flex items-center gap-2 text-base font-bold text-white border-b border-slate-800 pb-2">
            <Cpu className="w-4 h-4 text-sky-400" />
            <h2>1. System Architecture & Concurrency Strategy</h2>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            The platform consists of a decoupled React frontend and a Node.js/Express backend communicating over REST APIs and WebSockets (Socket.IO).
            All quote submissions and British Auction evaluations run inside transactional boundaries (`db.transaction()`) to guarantee serializability, eliminate race conditions, and ensure accurate rank recalculation and timestamp clamping.
          </p>

          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 font-mono text-xs text-slate-300 space-y-2">
            <div className="text-sky-400 font-bold">// British Auction Core Invariant Check:</div>
            <div>candidateCloseTime = currentBidCloseTime + (Y * 60 * 1000)</div>
            <div>newBidCloseTime = min(candidateCloseTime, forcedBidCloseTime)</div>
            <div className="text-emerald-400 font-bold">// Hard Constraint: newBidCloseTime &le; forcedBidCloseTime</div>
          </div>
        </section>

        {/* Section 2: Database Schema */}
        <section className="space-y-4">
          <div className="flex items-center gap-2 text-base font-bold text-white border-b border-slate-800 pb-2">
            <Database className="w-4 h-4 text-emerald-400" />
            <h2>2. Relational Database Schema Design</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
              <h3 className="font-mono text-xs font-bold text-sky-400 mb-2">TABLE: rfqs</h3>
              <ul className="text-[11px] font-mono text-slate-300 space-y-1 list-disc list-inside">
                <li>id (UUID, PK)</li>
                <li>reference_id (VARCHAR, UNIQUE)</li>
                <li>name (VARCHAR)</li>
                <li>bid_start_time (DATETIME)</li>
                <li>initial_bid_close_time (DATETIME)</li>
                <li>current_bid_close_time (DATETIME)</li>
                <li>forced_bid_close_time (DATETIME)</li>
                <li>is_british_auction (BOOLEAN)</li>
                <li>status (ACTIVE, CLOSED, FORCE_CLOSED)</li>
              </ul>
            </div>

            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
              <h3 className="font-mono text-xs font-bold text-sky-400 mb-2">TABLE: british_auction_configs</h3>
              <ul className="text-[11px] font-mono text-slate-300 space-y-1 list-disc list-inside">
                <li>id (UUID, PK)</li>
                <li>rfq_id (UUID, FK -&gt; rfqs.id)</li>
                <li>trigger_window_minutes (X, INT)</li>
                <li>extension_duration_minutes (Y, INT)</li>
                <li>trigger_type (BID_RECEIVED, ANY_RANK_CHANGE, L1_RANK_CHANGE)</li>
              </ul>
            </div>

            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
              <h3 className="font-mono text-xs font-bold text-emerald-400 mb-2">TABLE: quotes</h3>
              <ul className="text-[11px] font-mono text-slate-300 space-y-1 list-disc list-inside">
                <li>id (UUID, PK)</li>
                <li>rfq_id (UUID, FK -&gt; rfqs.id)</li>
                <li>carrier_name (VARCHAR)</li>
                <li>freight_charges (DECIMAL)</li>
                <li>origin_charges (DECIMAL)</li>
                <li>destination_charges (DECIMAL)</li>
                <li>total_amount (DECIMAL, INDEXED)</li>
                <li>transit_time_days (INT)</li>
                <li>validity_of_quote (DATE)</li>
                <li>submitted_at (DATETIME)</li>
              </ul>
            </div>

            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
              <h3 className="font-mono text-xs font-bold text-amber-400 mb-2">TABLE: activity_logs</h3>
              <ul className="text-[11px] font-mono text-slate-300 space-y-1 list-disc list-inside">
                <li>id (UUID, PK)</li>
                <li>rfq_id (UUID, FK -&gt; rfqs.id)</li>
                <li>quote_id (UUID, FK -&gt; quotes.id)</li>
                <li>event_type (TIME_EXTENSION, BID_SUBMISSION, ...)</li>
                <li>old_close_time (DATETIME)</li>
                <li>new_close_time (DATETIME)</li>
                <li>reason (TEXT)</li>
                <li>metadata (JSON)</li>
                <li>created_at (DATETIME)</li>
              </ul>
            </div>
          </div>
        </section>

        {/* Section 3: Validation Rules */}
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-base font-bold text-white border-b border-slate-800 pb-2">
            <ShieldCheck className="w-4 h-4 text-rose-400" />
            <h2>3. Validation Rules Implemented (Section 7)</h2>
          </div>
          <div className="space-y-2 text-xs text-slate-300">
            <div className="p-3 bg-slate-950/80 rounded-lg border border-slate-800 flex items-start gap-2">
              <span className="text-emerald-400 font-bold">&#10003;</span>
              <span><strong>Rule 1:</strong> Forced Bid Close Time must always be strictly greater than Bid Close Time.</span>
            </div>
            <div className="p-3 bg-slate-950/80 rounded-lg border border-slate-800 flex items-start gap-2">
              <span className="text-emerald-400 font-bold">&#10003;</span>
              <span><strong>Rule 2:</strong> Auction extensions must never exceed the Forced Bid Close Time ceiling. Clamping logic ensures that if `candidate &gt; forcedClose`, the new close time is strictly capped at `forcedClose`.</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
