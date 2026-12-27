import { HEAD, TX_META } from './look';
import { Ci } from './parts';
import { Btn } from './pieces';
import { timeAgo } from '../../lib/betText';

// What I have, what is on the table, and the last movements.
export default function CoinsCard({ wallet, onHistory }) {
  const amount = n => (wallet ? (n ?? 0).toLocaleString() : '—'); // not read yet, or it could not be
  const balance = amount(wallet?.balance);
  const txs = (wallet?.transactions ?? []).slice(0, 4);
  return (
    <section aria-label="Your coins" style={{ background: 'var(--card)', border: '1px solid var(--rule)', borderRadius: 'var(--radius)', padding: '14px 16px' }}>
      <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>Your coins</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
        <Ci size="lg" />
        <span className="num" style={{ ...HEAD, fontSize: 'var(--fs-heading)', color: 'var(--gold-text)' }}>{balance}</span>
      </div>
      <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginTop: 2 }}>
        <span className="num">{amount(wallet?.escrow)}</span> on the table · <span className="num">{balance}</span> free
      </div>
      {txs.length > 0 && (
        <div style={{ marginTop: 10, borderTop: '1px solid var(--rule)' }}>
          {txs.map((tx, i) => {
            const meta = TX_META[tx.type] ?? { label: tx.type, color: 'var(--mute)' };
            const credit = ['purchase', 'win', 'refund', 'admin'].includes(tx.type);
            return (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid var(--rule)', fontSize: 'var(--fs-label)' }}>
                <span style={{ color: 'var(--text2)' }}>{meta.label} <span style={{ color: 'var(--mute)' }}>· {timeAgo(tx.created_at)}</span></span>
                <span className="num" style={{ fontWeight: 700, color: credit ? 'var(--pos)' : 'var(--neg)' }}>{credit ? '+' : '−'}{Math.abs(tx.amount)}</span>
              </div>
            );
          })}
        </div>
      )}
      <div style={{ marginTop: 6 }}><Btn kind="link" small onClick={onHistory}>History →</Btn></div>
    </section>
  );
}
