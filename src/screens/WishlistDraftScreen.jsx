import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import ListSent from '../components/draft/ListSent';
import PoolFilters from '../components/draft/PoolFilters';
import RankedList from '../components/draft/RankedList';
import ReleasePanel from '../components/draft/ReleasePanel';
import SaveBar from '../components/draft/SaveBar';
import WishlistPool from '../components/draft/WishlistPool';
import ErrorState from '../components/ui/ErrorState';
import WishlistInfoModal from '../components/WishlistInfoModal';
import { usePoolFilter } from '../hooks/usePoolFilter';
import { useWishlistDraft } from '../hooks/useWishlistDraft';
import { added } from '../lib/draftList';
import { whenDraftRuns } from '../lib/wishlistDraft';

const NOBODY = [];
const EMPTY = { targets: NOBODY, drops: NOBODY };
const some = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;

function Header({ round, saving, onSave, onExplain }) {
  return (
    <div className="sticky top-0 z-20" style={{ background: 'var(--card)', borderBottom: '1px solid var(--rule)', borderLeft: '4px solid var(--sport-marker, var(--accent))' }}>
      <div className="px-4 pt-3.5 pb-2.5 flex items-center justify-between gap-3">
        <div className="flex-1 text-center">
          <div className="fz-label" style={{ color: 'var(--mute)' }}>Wishlist Draft</div>
          <div className="flex items-center justify-center gap-2 mt-0.5">
            <div className="text-[16px] font-black tracking-tight" style={{ fontFamily: 'Archivo Black, sans-serif', color: 'var(--paper)' }}>Round {round.number}</div>
            <button onClick={onExplain} title="What is the Wishlist Draft?" className="hit-44"
              style={{
                width: 20, height: 20, borderRadius: '50%', border: '1px solid var(--rule)', background: 'var(--elev)', color: 'var(--mute)',
                fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              }}>?</button>
          </div>
        </div>
        <button onClick={onSave} disabled={saving}
          className="hit-44 text-[length:var(--fs-micro)] font-black shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
          style={{ background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', borderRadius: 'var(--radius)', padding: '6px 12px', cursor: 'pointer' }}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
      <div className="text-[var(--mute)] text-[length:var(--fs-micro)] text-center pb-2.5">{whenDraftRuns(round)}</div>
    </div>
  );
}

const CarriedOver = ({ from }) => (
  <div className="px-4 py-2 text-[length:var(--fs-micro)] font-bold border-b border-[var(--rule)]" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
    Carried over from round {from} — players you already own were removed. Review it and save to make it yours.
  </div>
);

/** Between rounds, in a draft league: who I want, in order, and who I am ready to lose for them. */
export default function WishlistDraftScreen() {
  const { leagueId } = useParams();
  const navigate = useNavigate();
  const { status, round, processed, squad = NOBODY, squadIds, players = NOBODY, owners, list, edit, saveNow, saving, savedAt, failed, retry } = useWishlistDraft(leagueId);
  const { targets, drops } = list ?? EMPTY;
  const [sent, setSent] = useState(false);
  const [explained, setExplained] = useState(false);
  const taken = useMemo(() => new Set([...squadIds, ...targets.map(p => p.id)]), [squadIds, targets]);
  const { pool, bar } = usePoolFilter(players, taken);
  const leave = () => navigate(`/league/${leagueId}`);

  if (status === 'failed') return <ErrorState title="Could not load your wishlist" onRetry={retry} />;
  if (status === 'loading' || (round && !list)) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center">
        <div className="text-[var(--mute)] text-[12px] font-bold animate-pulse">Loading Wishlist...</div>
      </div>
    );
  }
  if (!round) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex flex-col items-center justify-center px-6 gap-4 text-center">
        <div className="text-[var(--paper)] font-black text-lg">Wishlist Draft Unavailable</div>
        <div className="text-[var(--mute)] text-[12px]">There is nothing open for submissions in this league right now.</div>
        <button onClick={leave} className="hit-44 text-cyan text-[length:var(--fs-micro)] underline">Back to League</button>
      </div>
    );
  }

  const running = round.phase === 'running';
  if (running || processed || sent) {
    return (
      <ListSent
        title={running ? 'Draft Running' : 'Wishlist Submitted'}
        text={`${some(targets.length, 'target')} ranked, ${some(drops.length, 'player')} released for round ${round.number}. ${running ? 'Results land in a moment.' : `${whenDraftRuns(round)}.`}`}
        list={targets}
        locked={running ? 'Draft running — list locked' : processed && 'Round resolved — list locked'}
        onEdit={() => setSent(false)}
        onLeave={leave}
      />
    );
  }

  const editTargets = change => edit(l => { const next = change(l.targets); return next === l.targets ? l : { ...l, targets: next }; });
  const toggleDrop = id => edit(l => ({ ...l, drops: l.drops.includes(id) ? l.drops.filter(d => d !== id) : [...l.drops, id] }));
  const submit = async () => { if ((await saveNow({ always: true })).ok) setSent(true); };
  const empty = targets.length === 0 && drops.length === 0;

  return (
    <div className="min-h-screen bg-[var(--bg)] flex flex-col">
      <Header round={round} saving={saving} onSave={() => saveNow({ always: true })} onExplain={() => setExplained(true)} />
      {round.carriedOverFrom && <CarriedOver from={round.carriedOverFrom} />}
      <div className="flex flex-col flex-1 overflow-hidden">
        <ReleasePanel squad={squad} drops={drops} most={round.maxDrops} toggle={toggleDrop} />
        <div className="px-4 py-3 border-b border-[var(--rule)]">
          <div className="text-[length:var(--fs-micro)] font-black text-[var(--mute)] mb-2">Your Targets — {targets.length}/{round.maxTargets}</div>
          <RankedList list={targets} edit={editTargets} owners={owners} most={round.maxTargets} />
        </div>
        <div className="flex-1 flex flex-col overflow-hidden">
          <PoolFilters {...bar} />
          {/* A player of another manager can be wanted: the draft gives them to me only when that manager lets them go. */}
          <WishlistPool leagueId={leagueId} players={pool} owners={owners} nextPlace={targets.length + 1}
            onAdd={targets.length < round.maxTargets ? p => editTargets(l => added(l, p, round.maxTargets)) : undefined} />
        </div>
      </div>
      <SaveBar savedAt={savedAt} failed={failed} saving={saving} empty={empty} onSubmit={submit}
        label={empty ? 'Add targets or releases' : `Submit (${targets.length} targets, ${drops.length} releases)`} />
      {explained && <WishlistInfoModal onClose={() => setExplained(false)} />}
    </div>
  );
}
