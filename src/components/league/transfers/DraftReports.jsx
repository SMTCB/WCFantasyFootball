import { useState } from 'react';
import { useDraftReports } from '../../../hooks/useLeagueTransfers';
import { LoadingRows } from '../../Skeleton';
import ErrorState from '../../ui/ErrorState';
import { SMALL } from '../report/look';
import { Choice, Part } from '../stats/parts';
import { Fold, PickLog, Player, SubmittedLists, Table } from './draftTables';

const date = (at, month) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month, ...(month === 'long' && { year: 'numeric' }) });
const LIST = { margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6, fontSize: 'var(--fs-label)' };
const SUB = { ...SMALL, margin: 0, fontWeight: 700 };

function Order({ title, note, order, name }) {
  if (!order?.length) return null;
  return (
    <div>
      <h4 style={SUB}>{title}</h4>
      <ol style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', listStyle: 'none', margin: '6px 0', padding: 0, fontSize: 'var(--fs-label)' }}>
        {order.map((id, i) => <li key={id}><span style={{ color: 'var(--mute)' }}>{i + 1}.</span> {name(id)}</li>)}
      </ol>
      <p style={{ ...SMALL, margin: 0 }}>{note}</p>
    </div>
  );
}

// The players several managers wanted, by who got them.
function Contested({ bullets, name, players }) {
  const won = {};
  for (const b of bullets) if (b.player_id) (won[b.winner_id] ??= []).push(b);
  return Object.entries(won).sort(([a], [b]) => name(a).localeCompare(name(b))).map(([id, picks]) => (
    <div key={id}>
      <h4 style={{ ...SUB, marginBottom: 6 }}>{name(id)} · got {picks.length} player{picks.length === 1 ? '' : 's'} others wanted too</h4>
      <ul style={LIST}>
        {picks.map(b => <li key={b.player_id} style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}><Player id={b.player_id} players={players} /><span style={{ color: 'var(--mute)' }}>wanted by {b.wanted_by} manager{b.wanted_by === 1 ? '' : 's'}</span></li>)}
      </ul>
    </div>
  ));
}

function SeasonDraft({ report: r, lists, name, players }) {
  return (
    <>
      <p style={{ ...SMALL, margin: 0 }}>Season draft · {date(r.at, 'long')}</p>
      <h3 style={{ margin: 0, fontSize: 'var(--fs-body-lg)', lineHeight: 1.3 }}>{r.headline}</h3>
      {r.bullets.filter(b => b.text).map(b => <p key={b.text} style={{ margin: 0, fontSize: 'var(--fs-label)' }}>{b.text}</p>)}
      <Order title="Order of the first round, drawn by lot" order={r.snake_order} name={name} note="Every next round turns the order round, so nobody always goes first." />
      <PickLog title="Draft log: every pick" picks={r.pick_log} name={name} players={players} />
      <SubmittedLists title="Priority lists, as handed in" lists={lists.map(l => ({ user_id: l.user_id, wants: l.player_ids ?? [] }))} picks={r.pick_log} got="won" name={name} players={players} />
      <Contested bullets={r.bullets} name={name} players={players} />
      {r.allocations?.length > 0 && (
        <Fold title="Full draft results">
          <Table head={['Manager', 'Players', 'Gaps']} rows={r.allocations.map(a => [name(a.user_id), `${a.players?.length ?? 0}/15`, a.gaps > 0 ? `${a.gaps} missing` : '✓'])} />
          <p style={{ ...SMALL, margin: '6px 0 0' }}>{r.total_managers ?? r.allocations.length} managers · {r.contested_count ?? 0} contested player{r.contested_count === 1 ? '' : 's'}</p>
        </Fold>
      )}
    </>
  );
}

const STARTED_BY = { manual: 'run by the commissioner', auto: 'ran at the scheduled time', deadline: 'ran by itself 8 hours before kick-off' };
const FEW = 6;

function whyNot({ reason, detail, picked_by, owner_user_id }, name) {
  const by = id => (id ? ` by ${name(id)}` : '');
  if (reason === 'taken') return detail === 'picked_this_round' ? `taken earlier in this draft${by(picked_by)}` : `already owned${by(owner_user_id)}`;
  return {
    position_full: 'position already full', budget: 'over budget', club_cap: 'club limit reached',
    formation_reserve: 'kept a slot for the formation', not_reached: 'not reached, the squad was full first',
  }[reason] ?? 'not possible';
}

