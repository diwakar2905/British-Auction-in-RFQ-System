import {
  ActivityLog,
  CreateRFQPayload,
  RankedQuote,
  RFQ,
  SubmitQuotePayload,
  SupplierLeaderboardEntry,
} from './types';

const API_BASE = '/api';

export async function fetchRFQs(): Promise<RFQ[]> {
  const res = await fetch(`${API_BASE}/rfqs`);
  const json = await res.json();
  if (!json.success) throw new Error(json.error || 'Failed to fetch RFQs');
  return json.data;
}

export async function fetchRFQDetails(
  id: string
): Promise<{
  rfq: RFQ;
  leaderboard: SupplierLeaderboardEntry[];
  quotes: RankedQuote[];
  logs: ActivityLog[];
}> {
  const res = await fetch(`${API_BASE}/rfqs/${id}`);
  const json = await res.json();
  if (!json.success) throw new Error(json.error || 'Failed to fetch RFQ details');
  return json.data;
}

export async function createRFQ(payload: CreateRFQPayload): Promise<RFQ> {
  const res = await fetch(`${API_BASE}/rfqs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!json.success) throw new Error(json.error || 'Failed to create RFQ');
  return json.data;
}

export async function submitQuote(
  rfqId: string,
  payload: SubmitQuotePayload
): Promise<{ quote: RankedQuote; extensionResult: any; rfq: RFQ }> {
  const res = await fetch(`${API_BASE}/rfqs/${rfqId}/quotes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!json.success) throw new Error(json.error || 'Failed to submit quote');
  return json.data;
}

export async function simulateTimer(rfqId: string, minutesFromNow: number): Promise<RFQ> {
  const res = await fetch(`${API_BASE}/rfqs/${rfqId}/simulate-timer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ minutesFromNow }),
  });
  const json = await res.json();
  if (!json.success) throw new Error(json.error || 'Failed to adjust timer');
  return json.data;
}

export async function seedDemoData(): Promise<void> {
  const res = await fetch(`${API_BASE}/seed`, { method: 'POST' });
  const json = await res.json();
  if (!json.success) throw new Error(json.error || 'Failed to seed demo data');
}
