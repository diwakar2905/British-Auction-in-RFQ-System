import React, { useEffect, useState } from 'react';
import { RFQ } from './types';
import { fetchRFQs } from './api';
import { getSocket } from './socket';
import { Navbar } from './components/Navbar';
import { RFQListPage } from './pages/RFQListPage';
import { RFQDetailPage } from './pages/RFQDetailPage';
import { RFQCreatePage } from './pages/RFQCreatePage';
import { DocsViewPage } from './pages/DocsViewPage';

export const App: React.FC = () => {
  const [rfqs, setRfqs] = useState<RFQ[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentTab, setCurrentTab] = useState<'list' | 'create' | 'details' | 'docs'>('list');
  const [selectedRfqId, setSelectedRfqId] = useState<string | null>(null);

  const loadRFQs = async () => {
    try {
      setLoading(true);
      const data = await fetchRFQs();
      setRfqs(data);
    } catch (err) {
      console.error('Failed to load RFQs:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRFQs();

    // Socket.io listener for real-time list updates
    const socket = getSocket();
    socket.on('rfq_list_updated', () => {
      loadRFQs();
    });

    return () => {
      socket.off('rfq_list_updated');
    };
  }, []);

  const handleSelectRFQ = (id: string) => {
    setSelectedRfqId(id);
    setCurrentTab('details');
  };

  const handleCreated = (newId: string) => {
    loadRFQs();
    setSelectedRfqId(newId);
    setCurrentTab('details');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100">
      <Navbar
        currentTab={currentTab}
        onNavigate={(tab) => {
          setCurrentTab(tab);
          if (tab === 'list') setSelectedRfqId(null);
        }}
        onRefresh={loadRFQs}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {currentTab === 'list' && (
          <RFQListPage
            rfqs={rfqs}
            loading={loading}
            onSelectRFQ={handleSelectRFQ}
            onCreateClick={() => setCurrentTab('create')}
            onRefresh={loadRFQs}
          />
        )}

        {currentTab === 'details' && selectedRfqId && (
          <RFQDetailPage
            rfqId={selectedRfqId}
            onBack={() => {
              setCurrentTab('list');
              setSelectedRfqId(null);
              loadRFQs();
            }}
          />
        )}

        {currentTab === 'create' && (
          <RFQCreatePage
            onBack={() => setCurrentTab('list')}
            onCreated={handleCreated}
          />
        )}

        {currentTab === 'docs' && (
          <DocsViewPage onBack={() => setCurrentTab('list')} />
        )}
      </main>

      <footer className="border-t border-slate-900 bg-slate-950 py-6 text-center text-xs text-slate-500">
        <p>British Auction in RFQ System &bull; GoComet Assessment Solution &bull; Fullstack TypeScript & React</p>
      </footer>
    </div>
  );
};
