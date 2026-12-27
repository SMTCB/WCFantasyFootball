import { useLeagueStats } from '../../hooks/useLeagueStats';
import { LoadingRows } from '../Skeleton';
import ErrorState from '../ui/ErrorState';
import { mgrHue, mgrMono } from './HubConstants';
import { MgrTag } from './HubShared';
import Bench from './stats/Bench';
import BestRounds from './stats/BestRounds';
import Captains from './stats/Captains';
import { HEAD, SMALL } from './stats/look';
import { Part } from './stats/parts';
import Progress from './stats/Progress';
import SeasonTotals from './stats/SeasonTotals';
import { ManagerValue, PlayerValue } from './stats/Value';

function Head({ head: { total, average, leader, rounds } }) {
  return (
    <div style={{ background: 'var(--card)', borderBottom: '1px solid var(--rule)' }}>
      <div style={{ ...SMALL, padding: '14px 18px 0' }}>{rounds ? `${rounds} round${rounds === 1 ? '' : 's'} counted` : 'No round counted yet'}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
        {[['Total', total.toLocaleString(), 'var(--paper)'], ['Average', average, 'var(--accent)'], ['Leader', leader, 'var(--gold-text)']].map(([what, value, color]) => (
          <div key={what} style={{ padding: '10px 18px 14px' }}>
            <div style={SMALL}>{what}</div>
            <div className="num" style={{ fontFamily: HEAD, fontSize: 'var(--fs-title)', color }}>{value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// The Stats tab of a league.
export default function StatsView({ leagueId, currentUser }) {
  const { numbers, failed, retry } = useLeagueStats(leagueId);
  if (failed) return <ErrorState title="Could not load the statistics" onRetry={retry} />;
  if (!numbers) return <div style={{ padding: 24 }}><LoadingRows rows={6} /></div>;

  const { head, progress, totals, best, captains, bench, managerValue, playerValue } = numbers;
  const shared = { meId: currentUser?.id, tag: name => <MgrTag mono={mgrMono(name)} hue={mgrHue(name)} /> };
  return (
    <div style={{ background: 'var(--bg)' }}>
      <Head head={head} />
      <Part title="Score progression" accent="var(--purple)" note="Points of the players, round by round. The steeper the line, the better the round."><Progress progress={progress} {...shared} /></Part>
      <Part title="Points by position" accent="var(--accent)" note="The season total of everybody, and where it came from. Bets and points from trades have their own colour."><SeasonTotals totals={totals} {...shared} /></Part>
      <div className="lg:grid lg:grid-cols-2">
        <Part title="Best single round" accent="var(--danger)"><BestRounds best={best} {...shared} /></Part>
        <Part title="Captaincy" accent="var(--gold)" note="How often the captain scored at least as much as every other starter. Tap a round to see why. Only finished rounds count."><Captains captains={captains} {...shared} /></Part>
        <Part title="Points per £M" accent="var(--purple)" note="Season points for each million the eleven costs today."><ManagerValue managers={managerValue} {...shared} /></Part>
        <PlayerValue players={playerValue} />
      </div>
      <Part title="Points left on the bench" accent="var(--positive)" note="What the best eleven from the same players would have had on top. 0 is a perfect choice. Only finished rounds count."><Bench bench={bench} {...shared} /></Part>
    </div>
  );
}
