import React, { useState } from 'react';
import { ArrowLeft, PlusCircle, Calendar, Clock, AlertCircle, ShieldAlert, Sparkles, Check } from 'lucide-react';
import { CreateRFQPayload, TriggerType } from '../types';
import { createRFQ } from '../api';

interface Props {
  onBack: () => void;
  onCreated: (newRfqId: string) => void;
}

export const RFQCreatePage: React.FC<Props> = ({ onBack, onCreated }) => {
  const now = new Date();
  const formatDateTimeLocal = (d: Date) => {
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const initialStart = formatDateTimeLocal(now);
  const initialClose = formatDateTimeLocal(new Date(now.getTime() + 60 * 60 * 1000)); // +1 hour
  const initialForced = formatDateTimeLocal(new Date(now.getTime() + 90 * 60 * 1000)); // +1.5 hour
  const initialPickup = formatDateTimeLocal(new Date(now.getTime() + 7 * 86400000)).split('T')[0];

  const [name, setName] = useState('');
  const [referenceId, setReferenceId] = useState(`RFQ-${Date.now().toString(36).toUpperCase()}`);
  const [pickupServiceDate, setPickupServiceDate] = useState(initialPickup);
  const [bidStartTime, setBidStartTime] = useState(initialStart);
  const [bidCloseTime, setBidCloseTime] = useState(initialClose);
  const [forcedBidCloseTime, setForcedBidCloseTime] = useState(initialForced);

  const [isBritishAuction, setIsBritishAuction] = useState(true);
  const [triggerWindowMinutes, setTriggerWindowMinutes] = useState(10);
  const [extensionDurationMinutes, setExtensionDurationMinutes] = useState(5);
  const [triggerType, setTriggerType] = useState<TriggerType>('L1_RANK_CHANGE');

  const [loading, setLoading] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    // Validation Rules (Section 7)
    const start = new Date(bidStartTime).getTime();
    const close = new Date(bidCloseTime).getTime();
    const forced = new Date(forcedBidCloseTime).getTime();

    if (close <= start) {
      setValidationError('Bid Close Date & Time must be strictly later than Bid Start Date & Time');
      return;
    }

    if (forced <= close) {
      setValidationError('Validation Rule 7: Forced Bid Close Time must always be GREATER than Bid Close Time');
      return;
    }

    if (isBritishAuction) {
      if (triggerWindowMinutes <= 0) {
        setValidationError('Trigger Window (X) must be greater than 0 minutes');
        return;
      }
      if (extensionDurationMinutes <= 0) {
        setValidationError('Extension Duration (Y) must be greater than 0 minutes');
        return;
      }
    }

    try {
      setLoading(true);
      const payload: CreateRFQPayload = {
        name: name.trim(),
        referenceId: referenceId.trim(),
        pickupServiceDate,
        bidStartTime: new Date(bidStartTime).toISOString(),
        bidCloseTime: new Date(bidCloseTime).toISOString(),
        forcedBidCloseTime: new Date(forcedBidCloseTime).toISOString(),
        isBritishAuction,
        config: isBritishAuction
          ? {
              triggerWindowMinutes,
              extensionDurationMinutes,
              triggerType,
            }
          : undefined,
      };

      const created = await createRFQ(payload);
      onCreated(created.id);
    } catch (err: any) {
      setValidationError(err.message || 'Failed to create RFQ');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Back button */}
      <button
        onClick={onBack}
        className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors group"
      >
        <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
        <span>Back to All Auctions</span>
      </button>

      {/* Main Form Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="mb-6 pb-4 border-b border-slate-800">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-500/10 text-sky-400 text-xs font-semibold mb-2 border border-sky-500/20">
            <PlusCircle className="w-3.5 h-3.5" />
            Create Request for Quotation
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">
            Create RFQ with British Auction
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Configure bidding timelines, trigger monitoring windows, and extension parameters.
          </p>
        </div>

        {validationError && (
          <div className="mb-6 p-4 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400 text-xs flex items-center gap-3">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span className="font-medium">{validationError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Section: Basic RFQ Details */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
              1. Basic Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  RFQ Name / Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Ocean FCL Freight: JNPT Mumbai to Port of Hamburg"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Reference ID *
                </label>
                <input
                  type="text"
                  required
                  value={referenceId}
                  onChange={(e) => setReferenceId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-sky-500"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Pickup / Service Date *
                </label>
                <input
                  type="date"
                  required
                  value={pickupServiceDate}
                  onChange={(e) => setPickupServiceDate(e.target.value)}
                  className="w-full sm:w-64 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>
          </div>

          {/* Section: Bidding Timelines & Forced Close Rule */}
          <div className="pt-4 border-t border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                2. Bidding Timeline & Forced Close Rules
              </h3>
              <span className="text-[11px] text-amber-400 font-medium">Rule 7 Validation Active</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Bid Start Date & Time *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={bidStartTime}
                  onChange={(e) => setBidStartTime(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Bid Close Date & Time *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={bidCloseTime}
                  onChange={(e) => setBidCloseTime(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-sky-500"
                />
                <span className="text-[10px] text-slate-500 block mt-1">Initial deadline</span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-rose-300 mb-1">
                  Forced Bid Close Date & Time *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={forcedBidCloseTime}
                  onChange={(e) => setForcedBidCloseTime(e.target.value)}
                  className="w-full bg-slate-950 border border-rose-500/50 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-rose-500"
                />
                <span className="text-[10px] text-rose-400/80 block mt-1">Must be &gt; Bid Close Time</span>
              </div>
            </div>
          </div>

          {/* Section: British Auction Configuration */}
          <div className="pt-4 border-t border-slate-800">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                  3. British Auction Configuration Options
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Controls when and how the auction automatically extends.
                </p>
              </div>

              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={isBritishAuction}
                  onChange={(e) => setIsBritishAuction(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sky-600"></div>
              </label>
            </div>

            {isBritishAuction && (
              <div className="space-y-4 bg-slate-950/60 p-4 rounded-xl border border-slate-800">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Trigger Window X */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      6.1 Trigger Window (X Minutes)
                    </label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={triggerWindowMinutes}
                      onChange={(e) => setTriggerWindowMinutes(Number(e.target.value))}
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-sky-500"
                    />
                    <span className="text-[11px] text-slate-500 mt-1 block">
                      Monitors activity in the final {triggerWindowMinutes} minutes before close
                    </span>
                  </div>

                  {/* Extension Duration Y */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      6.2 Extension Duration (Y Minutes)
                    </label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={extensionDurationMinutes}
                      onChange={(e) => setExtensionDurationMinutes(Number(e.target.value))}
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-sky-500"
                    />
                    <span className="text-[11px] text-emerald-400 mt-1 block">
                      Adds +{extensionDurationMinutes} extra minutes whenever triggered
                    </span>
                  </div>
                </div>

                {/* Extension Triggers 6.3 */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-2">
                    6.3 Extension Trigger Policy
                  </label>
                  <div className="space-y-2">
                    {[
                      {
                        type: 'BID_RECEIVED' as TriggerType,
                        title: 'a) Bid Received in Last X Minutes',
                        desc: 'If ANY supplier submits a new bid during the trigger window, the auction automatically extends.',
                      },
                      {
                        type: 'ANY_RANK_CHANGE' as TriggerType,
                        title: 'b) Any Supplier Rank Change in Last X Minutes',
                        desc: 'If ANY change in supplier rankings occurs during the trigger window, the auction extends.',
                      },
                      {
                        type: 'L1_RANK_CHANGE' as TriggerType,
                        title: 'c) Lowest Bidder (L1) Rank Change in Last X Minutes',
                        desc: 'The auction extends ONLY when the lowest-priced supplier (L1) changes.',
                      },
                    ].map((opt) => (
                      <label
                        key={opt.type}
                        className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-all ${
                          triggerType === opt.type
                            ? 'bg-sky-950/30 border-sky-500/50 text-white'
                            : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name="triggerType"
                          value={opt.type}
                          checked={triggerType === opt.type}
                          onChange={() => setTriggerType(opt.type)}
                          className="mt-1 text-sky-600 focus:ring-sky-500"
                        />
                        <div>
                          <div className="text-xs font-bold text-slate-200">{opt.title}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">{opt.desc}</div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onBack}
              className="px-4 py-2.5 rounded-lg text-xs font-semibold text-slate-400 hover:text-white transition-colors"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition-all shadow-md shadow-sky-950/40 disabled:opacity-50"
            >
              {loading ? 'Creating RFQ...' : 'Publish British Auction RFQ'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
