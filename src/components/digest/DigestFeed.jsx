import { timeAgo } from '../../lib/betText';
import { BODY, rule, small } from './look';

function dayLabel(iso) {
  const day = new Date(iso);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (day.toDateString() === new Date().toDateString()) return 'TODAY';
  if (day.toDateString() === yesterday.toDateString()) return 'YESTERDAY';
  return day.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' }).toUpperCase();
}

function Item({ item }) {
  const tag = { ...small, fontWeight: 800, letterSpacing: '.12em', padding: '3px 7px' };
  return (
    <div style={{ padding: '12px 20px', borderBottom: rule }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 7 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ ...tag, border: `1px solid ${item.color}`, color: item.color, flexShrink: 0 }}>{item.badge}</span>
          <span style={small}>{timeAgo(item.ts)}</span>
        </div>
        <span style={{ ...tag, color: 'var(--accent)', border: '1px solid rgba(26,111,168,.35)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 200 }}>{item.league.toUpperCase()}</span>
      </div>
      {item.headline && <div style={{ fontFamily: BODY, fontSize: 'var(--fs-label)', fontWeight: 600, color: 'var(--paper)', lineHeight: 1.35, marginBottom: item.lines.length ? 7 : 0 }}>{item.headline}</div>}
      {item.lines.map((line, i) => <div key={i} style={{ fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--paper)', lineHeight: 1.5, marginTop: i ? 4 : 0 }}>{line}</div>)}
    </div>
  );
}

/** News and transfers under the day they happened. */
export default function DigestFeed({ items }) {
  return items.map((item, i) => {
    const day = dayLabel(item.ts);
    return (
      <div key={item.id}>
        {(i === 0 || day !== dayLabel(items[i - 1].ts)) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 20px', background: 'var(--card)', borderBottom: rule }}>
            <span style={{ ...small, letterSpacing: '.2em', flexShrink: 0 }}>{day}</span>
            <div style={{ flex: 1, height: 1, background: 'var(--rule)' }} />
          </div>
        )}
        <Item item={item} />
      </div>
    );
  });
}
