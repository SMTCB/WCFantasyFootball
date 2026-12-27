// "Weekly digest", opened from a Clubhouse: my team in the rounds being played, and what happened
// in all my leagues in the last seven days.
import { useAuth } from '../hooks/useAuth';
import { useDigest } from '../hooks/useDigest';
import { Icon } from '../components/UiIcons';
import EmptyState from '../components/ui/EmptyState';
import ErrorState from '../components/ui/ErrorState';
import DigestFeed from '../components/digest/DigestFeed';
import RoundCard from '../components/digest/RoundCard';
import { DISPLAY, rule, small } from '../components/digest/look';

export default function RecapScreen() {
  const { user } = useAuth();
  const { status, items, rounds, retry } = useDigest(user?.id);
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase();

  return (
    <div style={{ background: 'var(--bg)', minHeight: '100%', paddingBottom: 32 }}>
      <div style={{ padding: '16px 20px 14px', borderBottom: rule }}>
        <div style={{ ...small, letterSpacing: '.2em', marginBottom: 4 }}>{today} · ALL LEAGUES</div>
        <h1 style={{ margin: 0, fontFamily: DISPLAY, fontSize: 'var(--fs-title)', fontWeight: 400, letterSpacing: '-0.01em', color: 'var(--paper)' }}>MY DIGEST</h1>
      </div>
      {rounds.map(card => <RoundCard key={card.id} card={card} />)}
      {status === 'loading' && <div role="status" style={{ ...small, textAlign: 'center', padding: 48, letterSpacing: '.2em' }}>LOADING…</div>}
      {status === 'failed' && <ErrorState title="Could not load the digest" onRetry={retry} />}
      {status === 'ready' && !items.length && <EmptyState icon={<Icon name="clipboard" />} title="All quiet" body="No activity in your leagues in the last 7 days." />}
      <DigestFeed items={items} />
    </div>
  );
}
