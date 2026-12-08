import { useEffect, useState } from 'react';

type SiteStats = {
  totalVisitors: number;
  currentVersion: string;
};

const statsUrl = '/api/v1/site-stats';
const visitorStorageKey = 'vanshavali:visitor-id';
const visitorIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const visitorCountFormat = new Intl.NumberFormat();

function getVisitorId(): string | null {
  try {
    const savedId = window.localStorage.getItem(visitorStorageKey);
    if (savedId && visitorIdPattern.test(savedId)) return savedId;

    const visitorId = window.crypto.randomUUID();
    window.localStorage.setItem(visitorStorageKey, visitorId);
    return visitorId;
  } catch {
    return null;
  }
}

async function requestStats(signal: AbortSignal, visitorId?: string): Promise<SiteStats> {
  const visitOptions = visitorId ? {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorId }),
  } : {};

  const response = await fetch(statsUrl, {
    cache: 'no-store',
    credentials: 'omit',
    signal,
    ...visitOptions,
  });
  if (!response.ok) throw new Error('Site statistics are unavailable.');

  const stats: Partial<SiteStats> | null = await response.json();
  if (typeof stats?.totalVisitors !== 'number' || !Number.isSafeInteger(stats.totalVisitors) ||
      stats.totalVisitors < 0 || typeof stats.currentVersion !== 'string' || !stats.currentVersion.trim()) {
    throw new Error('Invalid site statistics.');
  }
  return { totalVisitors: stats.totalVisitors, currentVersion: stats.currentVersion };
}

async function loadStats(signal: AbortSignal): Promise<SiteStats> {
  const visitorId = getVisitorId();
  if (visitorId) {
    try {
      return await requestStats(signal, visitorId);
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  return requestStats(signal);
}

export function FooterSiteStats() {
  const [stats, setStats] = useState<SiteStats | null>();

  useEffect(() => {
    const controller = new AbortController();
    void loadStats(controller.signal).then(
      (result) => { if (!controller.signal.aborted) setStats(result); },
      () => { if (!controller.signal.aborted) setStats(null); },
    );
    return () => controller.abort();
  }, []);

  const placeholder = stats === undefined ? '—' : 'Unavailable';

  return (
    <dl className="footer-stats" aria-live="polite" aria-busy={stats === undefined}>
      <div>
        <dt>Total visitors</dt>
        <dd>{stats ? visitorCountFormat.format(stats.totalVisitors) : placeholder}</dd>
      </div>
      <div>
        <dt>Current version</dt>
        <dd>{stats ? `v${stats.currentVersion.replace(/^v/i, '')}` : placeholder}</dd>
      </div>
    </dl>
  );
}
