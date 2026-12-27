import { useViewport } from '../../hooks/useViewport';
import { useClubhouseFrontpage } from '../../hooks/useClubhouseFrontpage';
import { standingText } from '../../lib/clubhouseText';
import { ArchivedBadge, FinishedBadge } from '../league/LeagueBadges';
import { SportBanner } from '../shared/SportGround';
import { LoadingRows } from '../Skeleton';
import ErrorState from '../ui/ErrorState';

const HEAD = { fontFamily: 'Archivo Black, sans-serif' };
const BODY = { fontFamily: 'Archivo, sans-serif' };

function LeagueCard({ league, position, onEnter }) {
  return (
    <button
      onClick={onEnter}
      style={{
        display: 'flex', flexDirection: 'column',
        background: 'var(--card)', border: '1px solid var(--rule)', borderRadius: 'var(--radius)',
        overflow: 'hidden', cursor: 'pointer', textAlign: 'left', padding: 0,
      }}
    >
      <SportBanner sport={league.sport} />
      <div style={{ padding: '13px 15px', flex: 1, display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
          <div style={{ ...HEAD, fontSize: 'var(--fs-body)', color: 'var(--paper)', lineHeight: 1.25, minWidth: 0, flex: 1, overflowWrap: 'break-word' }}>{league.name}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
          {league.format && <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>{league.format}</span>}
          {league.finished && <FinishedBadge />}
          {league.archived && <ArchivedBadge />}
        </div>
        <div style={{ marginTop: 'auto', paddingTop: 10, display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 }}>
          {position ? (
            <span className="num" style={{ fontSize: 'var(--fs-label)', fontWeight: 600, color: position.rank === 1 && position.size > 1 ? 'var(--gold-text)' : 'var(--text-2)', lineHeight: 1.35, minWidth: 0 }}>
              {standingText(position)}
            </span>
          ) : <span />}
          <span style={{ fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--accent)', flexShrink: 0 }}>Enter →</span>
        </div>
      </div>
    </button>
  );
}

// One main action, one quiet one (C-11). Saying hello is the Room's message box.
function JustYou({ onBet, onInvite, onRoom }) {
  const { isDesktop } = useViewport();
  return (
    <div style={{ border: '1px solid var(--rule)', borderRadius: 'var(--radius)', background: 'var(--card)', padding: '18px 16px', textAlign: 'center' }}>
      <p style={{ ...HEAD, fontSize: 'var(--fs-body-lg)', color: 'var(--paper)', margin: '0 0 6px' }}>
        It is just you in here
      </p>
      <p style={{ ...BODY, fontSize: 'var(--fs-body)', color: 'var(--mute)', margin: '0 0 14px' }}>
        A Clubhouse comes alive with friends. Bring someone in with a bet.
      </p>
      <button
        onClick={onBet}
        style={{ minHeight: 'var(--tap)', padding: '10px 24px', background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', borderRadius: 'var(--radius)', ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer' }}
      >
        Invite with a bet
      </button>
      <div>
        <button
          onClick={onInvite}
          style={{ minHeight: 'var(--tap)', marginTop: 4, padding: '8px 12px', background: 'transparent', color: 'var(--mute)', border: 'none', ...BODY, fontSize: 'var(--fs-label)', textDecoration: 'underline', cursor: 'pointer' }}
        >
          Share a link instead
        </button>
      </div>
      {!isDesktop && (
        <button
          onClick={onRoom}
          style={{ background: 'transparent', border: 'none', color: 'var(--accent)', ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer', padding: 4 }}
        >
          Say hello in The Room
        </button>
      )}
    </div>
  );
}

function NoLeagues({ onCreate }) {
  return (
    <div style={{ textAlign: 'center', padding: '32px 0 24px' }}>
      <p style={{ ...HEAD, fontSize: 'var(--fs-body-lg)', color: 'var(--paper)', margin: '0 0 8px' }}>
        No competitions yet
      </p>
      <p style={{ ...BODY, fontSize: 'var(--fs-body)', color: 'var(--mute)', margin: '0 0 20px' }}>
        Create a football, F1 or tennis league to get started.<br />
        You can also chat and bet without playing.
      </p>
      <button
        onClick={onCreate}
        style={{ minHeight: 'var(--tap)', padding: '10px 24px', background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', borderRadius: 'var(--radius)', ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer' }}
      >
        Create a competition →
      </button>
    </div>
  );
}

function PaperTeaser({ circleId, onOpen }) {
  const { edition } = useClubhouseFrontpage(circleId);
  return (
    <button
      onClick={onOpen}
      style={{
        textAlign: 'left', cursor: 'pointer', border: '1px solid var(--rule)', borderLeft: '4px solid var(--gold)', borderRadius: 'var(--radius)',
        background: 'var(--card)', minHeight: 'var(--tap)', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 4,
      }}
    >
      <div className="num" style={{ fontSize: 'var(--fs-label)', color: 'var(--gold-text)' }}>
        O Jornal{edition ? ` · Edição n.º ${edition.edition_number}` : ''}
      </div>
      <div style={{ fontFamily: 'Georgia, serif', fontSize: 'var(--fs-body)', color: 'var(--paper)', fontStyle: edition ? 'normal' : 'italic' }}>
        {edition?.headline ?? 'Ainda não há edição publicada hoje.'}
      </div>
      <div style={{ fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--accent)', marginTop: 2 }}>Ler O Jornal →</div>
    </button>
  );
}

/**
 * The Leagues tab. `status` is the state of `leagues` and `members`: loading, ready or failed, so an
 * empty list never passes for an empty Clubhouse. `children` goes above the cards.
 */
export default function ClubhouseLeagues({
  circleId, status, leagues, members, positions, onRetry, onEnter, onBet, onInvite, onRoom, onCreate, onPaper, onDigest, children,
}) {
  const cards = ['football', 'f1', 'tennis'].flatMap(sport => (leagues[sport] ?? []).map(l => ({ ...l, sport })));
  const where = l => positions.find(p => p.sport === l.sport && String(p.leagueId) === String(l.id));
  return (
    <div style={{ flex: 1, minWidth: 0, boxSizing: 'border-box', padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {status === 'loading' && <LoadingRows rows={3} />}
      {status === 'failed' && <ErrorState title="Could not load this Clubhouse" onRetry={onRetry} />}
      {status === 'ready' && members.length <= 1 && <JustYou onBet={onBet} onInvite={onInvite} onRoom={onRoom} />}
      {children}
      {cards.length > 0 && (
        <div style={{ marginBottom: 24 }}>
          <h2 style={{ margin: '0 0 12px', fontSize: 'var(--fs-body)', fontWeight: 700, color: 'var(--paper)' }}>Leagues</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
            {cards.map(l => <LeagueCard key={`${l.sport}-${l.id}`} league={l} position={where(l)} onEnter={() => onEnter(l)} />)}
          </div>
        </div>
      )}
      {status === 'ready' && cards.length === 0 && <NoLeagues onCreate={onCreate} />}
      <PaperTeaser circleId={circleId} onOpen={onPaper} />
      <button
        onClick={onDigest}
        style={{ minHeight: 'var(--tap)', background: 'transparent', border: 'none', color: 'var(--accent)', ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer', textAlign: 'left' }}
      >Weekly digest →</button>
    </div>
  );
}
