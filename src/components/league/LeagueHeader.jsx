// The top of the league screen: name, my place, the admin page and the bell. One for the computer, one for the phone.
import { HubTopbar, HubLeagueHeader } from './HubShared';
import { MONO } from './HubConstants';
import NotificationBell from '../NotificationBell';

const HELP = <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7" /><circle cx="12" cy="17" r=".6" fill="currentColor" /></svg>;
const COG = <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>;

function timeAgo(iso) {
  const minutes = Math.floor((Date.now() - new Date(iso)) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}

function RoundButton({ label, on = false, onClick, children, ...rest }) {
  return (
    <button
      onClick={onClick} aria-label={label} title={label} className="hit-44" {...rest}
      style={{ width: 44, height: 44, borderRadius: '50%', border: 'none', background: on ? 'var(--elev)' : 'transparent', color: on ? 'var(--accent)' : 'var(--mute)', cursor: 'pointer', display: 'grid', placeItems: 'center' }}
    >{children}</button>
  );
}

function NoticeRow({ notice: n, onOpen }) {
  return (
    <div
      role="button" tabIndex={0} onClick={onOpen}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}
      style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 14px', borderBottom: '1px solid var(--rule)', background: n.is_read ? 'transparent' : 'var(--accent-soft)', cursor: 'pointer' }}
    >
      <div style={{ paddingTop: 5, flexShrink: 0, width: 6 }}>
        {!n.is_read && <div style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)' }} />}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--paper)', lineHeight: 1.3 }}>{n.title}</div>
        {n.description && <div style={{ fontSize: 'var(--fs-micro)', marginTop: 2, lineHeight: 1.4, color: 'var(--mute)' }}>{n.description}</div>}
        <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', marginTop: 4, color: 'rgba(139,149,161,0.5)' }}>{timeAgo(n.created_at)}</div>
      </div>
    </div>
  );
}

/** My place, my points and what I miss to the first place. Nothing until I am in the table. */
function myStats(members, userId) {
  const me = members.find(m => m.user_id === userId);
  if (!me) return [];
  const points = me.total_points ?? 0;
  const top = Math.max(...members.map(m => m.total_points ?? 0));
  return [
    { value: me.rank ? `#${me.rank}` : '—', label: 'Rank' },
    { value: points, label: 'Points' },
    ...(points < top ? [{ value: `−${top - points}`, label: 'Behind 1st' }] : []),
  ];
}

/** `notices` is useNotifications() of this league. */
export default function LeagueHeader({ league, members, round, userId, isAdmin, onAdminPage, notices, onOpenNotice, onAdmin, onReplayTour, onBack }) {
  const shared = {
    leagueName: league?.name || 'Syncing...',
    memberCount: members.length,
    gw: round,
    stats: myStats(members, userId),
    onBack,
    cupPhase: league?.cup_phase,
    leagueMode: league?.h2h_enabled ? 'draft_h2h' : league?.format === 'noduplicate' ? 'draft' : 'classic',
  };
  const buttons = (isDesktop) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
      {isDesktop && <RoundButton label={onAdminPage ? 'Replay admin tour' : 'Replay league tour'} onClick={onReplayTour}>{HELP}</RoundButton>}
      {isAdmin && <RoundButton label="League admin" on={onAdminPage} aria-pressed={onAdminPage} data-tour="admin-tab" onClick={onAdmin}>{COG}</RoundButton>}
      <NotificationBell
        notifications={notices.notifications}
        unreadCount={notices.unreadCount}
        onMarkAll={notices.clearAll}
        isDesktop={isDesktop}
        renderRow={(n, { onNavigated }) => <NoticeRow key={n.id} notice={n} onOpen={() => { onOpenNotice(n); onNavigated?.(); }} />}
      />
    </div>
  );
  return (
    <>
      <div className="hidden lg:block"><HubTopbar {...shared} rightSlot={buttons(true)} /></div>
      <div className="lg:hidden"><HubLeagueHeader {...shared} rightSlot={buttons(false)} /></div>
    </>
  );
}
