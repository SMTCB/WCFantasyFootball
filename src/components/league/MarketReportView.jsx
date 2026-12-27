import { useState } from 'react';
import { useLeagueTransfers } from '../../hooks/useLeagueTransfers';
import { LoadingRows } from '../Skeleton';
import ErrorState from '../ui/ErrorState';
import { mgrHue, mgrMono } from './HubConstants';
import { MgrTag } from './HubShared';
import { SMALL } from './report/look';
import { Choice } from './stats/parts';
import DraftReports from './transfers/DraftReports';
import { ManagerMoves, MostWanted } from './transfers/Moves';

function windowNote(closes) {
  if (!closes) return null;
  return `window ${new Date(closes) <= new Date() ? 'closed' : 'closes'} ${new Date(closes).toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
}

// The Transfers tab of a league: what everybody bought and sold in the rounds that have started, and how the drafts went.
export default function MarketReportView({ leagueId, members, currentUser }) {
  const { data, error, retry } = useLeagueTransfers(leagueId);
  const [picked, setPicked] = useState(null); // a round or 'all'; null is the last round
  const [folds, setFolds] = useState({}); // `${round} ${manager}` → open; not in it: only my own is open
  if (error) return <ErrorState title="Could not load the transfers" onRetry={retry} />;
  if (!data) return <div style={{ padding: 24 }}><LoadingRows rows={6} /></div>;

  const { rounds, wanted, players, closes, hasReport } = data;
  const shown = picked ?? rounds[0]?.round;
  const names = Object.fromEntries((members ?? []).map(m => [m.user_id, m.users?.username]));
  const tag = name => <MgrTag mono={mgrMono(name)} hue={mgrHue(name)} size={18} />;
  const isOpen = (round, id) => folds[`${round} ${id}`] ?? id === currentUser?.id;
  const fold = (round, ids, open) => setFolds(f => ({ ...f, ...Object.fromEntries(ids.map(id => [`${round} ${id}`, open])) }));

  return (
    <div>
      <p style={{ ...SMALL, margin: 0, padding: '14px 18px', borderBottom: '1px solid var(--rule)', lineHeight: 1.5 }}>What everybody bought and sold. The moves of a round show once its deadline has passed.</p>
      <MostWanted wanted={wanted} players={players} />
      {rounds.length > 0 ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 18px', borderBottom: '1px solid var(--rule)', background: 'var(--card)', overflowX: 'auto' }}>
          <span style={SMALL}>Round</span>
          <Choice on={shown === 'all'} onClick={() => setPicked('all')}>All</Choice>
          {[...rounds].reverse().map(({ round }) => <Choice key={round} on={shown === round} label={`Round ${round}`} onClick={() => setPicked(round)}>{round}</Choice>)}
        </div>
      ) : (
        <p style={{ ...SMALL, margin: 0, padding: '40px 24px', textAlign: 'center' }}>No transfers yet. They show here once a round has started.</p>
      )}
      {rounds.filter(r => shown === 'all' || r.round === shown).map(({ round, moves, managers }) => {
        const ids = managers.map(m => m.user_id);
        const all = ids.every(id => isOpen(round, id));
        return (
          <section key={round}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 18px 8px' }}>
              <h2 style={{ margin: 0, fontSize: 'var(--fs-body)', fontWeight: 700 }}>Round {round}</h2>
              <span style={{ ...SMALL, flex: 1 }}>{[`${moves} move${moves === 1 ? '' : 's'}`, windowNote(closes[round])].filter(Boolean).join(' · ')}</span>
              <Choice onClick={() => fold(round, ids, !all)}>{all ? 'Close all' : 'Open all'}</Choice>
            </div>
            {managers.map(m => (
              <ManagerMoves key={m.user_id} manager={m} name={names[m.user_id] ?? 'Unknown'} isMe={m.user_id === currentUser?.id} players={players} tag={tag}
                open={isOpen(round, m.user_id)} onToggle={() => fold(round, [m.user_id], !isOpen(round, m.user_id))} />
            ))}
          </section>
        );
      })}
      {hasReport && <DraftReports leagueId={leagueId} />}
    </div>
  );
}
