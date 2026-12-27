import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import DraftHeader from '../components/draft/DraftHeader';
import DraftPool from '../components/draft/DraftPool';
import ListSent from '../components/draft/ListSent';
import PoolFilters from '../components/draft/PoolFilters';
import PoolPressure from '../components/draft/PoolPressure';
import RankedList from '../components/draft/RankedList';
import SaveBar from '../components/draft/SaveBar';
import ScoringInfoModal from '../components/ScoringInfoModal';
import ErrorState from '../components/ui/ErrorState';
import { Icon } from '../components/UiIcons';
import { useDraftList } from '../hooks/useDraftList';
import { useLeagueConfig } from '../hooks/useLeagueConfig';
import { usePoolFilter } from '../hooks/usePoolFilter';
import { useRelaxationState } from '../hooks/useRelaxationState';
import { added, filled } from '../lib/draftList';

const NOBODY = [];

/** Before the season, in a draft league: the players I want, in order. */
export default function DraftScreen() {
  const { leagueId } = useParams();
  const navigate = useNavigate();
  const { status, deadline, players = NOBODY, list: mine, edit, saveNow, saving, savedAt, failed, retry } = useDraftList(leagueId);
  const list = mine ?? NOBODY;
  const { draftListSize: size, draftPositionCaps: caps } = useLeagueConfig(leagueId);
  const pressure = useRelaxationState(leagueId);
  const [sent, setSent] = useState(false);
  const [explained, setExplained] = useState(false);
  const taken = useMemo(() => new Set(list.map(p => p.id)), [list]);
  const { pool, bar } = usePoolFilter(players, taken);
  const leave = () => navigate(`/league/${leagueId}`);

  // The draft has run: from now on the team counts, not this list.
  useEffect(() => { if (status === 'done') navigate(`/league/${leagueId}`); }, [status, leagueId, navigate]);

  if (status === 'failed') return <ErrorState title="Could not load your draft list" onRetry={retry} />;
  if (status !== 'ready') {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center">
        <div className="text-[var(--mute)] text-[12px] font-bold animate-pulse">Loading Draft...</div>
      </div>
    );
  }
  if (sent) {
    return <ListSent title="Draft Submitted" text={`${list.length} players ranked. Lottery runs when the admin triggers it.`} list={list} onEdit={() => setSent(false)} onLeave={leave} />;
  }

  const full = list.length >= size;
  const empty = list.length === 0;
  const submit = async () => { if ((await saveNow({ always: true })).ok) setSent(true); };
  const small = 'hit-44 text-[length:var(--fs-micro)] font-black px-2.5 py-1 disabled:opacity-30 disabled:cursor-not-allowed active:scale-95 transition-transform';

  return (
    <div className="min-h-screen bg-[var(--bg)] flex flex-col">
      <DraftHeader list={list} deadline={deadline} onBack={leave} />
      <PoolPressure state={pressure} />
      <div className="flex flex-col flex-1 overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--rule)]">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[length:var(--fs-micro)] font-black text-[var(--mute)]">Your List — {list.length}/{size}</span>
              <button onClick={() => setExplained(true)} title="Scoring overview" className="hit-44"
                style={{
                  background: 'none', border: '1px solid var(--rule)', color: 'var(--mute)', fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-label)',
                  width: 18, height: 18, borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                }}>?</button>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => edit(l => filled(l, players, size, caps))} disabled={full}
                className={`${small} border border-[var(--rule)] text-[var(--mute)] bg-[var(--elev)]`}>
                <Icon name="bolt" /> Auto-Fill
              </button>
              <button onClick={submit} disabled={empty || saving} className={small}
                style={empty ? { background: 'var(--elev)', color: 'var(--mute)', border: '1px solid var(--rule)' } : { background: 'var(--positive)', color: 'var(--on-accent)' }}>
                {saving ? '...' : `Submit (${list.length})`}
              </button>
            </div>
          </div>
          <RankedList list={list} edit={edit} most={size} />
        </div>
        <div className="flex-1 flex flex-col overflow-hidden">
          <PoolFilters {...bar} />
          <DraftPool players={pool} nextPlace={list.length + 1} onAdd={full ? undefined : p => edit(l => added(l, p, size))} />
        </div>
      </div>
      <SaveBar savedAt={savedAt} failed={failed} saving={saving} empty={empty} onSubmit={submit}
        label={empty ? 'Add players to your list' : `Submit List (${list.length})`} />
      {explained && <ScoringInfoModal onClose={() => setExplained(false)} />}
    </div>
  );
}
