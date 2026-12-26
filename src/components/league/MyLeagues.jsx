// The page /league: my leagues in this Clubhouse, making a new one, and joining one with a code.
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useClubhouseContext } from '../../context/ClubhouseContext';
import { useMyLeagues } from '../../hooks/useMyLeagues';
import { useShowArchived } from '../../hooks/useShowArchived';
import usePullToRefresh from '../../hooks/usePullToRefresh';
import PullToRefreshIndicator from '../motion/PullToRefreshIndicator';
import NumberFlow from '../motion/NumberFlow';
import ErrorState from '../ui/ErrorState';
import CreateLeague from './CreateLeague';
import { JoinForm } from './JoinLeague';
import { TypeChip, RankBadge, ArchivedBadge } from './LeagueBadges';
import { deriveLeagueType, TYPE_COLOR } from './LeagueBadgeHelpers';
import { MONO, DISPLAY } from './HubConstants';

export default function MyLeagues({ user, showToast }) {
  const navigate = useNavigate();
  const { activeCircleId } = useClubhouseContext();
  const { leagues, loading, failed, reload } = useMyLeagues(user?.id, activeCircleId);
  const [showArchived, setShowArchived] = useShowArchived();
  const [creating, setCreating] = useState(false);

  // /join?code= lands here with ?joinCode=: kept for the form, taken out of the address.
  const [searchParams, setSearchParams] = useSearchParams();
  const [invitedWith] = useState(() => searchParams.get('joinCode') ?? '');
  useEffect(() => { if (searchParams.has('joinCode')) setSearchParams({}, { replace: true }); }, [searchParams, setSearchParams]);

  // The page scrolls in the shared main area. This effect has to run before the one of the hook.
  const mainRef = useRef(null);
  useEffect(() => { mainRef.current = document.getElementById('main-content'); }, []);
  const pullToRefresh = usePullToRefresh(mainRef, reload);

  if (creating) return <CreateLeague userId={user?.id} onClose={() => setCreating(false)} onCreated={reload} showToast={showToast} />;

  const archived = leagues.filter(l => l.leagues?.archived).length;
  const shown = showArchived ? leagues : leagues.filter(l => !l.leagues?.archived);
  const open = l => navigate(`/league/${l.league_id}`);
  const joinForm = style => <JoinForm initialCode={invitedWith} onJoined={id => navigate(`/league/${id}`)} style={style} />;
  const archiveToggle = archived > 0 && (
    <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)',  }}>
      <input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} />
      Show archived ({archived})
    </label>
  );
  const instead = loading ? <div className="p-8 text-center text-xs font-bold uppercase tracking-widest opacity-50">Syncing...</div>
    : failed ? <ErrorState title="Could not load your leagues" onRetry={reload} />
    : shown.length > 0 ? null : (
    <div className="p-8 text-center">
      <div className="fk-display" style={{ fontSize: 'var(--fs-title)', color: 'var(--gold-text)', marginBottom: '12px' }}>FFL</div>
      <div className="text-[13px] font-bold uppercase tracking-wide text-[var(--paper)] mb-2">No leagues yet</div>
      <div className="text-[11px] text-text-secondary mb-6">Create a league or enter a friend's invite code below.</div>
      <button onClick={() => setCreating(true)} className="px-6 py-3 bg-cyan text-white text-[11px] font-bold uppercase tracking-wider">
        Create a League
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-bg" style={{ color: 'var(--paper)' }}>
      {/* Desktop */}
      <div className="hidden lg:flex flex-col">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', padding: '28px 40px 20px', borderBottom: '1px solid var(--rule)' }}>
          <div>
            <div className="fk-eyebrow" style={{ marginBottom: 6 }}>Season</div>
            <div style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 'var(--fs-title)', letterSpacing: '-0.02em' }}>My Leagues</div>
          </div>
          <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
            {archiveToggle}
            <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>
              {shown.length} {shown.length === 1 ? 'LEAGUE' : 'LEAGUES'}
            </div>
            <button
              onClick={() => setCreating(true)}
              style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 18px', border: '1px solid var(--accent)', color: 'var(--accent)', background: 'transparent', fontFamily: MONO, fontSize: 'var(--fs-micro)', cursor: 'pointer' }}
            >
              + Create League
            </button>
          </div>
        </div>

        {instead ?? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '64px 1fr 140px 140px', gap: 0, padding: '10px 40px', borderBottom: '1px solid var(--rule)' }}>
              <span style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>Rank</span>
              <span style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>League</span>
              <span style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)', textAlign: 'center' }}>Type</span>
              <span style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)', textAlign: 'right' }}>Total Pts</span>
            </div>
            {shown.map(l => {
              const { type, format } = deriveLeagueType(l.leagues ?? {});
              const medal = l.rank === 1 ? 'var(--gold)' : l.rank === 2 ? 'var(--medal-silver)' : l.rank === 3 ? 'var(--medal-bronze)' : 'var(--mute)';
              return (
                <div role="button" tabIndex={0} onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(l); } }}
                  key={l.league_id}
                  onClick={() => open(l)}
                  style={{
                    display: 'grid', gridTemplateColumns: '64px 1fr 140px 140px', gap: 0,
                    padding: '0 40px',
                    borderBottom: '1px solid var(--rule)',
                    borderLeft: '3px solid transparent',
                    cursor: 'pointer', alignItems: 'center', transition: 'all .1s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.borderLeftColor = TYPE_COLOR[type] || 'var(--mute)'; e.currentTarget.style.background = 'var(--elev)'; }}
                  onMouseLeave={e => { e.currentTarget.style.borderLeftColor = 'transparent'; e.currentTarget.style.background = 'transparent'; }}
                >
                  <div style={{ padding: '20px 0' }}>
                    <span style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 'var(--fs-title)', color: medal, lineHeight: 1 }}>{l.rank ? `#${l.rank}` : '—'}</span>
                  </div>
                  <div style={{ padding: '20px 16px 20px 12px', minWidth: 0 }}>
                    <div style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 'var(--fs-body)', letterSpacing: '-0.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {l.leagues?.name || l.name}
                    </div>
                    <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)', marginTop: 4 }}>
                      {l.member_count ?? '—'} members
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: 6 }}>
                    <TypeChip type={type} format={format} />
                    {l.leagues?.archived && <ArchivedBadge />}
                  </div>
                  <div style={{ textAlign: 'right', padding: '20px 0' }}>
                    <NumberFlow value={l.total_points || 0} style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 'var(--fs-title)', color: 'var(--positive)' }} />
                    <span style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)', marginLeft: 5 }}>Pts</span>
                  </div>
                </div>
              );
            })}
          </>
        )}

        {/* Invite code — inline at bottom */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 24, padding: '20px 40px', borderTop: '1px solid var(--rule)', marginTop: 'auto' }}>
          <div style={{ flexShrink: 0 }}>
            <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--accent)', marginBottom: 3 }}>Have an invite code?</div>
            <div style={{ fontSize: 'var(--fs-body)', color: 'var(--mute)' }}>Enter below to join a friend's league</div>
          </div>
          {joinForm({ flex: 1, maxWidth: 440 })}
        </div>
      </div>

      {/* Mobile */}
      <div className="lg:hidden pb-24">
        <PullToRefreshIndicator progress={pullToRefresh.progress} refreshing={pullToRefresh.refreshing} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px 12px', borderBottom: '1px solid var(--rule)' }}>
          <div>
            <div className="fk-eyebrow" style={{ marginBottom: 3 }}>Season</div>
            <div style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 'var(--fs-title)', letterSpacing: '-0.02em' }}>My Leagues</div>
          </div>
          <button
            onClick={() => setCreating(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 12px', border: '1px solid var(--accent)', color: 'var(--accent)', background: 'transparent', fontFamily: MONO, fontSize: 'var(--fs-micro)', cursor: 'pointer' }}
          >
            + New
          </button>
        </div>

        {archived > 0 && (
          <div style={{ padding: '10px 18px', borderBottom: '1px solid var(--rule)' }}>{archiveToggle}</div>
        )}

        {instead ?? (
          shown.map(l => {
            const { type, format } = deriveLeagueType(l.leagues ?? {});
            const tc = TYPE_COLOR[type] || 'var(--mute)';
            return (
              <div role="button" tabIndex={0} onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(l); } }}
                key={l.league_id}
                onClick={() => open(l)}
                className="active:opacity-70"
                style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px', borderBottom: '1px solid var(--rule)', borderLeft: `3px solid ${tc}`, cursor: 'pointer' }}
              >
                <div style={{ width: 36, flexShrink: 0, textAlign: 'center' }}>
                  <RankBadge rank={l.rank} />
                  <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)', marginTop: 2 }}>{l.member_count ?? '—'}P</div>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 'var(--fs-body)', letterSpacing: '-0.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {l.leagues?.name || l.name}
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4 }}>
                    <TypeChip type={type} format={format} />
                    {l.leagues?.archived && <ArchivedBadge />}
                  </div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <NumberFlow value={l.total_points || 0} style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 'var(--fs-heading)', color: 'var(--positive)', lineHeight: 1 }} />
                  <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)', marginTop: 2 }}>Pts Total</div>
                </div>
              </div>
            );
          })
        )}

        {/* Invite row */}
        <div style={{ padding: '16px 18px', borderTop: '2px solid var(--rule)', marginTop: 4 }}>
          <div style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', color: 'var(--accent)', marginBottom: 3 }}>Have an invite code?</div>
          <div style={{ fontSize: 'var(--fs-body)', color: 'var(--mute)', marginBottom: 12 }}>Enter below to join a friend's league</div>
          {joinForm()}
        </div>
      </div>
    </div>
  );
}
