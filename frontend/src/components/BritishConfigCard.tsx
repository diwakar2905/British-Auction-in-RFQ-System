import React from 'react';
import { Sliders, CheckCircle2, ShieldCheck, ArrowRight } from 'lucide-react';
import { BritishAuctionConfig } from '../types';

interface Props {
  config?: BritishAuctionConfig;
  isBritishAuction: boolean;
}

export const BritishConfigCard: React.FC<Props> = ({ config, isBritishAuction }) => {
  if (!isBritishAuction || !config) {
    return (
      <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 text-sm text-slate-400">
        Standard bidding enabled. British Auction extension mechanics are not configured for this RFQ.
      </div>
    );
  }

  const getTriggerLabel = (type: string) => {
    switch (type) {
      case 'BID_RECEIVED':
        return {
          title: 'Mode A: Any Bid Received',
          desc: `Any bid received inside the last ${config.triggerWindowMinutes} minutes triggers a +${config.extensionDurationMinutes}m extension.`,
        };
      case 'ANY_RANK_CHANGE':
        return {
          title: 'Mode B: Any Supplier Rank Change',
          desc: `Any shift in supplier leaderboard positions inside the last ${config.triggerWindowMinutes} minutes triggers a +${config.extensionDurationMinutes}m extension.`,
        };
      case 'L1_RANK_CHANGE':
      default:
        return {
          title: 'Mode C: Lowest Bidder (L1) Rank Change',
          desc: `Auction extends ONLY when a new lowest price (L1) emerges inside the last ${config.triggerWindowMinutes} minutes.`,
        };
    }
  };

  const triggerInfo = getTriggerLabel(config.triggerType);

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-sm">
      <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-sky-400" />
          <h3 className="text-sm font-semibold text-white tracking-wide">British Auction Configuration</h3>
        </div>
        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-400 border border-sky-500/20">
          Reverse Dynamic Extensions
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
          <div className="text-[11px] font-semibold uppercase text-slate-400">Trigger Window (X)</div>
          <div className="text-2xl font-bold font-mono text-white mt-0.5">
            {config.triggerWindowMinutes} <span className="text-xs font-normal text-slate-400">mins</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Monitored before end</div>
        </div>

        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
          <div className="text-[11px] font-semibold uppercase text-slate-400">Extension Duration (Y)</div>
          <div className="text-2xl font-bold font-mono text-emerald-400 mt-0.5">
            +{config.extensionDurationMinutes} <span className="text-xs font-normal text-slate-400">mins</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Added upon qualification</div>
        </div>

        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
          <div className="text-[11px] font-semibold uppercase text-slate-400">Trigger Policy</div>
          <div className="text-sm font-bold text-sky-400 mt-1 truncate" title={triggerInfo.title}>
            {config.triggerType}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 truncate">Configured rule</div>
        </div>
      </div>

      <div className="bg-sky-950/20 border border-sky-800/30 rounded-lg p-3.5 flex items-start gap-3">
        <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
        <div className="text-xs text-sky-200">
          <span className="font-semibold text-white">{triggerInfo.title}:</span> {triggerInfo.desc}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-400">
        <ShieldCheck className="w-3.5 h-3.5 text-rose-400 shrink-0" />
        <span>
          <strong className="text-slate-300">Hard Rule:</strong> Extension increments will automatically clamp if candidate close exceeds the Forced Bid Close Time ceiling.
        </span>
      </div>
    </div>
  );
};
