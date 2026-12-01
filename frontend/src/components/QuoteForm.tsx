import React, { useState } from 'react';
import { Send, DollarSign, Clock, Calendar, Truck, AlertCircle, CheckCircle2, Sparkles } from 'lucide-react';
import { RFQ, SubmitQuotePayload } from '../types';
import { submitQuote } from '../api';

interface Props {
  rfq: RFQ;
  onQuoteSubmitted?: (result: any) => void;
}

const CARRIER_PRESETS = [
  'Maersk Line',
  'MSC Mediterranean',
  'CMA CGM Logistics',
  'Hapag-Lloyd Ocean',
  'ONE Network Express',
  'Kuehne+Nagel',
  'DB Schenker',
  'Apex International',
];

export const QuoteForm: React.FC<Props> = ({ rfq, onQuoteSubmitted }) => {
  const [carrierName, setCarrierName] = useState('');
  const [freightCharges, setFreightCharges] = useState<number | ''>(1200);
  const [originCharges, setOriginCharges] = useState<number | ''>(200);
  const [destinationCharges, setDestinationCharges] = useState<number | ''>(150);
  const [transitTimeDays, setTransitTimeDays] = useState<number | ''>(18);
  const [validityOfQuote, setValidityOfQuote] = useState(
    new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0]
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [lastExtensionInfo, setLastExtensionInfo] = useState<{
    shouldExtend: boolean;
    reason: string;
    newCloseTime: string;
  } | null>(null);

  const freight = Number(freightCharges) || 0;
  const origin = Number(originCharges) || 0;
  const dest = Number(destinationCharges) || 0;
  const totalAmount = freight + origin + dest;

  const isClosed = rfq.status === 'CLOSED' || rfq.status === 'FORCE_CLOSED';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isClosed) return;

    if (!carrierName.trim()) {
      setError('Carrier Name is required');
      return;
    }
    if (totalAmount <= 0) {
      setError('Total quote amount must be greater than $0');
      return;
    }
    if (!transitTimeDays || transitTimeDays <= 0) {
      setError('Transit time must be at least 1 day');
      return;
    }

    try {
      setLoading(true);
      setError(null);
      setSuccessMessage(null);
      setLastExtensionInfo(null);

      const payload: SubmitQuotePayload = {
        carrierName: carrierName.trim(),
        freightCharges: freight,
        originCharges: origin,
        destinationCharges: dest,
        transitTimeDays: Number(transitTimeDays),
        validityOfQuote,
      };

      const res = await submitQuote(rfq.id, payload);

      setSuccessMessage(`Quote of $${totalAmount.toLocaleString()} submitted successfully!`);
      if (res.extensionResult && res.extensionResult.shouldExtend) {
        setLastExtensionInfo({
          shouldExtend: true,
          reason: res.extensionResult.reason,
          newCloseTime: res.extensionResult.newCloseTime,
        });
      }

      if (onQuoteSubmitted) {
        onQuoteSubmitted(res);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to submit quote');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-sm">
      <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <Truck className="w-4 h-4 text-emerald-400" />
          <h3 className="text-sm font-semibold text-white tracking-wide">
            Supplier Quote Submission Form
          </h3>
        </div>
        <span className="text-xs text-slate-400">Competitive Reverse Bid</span>
      </div>

      {isClosed ? (
        <div className="p-4 bg-slate-950/60 border border-slate-800 rounded-lg text-center">
          <AlertCircle className="w-6 h-6 text-slate-500 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-400">Bidding is Closed for this RFQ</p>
          <p className="text-xs text-slate-500 mt-1">No further quotes can be submitted.</p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-lg text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {lastExtensionInfo && (
            <div className="p-3.5 bg-gradient-to-r from-amber-500/20 to-orange-500/20 border border-amber-500/40 rounded-lg text-amber-200 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-amber-300 text-sm mb-1">
                <Sparkles className="w-4 h-4 text-amber-400" />
                British Auction Extension Triggered!
              </div>
              <p className="text-slate-200 font-medium">{lastExtensionInfo.reason}</p>
            </div>
          )}

          {successMessage && !lastExtensionInfo && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-emerald-400 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Carrier Name */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Carrier / Supplier Name
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Evergreen Marine, DHL Global"
              value={carrierName}
              onChange={(e) => setCarrierName(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
            />
            {/* Quick Presets */}
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              <span className="text-[10px] text-slate-500 self-center">Presets:</span>
              {CARRIER_PRESETS.slice(0, 4).map((preset) => (
                <button
                  type="button"
                  key={preset}
                  onClick={() => setCarrierName(preset)}
                  className="text-[10px] bg-slate-800/80 hover:bg-slate-700 text-slate-300 px-2 py-0.5 rounded transition-colors"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Charge Breakdown (Freight, Origin, Destination) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-400 mb-1">
                Freight Charges ($)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-slate-500 text-xs">$</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={freightCharges}
                  onChange={(e) => setFreightCharges(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-7 pr-3 py-2 text-sm text-white focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-400 mb-1">
                Origin Charges ($)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-slate-500 text-xs">$</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={originCharges}
                  onChange={(e) => setOriginCharges(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-7 pr-3 py-2 text-sm text-white focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-400 mb-1">
                Destination Charges ($)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-slate-500 text-xs">$</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={destinationCharges}
                  onChange={(e) => setDestinationCharges(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-7 pr-3 py-2 text-sm text-white focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>
          </div>

          {/* Calculated Total Bar */}
          <div className="bg-slate-950/80 border border-slate-800 rounded-lg p-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400">Total Calculated Quote:</span>
            <div className="text-right">
              <span className="font-mono text-xl font-extrabold text-emerald-400">
                ${totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
              <span className="text-[10px] text-slate-500 block">
                (${freight} + ${origin} + ${dest})
              </span>
            </div>
          </div>

          {/* Transit Time & Validity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-400 mb-1">
                Transit Time (Days)
              </label>
              <div className="relative">
                <Clock className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
                <input
                  type="number"
                  min="1"
                  required
                  value={transitTimeDays}
                  onChange={(e) => setTransitTimeDays(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-2 text-sm text-white focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-400 mb-1">
                Quote Validity Date
              </label>
              <div className="relative">
                <Calendar className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
                <input
                  type="date"
                  required
                  value={validityOfQuote}
                  onChange={(e) => setValidityOfQuote(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-2 text-sm text-white focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-semibold py-2.5 px-4 rounded-lg flex items-center justify-center gap-2 transition-all shadow-md shadow-emerald-950/40 disabled:opacity-50"
          >
            {loading ? (
              <span className="inline-block animate-spin">&#8635;</span>
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>Submit Official Quote</span>
          </button>
        </form>
      )}
    </div>
  );
};
