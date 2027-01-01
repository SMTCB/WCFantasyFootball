import { useState } from 'react';
import { useRoundReport } from '../../hooks/useRoundReport';
import { roundCard } from '../../lib/resultCard';
import { roundNo } from '../../lib/roundReport';
import { Icon, IconHourglass } from '../UiIcons';
import { LoadingRows } from '../Skeleton';
import ShareResult from '../ShareResult';
import { Btn } from '../bets/pieces';
import ErrorState from '../ui/ErrorState';
import { mgrHue, mgrMono } from './HubConstants';
import { HubSectionLabel, MgrTag } from './HubShared';
import ManagerLine, { Columns } from './report/ManagerLine';
import Matches from './report/Matches';
import RoundPicker from './report/RoundPicker';
import TeamOfRound from './report/TeamOfRound';

function Nothing({ icon, title, children }) {
  return (
    <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--mute)' }}>
      <div style={{ fontSize: 'var(--fs-title)', marginBottom: 8 }}>{icon}</div>
      <div style={{ fontWeight: 700, color: 'var(--paper)' }}>{title}</div>
      <p style={{ fontSize: 'var(--fs-label)', lineHeight: 1.5, maxWidth: 300, margin: '6px auto 0' }}>{children}</p>
    </div>
  );
}

// The Recap tab of a league: every round that has started, who came where, and which players did it.
export default function RecapView({ leagueId, leagueName, tournamentId, members, currentUser, h2hEnabled = false }) {
  const { rounds, round, pick, lines, fixtures, running, duelPoints, failed, retry } = useRoundReport({ leagueId, tournamentId, h2h: h2hEnabled });
  const [open, setOpen] = useState(null); // `${round} ${user}`: another round starts with every team closed
  const member = id => members?.find(m => m.user_id === id);
  const nameOf = line => member(line.squad.user_id)?.users?.username || 'Unknown';
  const [card, setCard] = useState(null); // the round as a picture, while I look at it
  const over = !running && !failed && lines?.some(l => l.points !== null);

  if (failed && !round) return <ErrorState title="Could not load the rounds" onRetry={retry} />;
  if (!rounds) return <div style={{ padding: 24 }}><LoadingRows rows={5} /></div>;
  if (!rounds.length) return <Nothing icon={<Icon name="clipboard" />} title="No round played yet">The recap comes once the deadline of the first round has passed.</Nothing>;

  return (
    <div className="lg:grid lg:grid-cols-[1fr_380px]" style={{ flex: 1, minHeight: 0 }}>
      <section style={{ minWidth: 0, borderRight: '1px solid var(--rule)' }}>
        <HubSectionLabel label={`Round ${roundNo(round)}${running ? ' · in progress' : ''}`} tone="var(--gold)"
          right={over && <Btn kind="gold" small onClick={() => setCard(roundCard({ league: leagueName, round: roundNo(round), people: lines.map(l => ({ name: nameOf(l), points: l.points === null ? null : Math.round(l.points) })) }))}>Share</Btn>} />
        {card && <ShareResult card={card} title="Share this round" onClose={() => setCard(null)} />}
        <RoundPicker rounds={rounds} round={round} running={running} onPick={pick} />
        {failed && <ErrorState title="Could not load this round" onRetry={retry} />}
        {!failed && !lines && <div style={{ padding: 16 }}><LoadingRows /></div>}
        {lines && !lines.some(l => l.points !== null) && <Nothing icon={<IconHourglass size={28} />} title="No points yet">Points are counted after each match.</Nothing>}
        {lines?.some(l => l.points !== null) && (
          <>
            <Columns h2h={h2hEnabled} />
            {lines.map((line, i) => {
              const id = line.squad.user_id, key = `${round} ${id}`;
              const name = nameOf(line);
              return (
                <div key={key}>
                  <ManagerLine
                    line={line} place={i + 1} name={name} tag={<MgrTag mono={mgrMono(name)} hue={mgrHue(name)} />}
                    total={member(id)?.total_points} h2h={h2hEnabled} duelPoints={duelPoints[id]} running={running} isMe={id === currentUser?.id}
                    open={open === key} onToggle={() => setOpen(open === key ? null : key)}
                  />
                  {open === key && <TeamOfRound line={line} round={round} fixtures={fixtures} />}
                </div>
              );
            })}
          </>
        )}
      </section>
      <aside style={{ background: 'var(--card)', paddingBottom: 32 }}>
        <HubSectionLabel label="Fixtures" sub={`Round ${roundNo(round)}`} />
        {fixtures && <Matches fixtures={fixtures} />}
      </aside>
    </div>
  );
}
