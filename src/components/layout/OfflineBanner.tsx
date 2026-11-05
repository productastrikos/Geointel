import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function OfflineBanner() {
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (online) return null;

  return (
    <div role="status" style={{
      display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'center',
      background: 'var(--app-danger)', color: '#fff', fontSize: 12, fontWeight: 600,
      padding: '6px 12px',
    }}>
      <WifiOff size={14} /> You&rsquo;re offline — live updates and actions are paused until the connection returns.
    </div>
  );
}
