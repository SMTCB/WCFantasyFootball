// The form with which a league admin makes a bet. LeagueScreen imports HubShared itself,
// so nothing here may: see the import rule in CLAUDE.md.
import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { answersOf, questionFor, titleFor, whatIsMissing } from '../../lib/leagueBets';
import { toLocalInput } from '../../lib/wishlistDraft';
import { useBetChoices } from '../../hooks/useBetChoices';
import { AnswersPreview, LinePicker, MatchPicker, Named, OwnWords, PickedType, Step, TypePicker } from './admin/BetForm';
import { BetPlayerPicker } from './admin/BetPlayerPicker';
import { MONO } from './admin/look';

const small = { fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' };
const STEP_3 = { players: 'Select players', own_words: 'Write options', over_under: 'Set the line', yes_no: 'Yes / no bet', minutes: 'Goal interval' };
// null: not filled in by hand, so it follows the round and the match.
const EMPTY = { match: null, line: '2.5', words: ['', '', '', '', '', ''], chosen: [], deadline: null, from: null, to: null, title: null, question: null, reward: '5', rewardType: 'points' };

/** Puts the bet in the league, unless the same one is still running. */
async function saveBet(leagueId, type, bet) {
  const { data: template, error: unread } = await supabase.from('bet_templates').select('id').eq('slug', type.slug).maybeSingle();
  if (unread) throw new Error(`The bet could not be created: ${unread.message}`);
  // Your own question can run as often as you like.
  if (template && type.slug !== 'free_bet') {
    let same = supabase.from('bet_instances').select('id, title').eq('league_id', leagueId).eq('template_id', template.id).in('status', ['upcoming', 'open', 'closed']);
    same = bet.scope_ref ? same.eq('scope_ref', bet.scope_ref) : same.is('scope_ref', null);
    const { data: running, error } = await same.limit(1).maybeSingle();
    if (error) throw new Error(`The bet could not be created: ${error.message}`);
    if (running) throw new Error(`An active "${type.label}" bet already exists ("${running.title}"). Resolve or cancel it first.`);
  }
  const { error } = await supabase.from('bet_instances').insert({ ...bet, league_id: leagueId, template_id: template?.id ?? null, scope_type: type.scopeType });
  if (error) throw new Error(error.message);
}

export default function BetCreatorPanel({ leagueId, tournamentId, onCreated, commLoading, setCommMsg }) {
  const [type, setType] = useState(null);
  const [openGroups, setOpenGroups] = useState(new Set(['match']));
  const [filled, setFilled] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const fill = part => setFilled(was => ({ ...was, ...part }));
  const { match, line, words, reward, rewardType } = filled;

  const { round, players, retry } = useBetChoices({ leagueId, tournamentId, type, match, from: filled.from, to: filled.to });

  const pickType = t => { setType(t); setFilled(EMPTY); };
  const toggleGroup = key => setOpenGroups(was => {
    const next = new Set(was);
    if (!next.delete(key)) next.add(key);
    return next;
  });

  if (!type) return <TypePicker onPick={pickType} openGroups={openGroups} onToggleGroup={toggleGroup} />;

  const wholeRound = type.scopeType === 'matchday';
  const [from, to, deadline] = [filled.from ?? toLocalInput(round.first), filled.to ?? toLocalInput(round.last), filled.deadline ?? toLocalInput(round.deadline)];
  const title = filled.title ?? titleFor(type, match);
  const question = filled.question ?? questionFor(type, match, line);
  // Only players that belong to this match, or these dates, count.
  const chosen = filled.chosen.filter(c => players.list.some(p => p.id === c.key));
  const answers = answersOf(type, { match, line, words, players: chosen });
  const startsAt = wholeRound ? (players.status === 'ready' ? players.firstMatchAt : undefined) : match?.kickoff_at;
  const missing = whatIsMissing(type, { match, line, answers, deadline, startsAt, title, reward });
  const ready = !missing.length && !saving && !commLoading && !(wholeRound && !startsAt);

  const create = async () => {
    setSaving(true);
    setCommMsg(null);
    try {
      if (!question.trim()) throw new Error('Enter a question/prompt.');
      if (new Date(deadline) <= new Date()) throw new Error('Picks would already be closed. Set a later date.');
      await saveBet(leagueId, type, {
        title: title.trim(), prompt: question.trim(), options: answers, deadline_at: new Date(deadline).toISOString(),
        reward_value: Number(reward), reward_type: rewardType, scope_ref: match?.id ?? null,
      });
      setCommMsg({ type: 'ok', text: `✓ "${title.trim()}" created with ${answers.length} options.` });
      pickType(null);
      onCreated?.();
    } catch (e) {
      setCommMsg({ type: 'err', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PickedType type={type} onChange={() => pickType(null)} />

      <div>
        <Step>2 · {wholeRound ? 'Dates & reward' : 'Deadline & reward'}</Step>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {wholeRound && (
            <>
              <Named label="First match"><input type="datetime-local" value={from} onChange={e => fill({ from: e.target.value })} className="ffl-input" /></Named>
              <Named label="Last match"><input type="datetime-local" value={to} onChange={e => fill({ to: e.target.value })} className="ffl-input" /></Named>
            </>
          )}
          <Named label={wholeRound ? 'Picks close' : 'DEADLINE'}>
            <input type="datetime-local" value={deadline} onChange={e => fill({ deadline: e.target.value })} className="ffl-input" style={{ color: deadline ? 'var(--paper)' : 'var(--danger)' }} />
          </Named>
          <div>
            <div style={{ ...small, marginBottom: 5 }}>Reward</div>
            <div style={{ display: 'flex', gap: 5 }}>
              <input type="number" aria-label="Reward" value={reward} onChange={e => fill({ reward: e.target.value })} min="1" className="ffl-input" style={{ width: 80 }} />
              <select aria-label="Paid in" value={rewardType} onChange={e => fill({ rewardType: e.target.value })} className="ffl-input">
                <option value="points">pts</option>
                <option value="budget">€M</option>
              </select>
            </div>
          </div>
        </div>
        {deadline && <div style={{ ...small, marginTop: 5 }}>{wholeRound ? 'Set from the next round. Change if needed.' : 'Deadline auto-set from next matchday · adjust if needed'}</div>}
      </div>

      <div>
        <Step>3 · {STEP_3[type.asks] ?? 'Select match'}</Step>
        {type.asks !== 'own_words' && !wholeRound && <MatchPicker round={round} match={match} onPick={m => fill({ match: m })} required={!!type.needsFixture} onRetry={retry} />}
        {type.asks === 'over_under' && <LinePicker line={line} onLine={v => fill({ line: v })} />}
        {type.asks === 'players' && <BetPlayerPicker type={type} players={players} chosen={chosen} onChosen={list => fill({ chosen: list })} onRetry={retry} />}
        {type.asks === 'own_words' ? <OwnWords words={words} onWords={list => fill({ words: list })} /> : type.asks !== 'players' && <AnswersPreview answers={answers} />}
      </div>

      <div>
        <Step>4 · TITLE &amp; QUESTION</Step>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <input type="text" aria-label="Title" value={title} onChange={e => fill({ title: e.target.value })} placeholder="Bet title (auto-filled)" className="ffl-input ffl-input--sm" style={{ color: title ? 'var(--paper)' : 'var(--danger)' }} />
          <textarea aria-label="Question" value={question} onChange={e => fill({ question: e.target.value })} placeholder="Question shown to players (auto-filled)" rows={2} className="ffl-input ffl-input--sm" />
        </div>
      </div>

      <div>
        {missing.length > 0 && <div style={{ ...small, marginBottom: 7 }}>{missing.map(m => `· ${m}`).join('  ')}</div>}
        <div style={{ display: 'flex', gap: 6, alignItems: 'stretch' }}>
          <div style={{ ...small, flex: 1, padding: '9px 12px', background: 'var(--bg)', border: '1px solid var(--rule)', color: ready ? 'var(--paper)' : 'var(--mute)', display: 'flex', alignItems: 'center' }}>{answers.length} OPTIONS</div>
          <button onClick={create} disabled={!ready} style={{ background: 'transparent', border: `1px solid ${ready ? 'var(--accent)' : 'var(--rule)'}`, color: ready ? 'var(--accent)' : 'var(--mute)', fontFamily: MONO, fontSize: 'var(--fs-label)', padding: '0 16px', cursor: ready ? 'pointer' : 'not-allowed', flexShrink: 0, whiteSpace: 'nowrap' }}>
            {saving ? 'Creating…' : 'CREATE BET ↯'}
          </button>
        </div>
      </div>
    </div>
  );
}
