import React from 'react';
import { History, Clock, ArrowUpRight, ShieldAlert, CheckCircle, Info } from 'lucide-react';
import { ActivityLog } from '../types';

interface Props {
  logs: ActivityLog[];
}

export const ActivityLogView: React.FC<Props> = ({ logs }) => {
  if (logs.length === 0) {
    return (
      <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-6 text-center text-xs text-slate-500">
        No auction activity recorded yet.
      </div>
    );
  }

  const getEventBadge = (eventType: string) => {
    switch (eventType) {
      case 'TIME_EXTENSION':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">
            <Clock className="w-3 h-3" />
            Time Extended
          </span>
        );
      case 'BID_SUBMISSION':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-sky-500/15 text-sky-400 border border-sky-500/30">
            <ArrowUpRight className="w-3 h-3" />
            Bid Submitted
          </span>
        );
      case 'FORCED_CLOSE':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-400 border border-rose-500/30">
            <ShieldAlert className="w-3 h-3" />
            Forced Close
          </span>
        );
      case 'AUCTION_CLOSED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-slate-500/15 text-slate-400 border border-slate-500/30">
            <CheckCircle className="w-3 h-3" />
            Auction Concluded
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-400">
            <Info className="w-3 h-3" />
            System Event
          </span>
        );
    }
  };

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
      <div className="p-4 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-sky-400" />
          <h3 className="text-sm font-semibold text-white tracking-wide">
            Audit Trail & Activity Log
          </h3>
        </div>
        <span className="text-xs text-slate-400">
          Total Events: <strong className="text-white">{logs.length}</strong>
        </span>
      </div>

      <div className="divide-y divide-slate-800/60 max-h-[460px] overflow-y-auto">
        {logs.map((log) => {
          const isExtension = log.eventType === 'TIME_EXTENSION';
          const isForced = log.eventType === 'FORCED_CLOSE';

          return (
            <div
              key={log.id}
              className={`p-4 transition-colors ${
                isExtension
                  ? 'bg-amber-950/20 hover:bg-amber-950/30 border-l-2 border-l-amber-500'
                  : isForced
                  ? 'bg-rose-950/20 hover:bg-rose-950/30 border-l-2 border-l-rose-500'
                  : 'hover:bg-slate-850'
              }`}
            >
              <div className="flex items-center justify-between gap-3 mb-1.5">
                <div className="flex items-center gap-2">
                  {getEventBadge(log.eventType)}
                </div>
                <span className="text-[11px] font-mono text-slate-500">
                  {new Date(log.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}{' '}
                  <span className="hidden sm:inline">({new Date(log.createdAt).toLocaleDateString()})</span>
                </span>
              </div>

              <div className="text-xs text-slate-200 mt-1 font-medium leading-relaxed">
                {log.reason}
              </div>

              {/* Show old close -> new close when time extension occurred */}
              {log.oldCloseTime && log.newCloseTime && (
                <div className="mt-2 text-[11px] font-mono bg-slate-950/60 border border-slate-800 rounded px-2.5 py-1.5 flex items-center justify-between text-slate-400">
                  <span>
                    Old Close:{' '}
                    <span className="text-slate-300">
                      {new Date(log.oldCloseTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </span>
                  </span>
                  <span className="text-amber-400 font-bold">&rarr;</span>
                  <span>
                    New Extended Close:{' '}
                    <span className="text-emerald-400 font-bold">
                      {new Date(log.newCloseTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </span>
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
