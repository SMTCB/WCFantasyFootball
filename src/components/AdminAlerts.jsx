import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const SEEN = 'forza_admin_alerts_seen';
const seen = () => { try { return JSON.parse(localStorage.getItem(SEEN)) ?? []; } catch { return []; } };

// What needs whoever runs the app: a timed job that keeps failing, a new season without prices.
// The database answers nothing to anyone else, so this shows for the app admin only.
export default function AdminAlerts({ userId }) {
  const [alerts, setAlerts] = useState([]);

  useEffect(() => {
    let current = true;
    const load = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const { data } = await supabase.rpc('get_admin_alerts');
      if (current && Array.isArray(data)) setAlerts(data.map(a => a.message).filter(m => !seen().includes(m)));
    };
    load();
    const again = setInterval(load, 30 * 60_000);
    return () => { current = false; clearInterval(again); };
  }, [userId]);

  if (!alerts.length) return null;

  const close = () => {
    try { localStorage.setItem(SEEN, JSON.stringify([...seen(), ...alerts].slice(-50))); } catch { /* private window: it comes back */ }
    setAlerts([]);
  };

  return (
    <section aria-label="App alerts" style={{
      display: 'flex', gap: 12, alignItems: 'flex-start', padding: '10px 16px',
      background: 'var(--crit-soft)', borderBottom: '1px solid var(--rule)', color: 'var(--paper)', fontSize: 'var(--fs-label)',
    }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <strong>Only you see this: the app needs attention</strong>
        <ul style={{ margin: '4px 0 0', paddingLeft: 18, listStyle: 'disc', overflowWrap: 'anywhere' }}>
          {alerts.map(message => <li key={message}>{message}</li>)}
        </ul>
      </div>
      <button className="hit-44" onClick={close} aria-label="Hide these alerts"
        style={{ background: 'transparent', border: 'none', color: 'var(--paper)', cursor: 'pointer', fontSize: 'var(--fs-body)' }}>
        ✕
      </button>
    </section>
  );
}
