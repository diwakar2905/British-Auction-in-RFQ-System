import React, { useEffect, useState } from 'react';
import { Clock, ShieldAlert, Zap } from 'lucide-react';
import { BritishAuctionConfig, RFQ } from '../types';

interface Props {
  rfq: RFQ;
  config?: BritishAuctionConfig;
}

export const CountdownTimer: React.FC<Props> = ({ rfq, config }) => {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const closeMs = new Date(rfq.currentBidCloseTime).getTime();
  const forcedCloseMs = new Date(rfq.forcedBidCloseTime).getTime();
  const startMs = new Date(rfq.bidStartTime).getTime();

  const isUpcoming = now < startMs;
  const isExpired = now >= closeMs;
  const isForceExpired = now >= forcedCloseMs;

  const diffClose = Math.max(0, closeMs - now);
  const diffForced = Math.max(0, forcedCloseMs - now);

  const formatDuration = (ms: number) => {
    if (ms <= 0) return '00:00:00';
    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    const pad = (n: number) => n.toString().padStart(2, '0');
    if (hours > 24) {
      const days = Math.floor(hours / 24);
      return `${days}d ${pad(hours % 24)}h ${pad(minutes)}m`;
    }
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  };

  // Check if inside Trigger Window X
  const triggerWindowMs = (config?.triggerWindowMinutes || 0) * 60 * 1000;
  const isInsideTriggerWindow =
    !isExpired &&
    !isUpcoming &&
    triggerWindowMs > 0 &&
    diffClose <= triggerWindowMs;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* Current Bid Close Timer */}
      <div
        className={`relative overflow-hidden rounded-xl p-5 border transition-all ${
          isInsideTriggerWindow
            ? 'bg-amber-950/30 border-amber-500/60 shadow-[0_0_20px_rgba(245,158,11,0.15)] ring-1 ring-amber-500/40'
            : isExpired
            ? 'bg-slate-900/60 border-slate-800'
            : 'bg-slate-900/80 border-slate-800'
        }`}
      >
        {isInsideTriggerWindow && (
          <div className="absolute top-0 right-0 bg-gradient-to-l from-amber-500 to-orange-500 text-slate-950 text-[10px] font-bold uppercase tracking-wider px-3 py-0.5 rounded-bl-lg flex items-center gap-1 shadow-sm">
            <Zap className="w-3 h-3 fill-slate-950" />
            Trigger Window Active (Last {config?.triggerWindowMinutes}m)
          </div>
        )}

        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
          <Clock className={`w-4 h-4 ${isInsideTriggerWindow ? 'text-amber-400 animate-pulse' : 'text-sky-400'}`} />
          <span>Current Bid Deadline</span>
        </div>

        <div className="flex items-baseline gap-3 my-1">
          <div
            className={`font-mono text-3xl md:text-4xl font-extrabold tracking-tight ${
              isExpired
                ? 'text-slate-500'
                : isInsideTriggerWindow
                ? 'text-amber-400'
                : 'text-white'
            }`}
          >
            {isUpcoming ? 'Starts Soon' : formatDuration(diffClose)}
          </div>
          <span className="text-xs text-slate-400 font-mono">
            {isExpired ? 'Bidding Concluded' : 'remaining'}
          </span>
        </div>

        <div className="text-xs text-slate-400 mt-2 flex items-center justify-between border-t border-slate-800/80 pt-2">
          <span>Closes at:</span>
          <span className="font-mono text-slate-300">
            {new Date(rfq.currentBidCloseTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}{' '}
            ({new Date(rfq.currentBidCloseTime).toLocaleDateString()})
          </span>
        </div>
      </div>

      {/* Forced Bid Close Ceiling */}
      <div className="rounded-xl p-5 border bg-slate-900/80 border-slate-800 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
            <ShieldAlert className="w-4 h-4 text-rose-400" />
            <span>Absolute Forced Close Ceiling</span>
          </div>

          <div className="flex items-baseline gap-3 my-1">
            <div
              className={`font-mono text-3xl md:text-4xl font-extrabold tracking-tight ${
                isForceExpired ? 'text-rose-500' : 'text-slate-200'
              }`}
            >
              {formatDuration(diffForced)}
            </div>
            <span className="text-xs text-slate-400 font-mono">hard stop</span>
          </div>
        </div>

        <div className="text-xs text-slate-400 mt-2 flex items-center justify-between border-t border-slate-800/80 pt-2">
          <span className="text-rose-400/90 font-medium">Extensions clamped at:</span>
          <span className="font-mono text-slate-300">
            {new Date(rfq.forcedBidCloseTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}{' '}
            ({new Date(rfq.forcedBidCloseTime).toLocaleDateString()})
          </span>
        </div>
      </div>
    </div>
  );
};
