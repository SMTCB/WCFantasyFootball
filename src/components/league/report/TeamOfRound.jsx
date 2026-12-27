import { useTeamOfRound } from '../../../hooks/useRoundReport';
import { LoadingRows } from '../../Skeleton';
import ErrorState from '../../ui/ErrorState';
import PlayerLine, { ExtraLine, Heading } from './PlayerLine';
import { SMALL } from './look';

// An opened line of the report: who counted, what came on top, and who stayed on the bench.
export default function TeamOfRound({ line, round, fixtures }) {
  const { lines, failed, retry } = useTeamOfRound({ squad: line.squad, breakdown: line.breakdown, round, fixtures });
  return (
    <div style={{ background: 'var(--card)', borderBottom: '1px solid var(--rule)' }}>
      {failed && <ErrorState title="Could not load this team" onRetry={retry} />}
      {!failed && !lines && <div style={{ padding: 16 }}><LoadingRows /></div>}
      {lines && (
        <>
          <Heading />
          {lines.played.map(p => <PlayerLine key={p.id} player={p} />)}
          {line.penalty > 0 && <ExtraLine label="Transfer costs" points={-line.penalty} />}
          {line.bets.map((bet, i) => <ExtraLine key={i} label="Bet won" note={bet.title} points={bet.amount} />)}
          {line.traded !== 0 && <ExtraLine label={line.traded > 0 ? 'Received in a trade' : 'Given in a trade'} points={line.traded} />}
          {lines.bench.length > 0 && <div style={{ ...SMALL, padding: '10px 18px 2px' }}>Bench</div>}
          {lines.bench.map(p => <PlayerLine key={p.id} player={p} bench />)}
        </>
      )}
    </div>
  );
}
