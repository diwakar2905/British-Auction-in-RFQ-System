import React, { useState } from 'react';
import { Search, PlusCircle, ArrowRight, Clock, ShieldAlert, Gavel, Calendar, DollarSign, Filter, RefreshCw } from 'lucide-react';
import { RFQ, RFQStatus } from '../types';
import { StatusBadge } from '../components/StatusBadge';

interface Props {
  rfqs: RFQ[];
  loading: boolean;
  onSelectRFQ: (id: string) => void;
  onCreateClick: () => void;
  onRefresh: () => void;
}

export const RFQListPage: React.FC<Props> = ({ rfqs, loading, onSelectRFQ, onCreateClick, onRefresh }) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | RFQStatus>('ALL');

  const filtered = rfqs.filter((r) => {
    const matchesSearch =
      r.name.toLowerCase().includes(search.toLowerCase()) ||
      r.referenceId.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'ALL' || r.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-sm">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-sky-500/10 text-sky-400 text-xs font-semibold mb-3 border border-sky-500/20">
            <Gavel className="w-3.5 h-3.5" />
            Competitive Reverse Procurement
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            British Auction RFQ Management
          </h1>
          <p className="text-sm text-slate-400 mt-1.5 max-w-2xl leading-relaxed">
            Eliminate last-second bid sniping with automated trigger-window time extensions and deterministic forced-close ceilings.
          </p>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <button
            onClick={onCreateClick}
            className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold text-sm transition-all shadow-md shadow-sky-950/40"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Create New RFQ</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-3 text-slate-500" />
          <input
            type="text"
            placeholder="Search by RFQ Name or Reference ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
          {(['ALL', 'ACTIVE', 'UPCOMING', 'CLOSED', 'FORCE_CLOSED'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                statusFilter === st
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              {st === 'ALL' ? 'All Auctions' : st.replace('_', ' ')}
            </button>
          ))}

          <button
            onClick={onRefresh}
            title="Refresh"
            className="p-2 bg-slate-900 border border-slate-800 rounded-lg text-slate-400 hover:text-white transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* RFQ List Grid */}
      {loading ? (
        <div className="text-center py-16 bg-slate-900/40 border border-slate-800 rounded-2xl">
          <RefreshCw className="w-8 h-8 text-sky-400 animate-spin mx-auto mb-3" />
          <p className="text-sm text-slate-400">Loading British Auctions...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 bg-slate-900/40 border border-slate-800 rounded-2xl">
          <Gavel className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-300">No British Auctions Found</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            {search || statusFilter !== 'ALL'
              ? 'Try adjusting your search criteria or filter status.'
              : 'Create your first British Auction RFQ to get started!'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((rfq) => {
            const hasLowest = rfq.lowestBid != null;

            return (
              <div
                key={rfq.id}
                onClick={() => onSelectRFQ(rfq.id)}
                className="group cursor-pointer bg-slate-900/80 hover:bg-slate-850 border border-slate-800 hover:border-sky-500/50 rounded-2xl p-5 transition-all shadow-sm hover:shadow-md hover:shadow-sky-950/20 flex flex-col justify-between"
              >
                <div>
                  {/* Top Bar: ID and Status */}
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="text-xs font-mono font-bold text-sky-400 bg-sky-500/10 border border-sky-500/20 px-2 py-0.5 rounded">
                      {rfq.referenceId}
                    </span>
                    <StatusBadge status={rfq.status} />
                  </div>

                  {/* Title */}
                  <h3 className="text-sm font-bold text-white group-hover:text-sky-300 transition-colors line-clamp-2 leading-snug">
                    {rfq.name}
                  </h3>

                  {/* British Auction Config Pills */}
                  {rfq.isBritishAuction && rfq.config && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                      <span className="text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded font-mono">
                        Window: {rfq.config.triggerWindowMinutes}m
                      </span>
                      <span className="text-[10px] bg-slate-800 text-emerald-400 px-2 py-0.5 rounded font-mono">
                        Ext: +{rfq.config.extensionDurationMinutes}m
                      </span>
                      <span className="text-[10px] bg-slate-800 text-sky-400 px-2 py-0.5 rounded">
                        {rfq.config.triggerType}
                      </span>
                    </div>
                  )}

                  {/* Key Stats Bar */}
                  <div className="mt-4 p-3 bg-slate-950/60 rounded-xl border border-slate-800/80 grid grid-cols-2 gap-3">
                    <div>
                      <span className="text-[10px] font-semibold uppercase text-slate-500 block">
                        Current Lowest Bid (L1)
                      </span>
                      {hasLowest ? (
                        <div>
                          <span className="font-mono text-base font-extrabold text-emerald-400">
                            ${rfq.lowestBid?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </span>
                          <span className="text-[10px] text-slate-400 block truncate" title={rfq.lowestBidder || ''}>
                            by {rfq.lowestBidder}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-500 italic">No bids yet</span>
                      )}
                    </div>

                    <div>
                      <span className="text-[10px] font-semibold uppercase text-slate-500 block">
                        Total Quotes
                      </span>
                      <span className="font-mono text-base font-bold text-white">
                        {rfq.totalBidsCount || 0}
                      </span>
                      <span className="text-[10px] text-slate-400 block">
                        active competing bids
                      </span>
                    </div>
                  </div>

                  {/* Timelines */}
                  <div className="mt-3 space-y-1.5 text-[11px] text-slate-400 font-mono">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1 text-slate-500">
                        <Clock className="w-3 h-3 text-sky-400" />
                        Current Close:
                      </span>
                      <span className="text-slate-300">
                        {new Date(rfq.currentBidCloseTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}{' '}
                        ({new Date(rfq.currentBidCloseTime).toLocaleDateString()})
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1 text-slate-500">
                        <ShieldAlert className="w-3 h-3 text-rose-400" />
                        Forced Close:
                      </span>
                      <span className="text-rose-300/90">
                        {new Date(rfq.forcedBidCloseTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}{' '}
                        ({new Date(rfq.forcedBidCloseTime).toLocaleDateString()})
                      </span>
                    </div>
                  </div>
                </div>

                {/* Bottom View Link */}
                <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-xs text-sky-400 font-semibold group-hover:text-sky-300">
                  <span>Enter Auction Console</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
