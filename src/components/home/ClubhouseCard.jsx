// A clubhouse on Home (MD-1, design board): the members table with who is here
// now, the clubhouse name, its newest Room line, and one row per league with your
// rank. On a phone the table is small and the line and rows run full width.
import { useEffect, useState } from 'react';
import MembersTable from '../clubhouse/MembersTable';
import { ArchivedBadge, FinishedBadge } from '../league/LeagueBadges';
import { SportSwatch } from '../shared/SportGround';
import { ordinal } from '../../lib/ordinal';

const BODY = { fontFamily: 'var(--font-body)' };
const MONO = { fontFamily: 'var(--font-mono)' };
const NAME = { fontFamily: 'Archivo, sans-serif', fontWeight: 900, fontStretch: '114%', letterSpacing: '-.02em', lineHeight: 1 };

const SPORT_LABEL = { football: 'Football', f1: 'F1', tennis: 'Tennis' };
const EMPTY = new Set();

function ago(iso, now) {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  return `${Math.floor(s / 86400)} d`;
}

function useNow(ms) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

function detailFor(league, position, live) {
  if (live?.hasLive) return live.liveCount > 0 ? `Live · ${live.liveCount} of yours playing` : 'Live now';
  if (position && position.size > 1) {
    if (position.above) {
      const g = position.above.total - position.total;
      return g === 0 ? `Level with ${position.above.name}` : `${g} pts behind ${position.above.name}`;
    }
    if (position.below) {
      const g = position.total - position.below.total;
      return g === 0 ? `Level with ${position.below.name}` : `${g} pts clear of ${position.below.name}`;
    }
  }
  return SPORT_LABEL[league.sport];
}

