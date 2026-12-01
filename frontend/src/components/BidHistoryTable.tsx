import React from 'react';
import { FileSpreadsheet, Clock } from 'lucide-react';
import { RankedQuote } from '../types';

interface Props {
  quotes: RankedQuote[];
}

export const BidHistoryTable: React.FC<Props> = ({ quotes }) => {
  if (quotes.length === 0) {
    return null;
  }

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
      <div className="p-4 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4 text-sky-400" />
          <h3 className="text-sm font-semibold text-white tracking-wide">
            Historical Bid Submissions
          </h3>
        </div>
        <span className="text-xs text-slate-400">
          Total Submissions: <strong className="text-white">{quotes.length}</strong>
        </span>
      </div>

      <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-950/60 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800 sticky top-0">
              <th className="py-3 px-4">Submitted At</th>
              <th className="py-3 px-4">Carrier / Supplier</th>
              <th className="py-3 px-4 text-right">Freight</th>
              <th className="py-3 px-4 text-right">Origin</th>
              <th className="py-3 px-4 text-right">Destination</th>
              <th className="py-3 px-4 text-right">Total Quote</th>
              <th className="py-3 px-4 text-center">Transit</th>
              <th className="py-3 px-4">Validity</th>
              <th className="py-3 px-4 text-center">Rank at Bid</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 text-xs">
            {quotes.map((q) => (
              <tr key={q.id} className="hover:bg-slate-800/40 transition-colors">
                <td className="py-3 px-4 whitespace-nowrap text-slate-400 font-mono text-[11px]">
                  {new Date(q.submittedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </td>

                <td className="py-3 px-4 whitespace-nowrap font-semibold text-slate-200">
                  {q.carrierName}
                </td>

                <td className="py-3 px-4 text-right font-mono text-slate-300">
                  ${q.freightCharges.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </td>

                <td className="py-3 px-4 text-right font-mono text-slate-400">
                  ${q.originCharges.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </td>

                <td className="py-3 px-4 text-right font-mono text-slate-400">
                  ${q.destinationCharges.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </td>

                <td className="py-3 px-4 text-right font-mono font-bold text-white">
                  ${q.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </td>

                <td className="py-3 px-4 text-center whitespace-nowrap font-mono text-slate-300">
                  <span className="inline-flex items-center gap-1 bg-slate-800/80 px-2 py-0.5 rounded text-[11px]">
                    <Clock className="w-3 h-3 text-slate-400" />
                    {q.transitTimeDays}d
                  </span>
                </td>

                <td className="py-3 px-4 whitespace-nowrap text-slate-400 font-mono text-[11px]">
                  {new Date(q.validityOfQuote).toLocaleDateString()}
                </td>

                <td className="py-3 px-4 text-center whitespace-nowrap">
                  <span className="inline-flex items-center justify-center font-mono font-bold px-2 py-0.5 rounded text-[11px] bg-slate-800 text-slate-300">
                    {q.rankAtSubmission}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
