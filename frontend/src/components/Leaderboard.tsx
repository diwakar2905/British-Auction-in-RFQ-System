import React from 'react';
import { Trophy, TrendingDown, Clock } from 'lucide-react';
import { SupplierLeaderboardEntry } from '../types';

interface Props {
  leaderboard: SupplierLeaderboardEntry[];
}

export const Leaderboard: React.FC<Props> = ({ leaderboard }) => {
  if (leaderboard.length === 0) {
    return (
      <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-8 text-center">
        <TrendingDown className="w-10 h-10 text-slate-600 mx-auto mb-3" />
        <h4 className="text-base font-semibold text-slate-300">No Suppliers Participating Yet</h4>
        <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
          Be the first carrier to submit a competitive freight quote and claim the L1 position on the supplier leaderboard!
        </p>
      </div>
    );
  }

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
      <div className="p-4 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4 text-amber-400" />
          <h3 className="text-sm font-semibold text-white tracking-wide">
            Live Supplier Leaderboard (Lowest Bid per Supplier)
          </h3>
        </div>
        <span className="text-xs text-slate-400">
          Competing Suppliers: <strong className="text-white">{leaderboard.length}</strong>
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-950/60 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800">
              <th className="py-3 px-4">Rank</th>
              <th className="py-3 px-4">Carrier / Supplier</th>
              <th className="py-3 px-4 text-center">Bids Placed</th>
              <th className="py-3 px-4 text-right">Freight Charges</th>
              <th className="py-3 px-4 text-right">Origin + Dest</th>
              <th className="py-3 px-4 text-right">Best Quote</th>
              <th className="py-3 px-4 text-center">Transit Time</th>
              <th className="py-3 px-4">Validity</th>
              <th className="py-3 px-4">Best Bid At</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 text-xs">
            {leaderboard.map((entry, idx) => {
              const q = entry.lowestQuote;
              const isL1 = idx === 0;
              const isL2 = idx === 1;
              const isL3 = idx === 2;

              return (
                <tr
                  key={entry.carrierName}
                  className={`transition-colors ${
                    isL1
                      ? 'bg-amber-500/10 hover:bg-amber-500/15 font-medium'
                      : 'hover:bg-slate-800/40'
                  }`}
                >
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center justify-center font-mono font-bold px-2 py-0.5 rounded text-xs ${
                        isL1
                          ? 'bg-amber-400 text-slate-950 shadow-sm shadow-amber-500/20'
                          : isL2
                          ? 'bg-slate-300 text-slate-950'
                          : isL3
                          ? 'bg-amber-700/80 text-white'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {entry.rank}
                    </span>
                  </td>

                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <span className={`font-semibold ${isL1 ? 'text-amber-300' : 'text-slate-200'}`}>
                        {entry.carrierName}
                      </span>
                      {isL1 && (
                        <span className="text-[10px] bg-amber-400/20 text-amber-300 border border-amber-400/40 px-1.5 py-0.2 rounded font-bold uppercase tracking-wider">
                          Lowest Bidder
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 text-center font-mono text-slate-400">
                    <span className="inline-flex items-center justify-center px-2 py-0.5 rounded bg-slate-800/80 text-slate-300 text-[11px]">
                      {entry.totalBidsBySupplier}
                    </span>
                  </td>

                  <td className="py-3.5 px-4 text-right font-mono text-slate-300">
                    ${q.freightCharges.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>

                  <td className="py-3.5 px-4 text-right font-mono text-slate-400">
                    ${(q.originCharges + q.destinationCharges).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    <span className="text-[10px] text-slate-500 block">
                      (${q.originCharges} + ${q.destinationCharges})
                    </span>
                  </td>

                  <td className="py-3.5 px-4 text-right font-mono">
                    <span
                      className={`text-sm font-extrabold ${
                        isL1 ? 'text-emerald-400' : 'text-white'
                      }`}
                    >
                      ${q.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </span>
                  </td>

                  <td className="py-3.5 px-4 text-center whitespace-nowrap font-mono text-slate-300">
                    <span className="inline-flex items-center gap-1 bg-slate-800/80 px-2 py-0.5 rounded text-[11px]">
                      <Clock className="w-3 h-3 text-slate-400" />
                      {q.transitTimeDays} {q.transitTimeDays === 1 ? 'day' : 'days'}
                    </span>
                  </td>

                  <td className="py-3.5 px-4 whitespace-nowrap text-slate-400 font-mono text-[11px]">
                    {new Date(q.validityOfQuote).toLocaleDateString()}
                  </td>

                  <td className="py-3.5 px-4 whitespace-nowrap text-slate-400 font-mono text-[11px]">
                    {new Date(q.submittedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
