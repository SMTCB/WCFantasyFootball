import { timeAgo } from '../../../lib/roomStream';

const BODY = { fontFamily: 'Archivo, sans-serif' };

// A person-event in the Room: someone joined, a new edition is out.
export function MemberActivityRow({ msg, onOpenPaper }) {
  const edition = msg.betRef?.event === 'edition';
  const clickable = edition && !!onOpenPaper;
  return (
    <div
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onClick={clickable ? onOpenPaper : undefined}
      onKeyDown={clickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenPaper(); } } : undefined}
      style={{ margin: '6px 0', padding: '8px 12px', borderLeft: '3px solid var(--rule)', background: 'var(--card)', borderRadius: 'var(--radius)', cursor: clickable ? 'pointer' : 'default' }}
    >
      <div style={{ display: 'flex', gap: 8, ...BODY, fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>
        <span style={{ fontWeight: 700, color: 'var(--accent)' }}>{edition ? 'O Jornal' : 'Cara nova'}</span>
        <span style={{ marginLeft: 'auto' }}>{timeAgo(msg.createdAt)}</span>
      </div>
      <div style={{ ...BODY, fontSize: 'var(--fs-body)', color: 'var(--paper)', lineHeight: 1.4, marginTop: 2 }}>
        {edition ? msg.content : `${msg.username} ${msg.content}`}
      </div>
      {clickable && <div style={{ ...BODY, fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--accent)', marginTop: 4 }}>Ler O Jornal →</div>}
    </div>
  );
}

// Activity row (match results, auctions, news) shown inside the stream
const FEED_LABEL = {
  activity: 'GW result', breaking_news: 'News', auction_result: 'Auction',
  trade_result: 'Trade', draft_report: 'Draft', classified: 'Classified',
};

export function ActivityRow({ entry, onEnter }) {
  const label = FEED_LABEL[entry.entry_type] ?? (entry.entry_type ?? '').replace(/_/g, ' ');
  const clickable = !!(onEnter && entry.league_id);
  return (
    <div
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onClick={clickable ? () => onEnter({ id: entry.league_id }) : undefined}
      onKeyDown={clickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') onEnter({ id: entry.league_id }); } : undefined}
      style={{
        margin: '6px 0', padding: '8px 12px', borderLeft: '3px solid var(--accent)', background: 'var(--card)',
        borderRadius: 'var(--radius)', cursor: clickable ? 'pointer' : 'default',
      }}
    >
      <div style={{ display: 'flex', gap: 8, ...BODY, fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>
        <span style={{ fontWeight: 700, color: 'var(--accent)' }}>{label}</span>
        {entry.league_name && <span>{entry.league_name}</span>}
        <span style={{ marginLeft: 'auto' }}>{timeAgo(entry.createdAt)}</span>
      </div>
      <div style={{ ...BODY, fontSize: 'var(--fs-body)', color: 'var(--paper)', lineHeight: 1.4, marginTop: 2 }}>{entry.headline}</div>
    </div>
  );
}
