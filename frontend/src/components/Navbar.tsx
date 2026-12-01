import React from 'react';
import { Gavel, PlusCircle, RefreshCw, Layers, ShieldCheck, Activity } from 'lucide-react';
import { seedDemoData } from '../api';

interface Props {
  currentTab: 'list' | 'create' | 'details' | 'docs';
  onNavigate: (tab: 'list' | 'create' | 'docs') => void;
  onRefresh?: () => void;
}

export const Navbar: React.FC<Props> = ({ currentTab, onNavigate, onRefresh }) => {
  const [seeding, setSeeding] = React.useState(false);

  const handleSeed = async () => {
    try {
      setSeeding(true);
      await seedDemoData();
      if (onRefresh) onRefresh();
      onNavigate('list');
    } catch (err) {
      console.error(err);
    } finally {
      setSeeding(false);
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-slate-900/95 backdrop-blur border-b border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        {/* Brand */}
        <div
          onClick={() => onNavigate('list')}
          className="flex items-center gap-3 cursor-pointer group"
        >
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-sky-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-sky-950/40 group-hover:scale-105 transition-transform">
            <Gavel className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-base tracking-tight text-white">
                GoComet <span className="text-sky-400">British Auction</span>
              </span>
              <span className="text-[10px] bg-sky-500/10 text-sky-400 border border-sky-500/30 px-1.5 py-0.5 rounded font-mono font-bold">
                RFQ v1.0
              </span>
            </div>
            <p className="text-[11px] text-slate-400">Dynamic Extension Reverse Procurement</p>
          </div>
        </div>

        {/* Navigation & Actions */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => onNavigate('list')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              currentTab === 'list'
                ? 'bg-slate-800 text-white border border-slate-700'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            All Auctions
          </button>

          <button
            onClick={() => onNavigate('create')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              currentTab === 'create'
                ? 'bg-sky-600 text-white'
                : 'bg-sky-600/15 text-sky-400 hover:bg-sky-600/25 border border-sky-500/30'
            }`}
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Create RFQ</span>
          </button>

          <button
            onClick={() => onNavigate('docs')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              currentTab === 'docs'
                ? 'bg-slate-800 text-white border border-slate-700'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">HLD & Schema</span>
          </button>

          <button
            onClick={handleSeed}
            disabled={seeding}
            title="Seed sample British Auction RFQs with live trigger windows"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${seeding ? 'animate-spin' : ''}`} />
            <span className="hidden md:inline">Reset / Seed Demo</span>
          </button>

          <div className="hidden lg:flex items-center gap-1.5 pl-3 border-l border-slate-800 text-[11px] text-emerald-400 font-mono">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            <span>WebSocket Live</span>
          </div>
        </div>
      </div>
    </header>
  );
};
