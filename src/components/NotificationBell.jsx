import { useState } from 'react';

const MONO = "Archivo, sans-serif";
const HEAD = "'Archivo Black', sans-serif";
const BODY = "'Archivo', sans-serif";

function timeAgo(iso) {
  const diff = Math.floor((Date.now() - new Date(iso)) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

const NOTIF_TYPE_META = {
  frontpage_edition:  { badge: 'TIMES',     color: 'var(--accent)' },
  breaking_news:      { badge: 'NEWS',      color: 'var(--danger)' },
  direct_message:     { badge: 'DM',        color: 'var(--accent)'   },
  arbitration_needed: { badge: 'ARBITRATE', color: 'var(--purple)' },
  dispute:            { badge: 'ARBITRATE', color: 'var(--purple)' },
  bet_offered:        { badge: 'BET',       color: 'var(--accent)' },
  result_needed:      { badge: 'BET',       color: 'var(--accent)' },
  friend_joined:      { badge: 'JOINED',    color: 'var(--accent)' },
  friend_took_bet:    { badge: 'BET',       color: 'var(--accent)' },
  friend_reacted:     { badge: 'REACTION',  color: 'var(--accent)' },
};

// Default row renderer — matches the `clubhouse_notifications` shape
// ({ id, type, read_at, source_type, source_id, payload: { headline|preview } }).
// Callers with a different data shape (e.g. league-level notifications) should
// pass their own `renderRow` instead.
function defaultRenderRow(n, { onMarkRead, onNavigate, onNavigated, describe }) {
  const meta   = NOTIF_TYPE_META[n.type] ?? { badge: n.type.toUpperCase(), color: 'var(--mute)' };
  const isNew  = !n.read_at;
  const canNav = (['league', 'p2p_challenge', 'p2p_bet'].includes(n.source_type) && !!n.source_id)
    || !!n.payload?.message_id || n.type === 'frontpage_edition';
  return (
    <div
      key={n.id}
      role={canNav ? 'button' : undefined}
      tabIndex={canNav ? 0 : undefined}
      onClick={() => {
        if (isNew) onMarkRead?.(n.id);
        if (canNav) { onNavigate?.(n); onNavigated?.(); }
      }}
      style={{
        display: 'flex', gap: 8, alignItems: 'flex-start', padding: '10px 14px',
        borderBottom: '1px solid var(--rule)',
        background: isNew ? 'var(--accent-soft)' : 'transparent',
        cursor: canNav ? 'pointer' : 'default',
      }}
    >
      <div style={{ paddingTop: 5, flexShrink: 0, width: 6 }}>
        {isNew && <div style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)' }} />}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 3 }}>
          <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', fontWeight: 700, color: meta.color }}>{meta.badge}</span>
          <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>{timeAgo(n.created_at)}</span>
        </div>
        <div style={{ fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--paper)', lineHeight: 1.4 }}>
          {describe?.(n) ?? n.payload?.headline ?? n.payload?.preview ?? n.payload?.question ?? n.type}
        </div>
      </div>
    </div>
  );
}

export default function NotificationBell({
  notifications = [], unreadCount = 0, onMarkAll, isDesktop,
  onMarkRead, onNavigate, renderRow, describe,
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const row = renderRow ?? ((n, ctx) => defaultRenderRow(n, { onMarkRead, onNavigate, describe, ...ctx }));

  const list = notifications.length === 0 ? (
    <div style={{ textAlign: 'center', padding: '32px 0', fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
      No notifications yet.
    </div>
  ) : notifications.map(n => row(n, { onNavigated: close }));

  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <button
        className="hit-44"
        onClick={() => setOpen(o => !o)}
        title="Notifications"
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        aria-expanded={open}
        style={{
          position: 'relative', width: 'var(--tap)', height: 'var(--tap)', borderRadius: '50%',
          background: open ? 'var(--elev)' : 'transparent', border: 'none', color: 'var(--mute)',
          cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 9a6 6 0 0 1 12 0c0 6 2 7.5 2 7.5H4S6 15 6 9Z" />
          <path d="M10 20a2 2 0 0 0 4 0" />
        </svg>
        {unreadCount > 0 && (
          <span aria-hidden="true" className="num" style={{
            position: 'absolute', top: 5, right: 4, minWidth: 18, height: 18, borderRadius: 100,
            background: 'var(--danger)', color: 'var(--on-accent)', fontSize: 'var(--fs-micro)', fontWeight: 700,
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px', boxShadow: '0 0 0 2px var(--card)',
          }}>
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && !isDesktop && (
        // Mobile: dedicated full screen with a back button — no room for a dropdown at this width
        <div style={{ position: 'fixed', inset: 0, zIndex: 'var(--z-dropdown)', background: 'var(--card)', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', borderBottom: '1px solid var(--rule)', flexShrink: 0 }}>
            <button className="hit-44"
              onClick={close}
              style={{ background: 'transparent', border: 'none', color: 'var(--paper)', fontSize: 'var(--fs-heading)', cursor: 'pointer', padding: '2px 4px 2px 0', lineHeight: 1 }}
              aria-label="Back"
            >
              ←
            </button>
            <span style={{ fontFamily: HEAD, fontSize: 'var(--fs-body)', color: 'var(--paper)', flex: 1 }}>Notifications</span>
            {unreadCount > 0 && (
              <button
                onClick={onMarkAll}
                style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--accent)', background: 'transparent', border: 'none', cursor: 'pointer' }}
              >
                Mark all read
              </button>
            )}
          </div>
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {list}
          </div>
        </div>
      )}

      {open && isDesktop && (
        <>
          <div role="presentation" onClick={close} style={{ position: 'fixed', inset: 0, zIndex: 40 }} />
          <div style={{
            position: 'absolute', top: 40, right: 0, width: 360, maxWidth: '90vw', zIndex: 41,
            background: 'var(--card)', border: '1px solid var(--rule)', borderRadius: 10,
            boxShadow: '0 8px 28px rgba(0,0,0,0.18)', overflow: 'hidden',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', borderBottom: '1px solid var(--rule)' }}>
              <span style={{ fontFamily: HEAD, fontSize: 'var(--fs-body)', color: 'var(--paper)' }}>Notifications</span>
              {unreadCount > 0 && (
                <button
                  onClick={onMarkAll}
                  style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--accent)', background: 'transparent', border: 'none', cursor: 'pointer' }}
                >
                  Mark all read
                </button>
              )}
            </div>
            <div style={{ maxHeight: 360, overflowY: 'auto' }}>
              {list}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