function LeagueRow({ league, position, live, onOpen, first }) {
  const lead = position && position.rank === 1 && position.size > 1;
  return (
    <button
      onClick={onOpen}
      style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 12, minHeight: 'var(--tap)', padding: '9px 0',
        background: 'transparent', border: 'none', borderTop: first ? 'none' : '1px solid var(--rule)', cursor: 'pointer', textAlign: 'left',
      }}
    >
      <SportSwatch sport={league.sport} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <b style={{ ...BODY, fontWeight: 800, fontSize: 'var(--fs-body)', color: 'var(--paper)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{league.name}</b>
          {league.finished && <FinishedBadge />}
          {league.archived && <ArchivedBadge />}
        </span>
        <span style={{ display: 'block', ...MONO, fontSize: 'var(--fs-micro)', fontWeight: 500, color: live?.hasLive ? 'var(--danger)' : 'var(--mute)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {detailFor(league, position, live)}
        </span>
      </span>
      <span style={{ flex: 'none', whiteSpace: 'nowrap' }}>
        {position ? (
          <>
            <b className="num" style={{ ...NAME, fontStretch: '120%', fontSize: 'calc(var(--fs-heading) + 4px)', color: lead ? 'var(--gold-text)' : 'var(--paper)' }}>{ordinal(position.rank)}</b>
            <span style={{ ...MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)', marginLeft: 4 }}>of {position.size}</span>
          </>
        ) : (
          <span style={{ ...MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>—</span>
        )}
      </span>
    </button>
  );
}

// circle, comps ({ football, f1, tennis }, empty while loading; `onRetry` when that failed), members ([{ user_id, username }] or null while loading),
// meId, hereIds (Set), latest (newest Room line or null), positions (this clubhouse's),
// liveByLeague ({ leagueId: { hasLive, liveCount } }), compact (phone).
export default function ClubhouseCard({
  circle, comps, members, meId, hereIds, latest, positions, liveByLeague, compact,
  onEnter, onEnterCompetition, onOpenRoom, onRetry,
}) {
  const now = useNow(60000);
  const leagues = [
    ...(comps?.football ?? []).map(c => ({ ...c, sport: 'football' })),
    ...(comps?.f1 ?? []).map(c => ({ ...c, sport: 'f1' })),
    ...(comps?.tennis ?? []).map(c => ({ ...c, sport: 'tennis' })),
  ];
  const positionOf = l => positions.find(p => p.sport === l.sport && String(p.leagueId) === String(l.id));
  const here = hereIds ?? EMPTY;
  const hereCount = (members ?? []).filter(m => here.has(m.user_id) && m.user_id !== meId).length;
  const memberCount = members?.length ?? 0;
  const tableSize = compact ? 118 : 236;
  const leagueWord = comps ? `${leagues.length} ${leagues.length === 1 ? 'league' : 'leagues'}` : '';

  const table = members && members.length > 0 ? (
    <MembersTable members={members} meId={meId} hereIds={here} latest={latest} size={tableSize} compact={compact} />
  ) : (
    <div aria-hidden style={{ width: tableSize, height: tableSize, flex: 'none' }} />
  );

  const top = (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, minWidth: 0 }}>
      <button
        onClick={onEnter}
        aria-label={`Go into ${circle.name}`}
        style={{ flex: 1, minWidth: 0, padding: 0, background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left' }}
      >
        <span style={{ display: 'block', ...MONO, fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--mute)' }}>
          {[!compact && 'Clubhouse', leagueWord].filter(Boolean).join(' · ') || 'Clubhouse'}
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 5 }}>
          <span style={{ ...NAME, fontSize: compact ? 'calc(var(--fs-heading) + 2px)' : 'var(--fs-title)', color: 'var(--paper)', overflowWrap: 'anywhere' }}>{circle.name}</span>
          {circle.archived && <ArchivedBadge />}
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: compact ? 8 : 14, flexWrap: 'wrap', marginTop: compact ? 6 : 8, ...MONO, fontSize: 'var(--fs-micro)', fontWeight: 500, color: 'var(--mute)' }}>
          {hereCount > 0 && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--positive)' }}>
              <span aria-hidden className="ch-here-dot" style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--positive)' }} />
              {hereCount} here{compact ? '' : ' now'}
            </span>
          )}
          {members && <span>{memberCount} {memberCount === 1 ? 'member' : 'members'}</span>}
        </span>
      </button>
      {!compact && (
        <button
          onClick={onEnter}
          style={{ flex: 'none', minHeight: 'var(--tap)', padding: '0 16px', background: 'var(--paper)', color: 'var(--card)', border: 'none', borderRadius: 999, ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
        >
          Go in →
        </button>
      )}
    </div>
  );

  const last = latest && (
    <button
      onClick={() => onOpenRoom(latest.id, latest)}
      style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 9, minHeight: 42, padding: '8px 10px', marginTop: compact ? 0 : 12,
        background: 'var(--bg)', border: 'none', borderRadius: 10, cursor: 'pointer', textAlign: 'left', ...BODY, fontSize: 'var(--fs-label)', color: 'var(--text-2)',
      }}
    >
      <span aria-hidden style={{ width: 24, height: 24, borderRadius: '50%', flex: 'none', display: 'grid', placeItems: 'center', background: 'var(--elev)', color: 'var(--paper)', fontSize: 'var(--fs-micro)', fontWeight: 800 }}>
        {(latest.username?.[0] ?? '?').toUpperCase()}
      </span>
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        <b style={{ color: 'var(--paper)' }}>{latest.username}</b>{' '}
        {latest.kind === 'bet_activity' && <b style={{ color: 'var(--paper)' }}>New bet: </b>}
        {latest.content}
      </span>
      <span style={{ flex: 'none', ...MONO, fontSize: 'var(--fs-micro)', color: 'var(--mute)', whiteSpace: 'nowrap' }}>{ago(latest.createdAt, now)}</span>
    </button>
  );

  const rows = (
    <div style={{ marginTop: compact ? 0 : 12 }}>
      {onRetry ? (
        <div role="alert" style={{ ...BODY, fontSize: 'var(--fs-label)', color: 'var(--danger)', padding: '8px 0' }}>
          Could not load the leagues{' '}
          <button onClick={onRetry} style={{ minHeight: 'var(--tap)', padding: '0 8px', background: 'transparent', border: 'none', color: 'var(--accent)', ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer' }}>Try again</button>
        </div>
      ) : !comps ? null : leagues.length === 0 ? (
        <div style={{ ...BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', padding: '8px 0' }}>No leagues yet.</div>
      ) : leagues.map((l, i) => (
        <LeagueRow
          key={`${l.sport}-${l.id}`}
          league={l}
          position={positionOf(l)}
          live={l.sport === 'football' ? liveByLeague[l.id] : null}
          first={i === 0 && !compact}
          onOpen={() => onEnterCompetition(circle, l, l.sport)}
        />
      ))}
    </div>
  );

  const shell = {
    position: 'relative', background: 'var(--card)', border: '1px solid var(--rule)',
    boxShadow: '0 14px 34px -20px color-mix(in srgb, var(--paper) 25%, transparent)',
  };

  if (compact) {
    return (
      <article style={{ ...shell, display: 'grid', gridTemplateColumns: '118px minmax(0, 1fr)', gap: 14, alignItems: 'center', padding: 16, borderRadius: 16 }}>
        {table}
        {top}
        <div style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {last}
          {rows}
        </div>
      </article>
    );
  }

  return (
    <article style={{ ...shell, display: 'grid', gridTemplateColumns: '240px minmax(0, 1fr)', gap: 26, alignItems: 'center', padding: '22px 24px 22px 18px', borderRadius: 18 }}>
      <div style={{ display: 'grid', placeItems: 'center' }}>{table}</div>
      <div style={{ minWidth: 0 }}>
        {top}
        {last}
        {rows}
      </div>
    </article>
  );
}