function Skipped({ log, name, players }) {
  const [all, setAll] = useState(false);
  const rows = log.filter(s => s.reason !== 'unknown_player').sort((a, b) => name(a.user_id).localeCompare(name(b.user_id)) || a.wishlist_rank - b.wishlist_rank);
  if (!rows.length) return null;
  return (
    <div>
      <h4 style={{ ...SUB, marginBottom: 6 }}>Wishes that did not come true</h4>
      <ul style={LIST}>
        {rows.slice(0, all ? undefined : FEW).map((s, i) => (
          <li key={i} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <b>{name(s.user_id)}</b><span style={{ color: 'var(--mute)' }}>#{s.wishlist_rank}</span><Player id={s.player_id} players={players} /><span style={{ color: 'var(--mute)' }}>{whyNot(s, name)}</span>
          </li>
        ))}
      </ul>
      {rows.length > FEW && <div style={{ marginTop: 8 }}><Choice on={all} onClick={() => setAll(!all)}>{all ? 'Show less' : `Show all ${rows.length}`}</Choice></div>}
    </div>
  );
}

function WishlistRound({ report: r, name, players }) {
  const lists = (r.submissions ?? []).map(s => ({ user_id: s.user_id, wants: s.target_ids ?? [], offers: s.drop_ids ?? [] }));
  return (
    <section style={{ borderTop: '1px solid var(--rule)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h3 style={{ margin: 0, fontSize: 'var(--fs-body)' }}>Wishlist draft, round {r.round_number ?? '—'} <span style={{ ...SMALL, fontWeight: 400 }}>· {[date(r.at, 'short'), STARTED_BY[r.trigger]].filter(Boolean).join(' · ')}</span></h3>
      {r.bullets.length ? (
        <Table head={['Manager', 'Wanted', 'Released', 'Gained']} rows={r.bullets.map(b => [name(b.user_id), b.requested ?? 0, b.released ?? 0, b.gained > 0 ? `+${b.gained}` : 0])} />
      ) : <p style={{ ...SMALL, margin: 0 }}>Nobody took part in this round.</p>}
      <Order title="Order of this round" order={r.order} name={name} note="The order moves on by one place each round, so nobody always has the same place." />
      <PickLog title="Every pick" picks={r.pick_log} name={name} players={players} />
      <SubmittedLists title="Wishlists, as handed in" lists={lists} picks={r.pick_log} got="gained" name={name} players={players} />
      <Skipped log={r.skip_log ?? []} name={name} players={players} />
      {r.formation_safety_net?.length > 0 && (
        <div style={{ padding: 10, border: '1px solid var(--gold)', borderRadius: 'var(--radius)' }}>
          <h4 style={{ ...SUB, marginBottom: 6 }}>Changed so that everybody can field a team</h4>
          <ul style={LIST}>
            {r.formation_safety_net.map(a => (
              <li key={`${a.user_id} ${a.player_id}`} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}><b>{name(a.user_id)}</b>{a.direction === 'released' ? 'released' : 'gained'}<Player id={a.player_id} players={players} /><span style={{ color: 'var(--mute)' }}>{a.position}</span></li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Reports({ leagueId }) {
  const { data, error, retry } = useDraftReports(leagueId);
  if (error) return <ErrorState title="Could not load the draft reports" onRetry={retry} />;
  if (!data) return <LoadingRows rows={4} />;
  const shared = { players: data.players, name: id => data.users[id]?.username ?? 'Manager' };
  return (
    <>
      {data.season && <SeasonDraft report={data.season} lists={data.lists} {...shared} />}
      {data.rounds.map(r => <WishlistRound key={r.id} report={r} {...shared} />)}
    </>
  );
}

// How the drafts of this league went: who chose when, what everybody asked for and why somebody missed out.
export default function DraftReports({ leagueId }) {
  const [open, setOpen] = useState(false);
  return (
    <Part title="How the drafts went" accent="var(--gold)" right={<Choice on={open} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'}</Choice>}>
      {open && <Reports leagueId={leagueId} />}
    </Part>
  );
}
