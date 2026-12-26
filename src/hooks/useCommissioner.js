import { useState, useCallback } from 'react';
import { supabase, FUNCTIONS_BASE } from '../lib/supabase';

async function invokeEdgeFunction(fnName, body) {
  if (!FUNCTIONS_BASE) return { data: null, error: { message: 'Supabase not configured' } };
  let session = null;
  try {
    const { data } = await supabase.auth.getSession();
    session = data?.session ?? null;
  } catch { /* network/token-store failure — fall through to anon key */ }
  const token = session?.access_token ?? import.meta.env.VITE_SUPABASE_ANON_KEY;
  const res = await fetch(`${FUNCTIONS_BASE}/${fnName}`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body:    JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = `${fnName} failed`;
    try { const b = await res.json(); msg = b?.error ?? msg; } catch { /* ignore */ }
    return { data: null, error: { message: msg } };
  }
  try {
    const data = await res.json();
    return { data: data ?? {}, error: null };
  } catch {
    return { data: null, error: { message: 'Invalid response from server' } };
  }
}


export function useCommissioner(leagueId, tournamentId, onLeagueUpdated) {
  // ── Shared state ─────────────────────────────────────────────────────────
  const [commLoading, setCommLoading] = useState(false);
  const [commMsg,     setCommMsg]     = useState(null);

  // ── Transfer window ───────────────────────────────────────────────────────
  const [windowOpensAt,   setWindowOpensAt]   = useState('');
  const [windowClosesAt,  setWindowClosesAt]  = useState('');
  const [windowTransfers, setWindowTransfers] = useState('');

  // ── Draft ─────────────────────────────────────────────────────────────────
  const [draftDeadline, setDraftDeadline] = useState('');

  // ── Score recalc ──────────────────────────────────────────────────────────
  const [scoreFixtureId, setScoreFixtureId] = useState('');


  // ── Bet resolution ────────────────────────────────────────────────────────
  const [openBets,                 setOpenBets]                 = useState([]);
  const [resolutionBetsLoading,    setResolutionBetsLoading]    = useState(false);
  const [allBets,                  setAllBets]                  = useState([]);
  const [allBetsLoading,           setAllBetsLoading]           = useState(false);
  const [selectedBetForResolution, setSelectedBetForResolution] = useState(null);
  // Multi-select: array of selected answer keys (empty = nothing selected)
  const [betResolutionAnswers,     setBetResolutionAnswers]     = useState([]);
  const [betSubmissions,           setBetSubmissions]           = useState([]);
  const [answerGrouped,            setAnswerGrouped]            = useState({});
  const [betPickCount,             setBetPickCount]             = useState(0);

  // Toggle a single answer key in/out of the selection
  const toggleBetResolutionAnswer = useCallback((key) => {
    setBetResolutionAnswers(prev =>
      prev.includes(key) ? prev.filter(a => a !== key) : [...prev, key]
    );
  }, []);

  // ── Action wrapper ────────────────────────────────────────────────────────
  const commAction = useCallback(async (fn) => {
    setCommLoading(true);
    setCommMsg(null);
    try {
      await fn();
    } catch (e) {
      setCommMsg({ type: 'err', text: e.message || 'Action failed' });
    } finally {
      setCommLoading(false);
    }
  }, []);

  // ── Transfer window ───────────────────────────────────────────────────────
  const openTransferWindow = useCallback(() => commAction(async () => {
    const opens  = windowOpensAt  ? new Date(windowOpensAt).toISOString()  : new Date().toISOString();

    // A blank Close field used to default to a flat +48h regardless of fixture
    // timing, which could leave a "standard" window open straight through a
    // live match (no live-lock warning like the emergency/unlimited window has).
    // Cap the default to the tournament's next kickoff — the same instant the
    // natural (non-manual) matchday window closes — so a manually-opened window
    // doesn't behave differently from the auto-managed one.
    let closes;
    if (windowClosesAt) {
      closes = new Date(windowClosesAt).toISOString();
    } else {
      const fortyEightH = new Date(Date.now() + 48 * 3600 * 1000);
      let nextKickoff = null;
      if (tournamentId) {
        const { data } = await supabase
          .from('fixtures')
          .select('kickoff_at')
          .eq('tournament_id', tournamentId)
          .eq('status', 'scheduled')
          .gt('kickoff_at', new Date().toISOString())
          .order('kickoff_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        nextKickoff = data?.kickoff_at ?? null;
      }
      if (nextKickoff) {
        const kickoff = new Date(nextKickoff);
        closes = (kickoff < fortyEightH ? kickoff : fortyEightH).toISOString();
      } else {
        closes = fortyEightH.toISOString();
      }
    }

    const { error } = await supabase.from('transfer_windows').insert({
      league_id:           leagueId,
      opens_at:            opens,
      closes_at:           closes,
      transfers_remaining: windowTransfers ? Number(windowTransfers) : null,
    });
    if (error) throw new Error(error.message);
    await supabase.from('leagues').update({ transfers_open: true }).eq('id', leagueId);
    setCommMsg({ type: 'ok', text: 'Transfer window opened.' });
  }), [commAction, leagueId, tournamentId, windowOpensAt, windowClosesAt, windowTransfers]);

  const closeTransferWindow = useCallback(() => commAction(async () => {
    const { error } = await supabase.from('transfer_windows')
      .update({ closes_at: new Date().toISOString() })
      .eq('league_id', leagueId)
      .gt('closes_at', new Date().toISOString());
    if (error) throw new Error(error.message);
    await supabase.from('leagues').update({ transfers_open: false }).eq('id', leagueId);
    setCommMsg({ type: 'ok', text: 'Transfer window closed.' });
  }), [commAction, leagueId]);

  // ── Score recalculation ───────────────────────────────────────────────────
  const triggerScores = useCallback(() => commAction(async () => {
    const { data, error } = await invokeEdgeFunction('calculate-scores', { fixture_id: scoreFixtureId });
    if (error) throw new Error(error.message);
    setCommMsg({ type: 'ok', text: `Scores updated — ${data?.updated_squads ?? 0} squads, ${data?.player_stats ?? 0} player stats.` });
  }), [commAction, scoreFixtureId]);

  // Score every finished fixture in the most recently completed round — no
  // need for the commissioner to look up individual fixture IDs manually.
  const triggerScoresLatestRound = useCallback(() => commAction(async () => {
    if (!tournamentId) throw new Error('No tournament configured for this league.');
    const { data: fixtures } = await supabase
      .from('fixtures')
      .select('id, matchday_id')
      .eq('tournament_id', tournamentId)
      .eq('status', 'finished')
      .order('kickoff_at', { ascending: false })
      .limit(30);
    if (!fixtures?.length) throw new Error('No finished fixtures found for this tournament.');
    const latestMD    = fixtures[0].matchday_id;
    const roundFix    = fixtures.filter(f => f.matchday_id === latestMD);
    let totalSquads = 0, totalStats = 0;
    for (const f of roundFix) {
      const { data } = await invokeEdgeFunction('calculate-scores', { fixture_id: f.id });
      if (data) { totalSquads += data.updated_squads ?? 0; totalStats += data.player_stats ?? 0; }
    }
    setCommMsg({ type: 'ok', text: `${latestMD} scored — ${roundFix.length} fixtures, ${totalSquads} squads, ${totalStats} stats.` });
  }), [commAction, tournamentId]);

  // ── Draft deadline ────────────────────────────────────────────────────────
  const setLeagueDraftDeadline = useCallback(() => commAction(async () => {
    if (!draftDeadline) throw new Error('Enter a deadline date/time.');
    const { error } = await supabase.from('leagues')
      .update({ draft_deadline: new Date(draftDeadline).toISOString() })
      .eq('id', leagueId);
    if (error) throw new Error(error.message);
    setCommMsg({ type: 'ok', text: 'Draft deadline set.' });
    // Refresh parent league data so the season stepper advances to stage 2.
    onLeagueUpdated?.();
  }), [commAction, leagueId, draftDeadline, onLeagueUpdated]);

  // ── Archive / reactivate (B-13) ───────────────────────────────────────────
  // Archiving pauses background jobs (scoring, matchday sync, drafts) for a
  // league that's finished or dormant — it does not delete anything.
  const archiveLeague = useCallback(() => commAction(async () => {
    const { error } = await supabase.from('leagues')
      .update({ archived: true, archived_at: new Date().toISOString() })
      .eq('id', leagueId);
    if (error) throw new Error(error.message);
    setCommMsg({ type: 'ok', text: 'League archived — background jobs (scoring, matchday sync, drafts) are now skipped for this league.' });
    onLeagueUpdated?.();
  }), [commAction, leagueId, onLeagueUpdated]);

  const unarchiveLeague = useCallback(() => commAction(async () => {
    const { error } = await supabase.from('leagues')
      .update({ archived: false, archived_at: null })
      .eq('id', leagueId);
    if (error) throw new Error(error.message);
    setCommMsg({ type: 'ok', text: 'League reactivated — background jobs resume from the current round (no catch-up scoring for rounds missed while archived).' });
    onLeagueUpdated?.();
  }), [commAction, leagueId, onLeagueUpdated]);

  // ── Run draft allocation ──────────────────────────────────────────────────
  const triggerDraftAllocation = useCallback(() => commAction(async () => {
    const { data, error } = await invokeEdgeFunction('run-draft-lottery', { league_id: leagueId });
    if (error) throw new Error(error.message);
    if (data?.skipped) {
      setCommMsg({ type: 'ok', text: 'Draft already processed — no new allocation needed.' });
      return;
    }
    const managed = data?.managersProcessed ?? 0;
    const contested = data?.contestedPlayers ?? 0;
    const incomplete = data?.incomplete?.length ?? 0;
    setCommMsg({
      type: 'ok',
      text: `Allocation complete — ${managed} squad${managed !== 1 ? 's' : ''} allocated, ${contested} conflict${contested !== 1 ? 's' : ''} resolved${incomplete > 0 ? `, ${incomplete} incomplete` : ''}.`,
    });
  }), [commAction, leagueId]);

  // ── Run knockout draft allocation ─────────────────────────────────────────────
  const triggerKnockoutAllocation = useCallback(() => commAction(async () => {
    const { data, error } = await invokeEdgeFunction('run-draft-lottery', { league_id: leagueId, phase: 'knockout' });
    if (error) throw new Error(error.message);
    if (data?.skipped) {
      setCommMsg({ type: 'ok', text: 'Knockout draft already processed — no new allocation needed.' });
      return;
    }
    const managed = data?.managersProcessed ?? 0;
    const contested = data?.contestedPlayers ?? 0;
    const incomplete = data?.incomplete?.length ?? 0;
    setCommMsg({
      type: 'ok',
      text: `Knockout allocation complete — ${managed} squad${managed !== 1 ? 's' : ''} allocated, ${contested} conflict${contested !== 1 ? 's' : ''} resolved${incomplete > 0 ? `, ${incomplete} incomplete` : ''}.`,
    });
  }), [commAction, leagueId]);

  // ── Fetch bets available for commissioner action (open + resolved for override) ──
  const fetchOpenBets = useCallback(async () => {
    if (!leagueId) return;
    setResolutionBetsLoading(true);
    try {
      const { data, error } = await supabase
        .from('bet_instances')
        .select('*')
        .eq('league_id', leagueId)
        .not('status', 'in', '("cancelled")')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setOpenBets(data || []);
    } catch (err) {
      console.error('Failed to fetch open bets:', err);
    } finally {
      setResolutionBetsLoading(false);
    }
  }, [leagueId]);

  // ── Fetch ALL bets (history view) — all statuses, with per-answer pick breakdown ──
  const fetchAllBets = useCallback(async () => {
    if (!leagueId) return;
    setAllBetsLoading(true);
    try {
      const { data: instances, error } = await supabase
        .from('bet_instances')
        .select('*')
        .eq('league_id', leagueId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      if (!instances?.length) { setAllBets([]); return; }

      const ids = instances.map(b => b.id);
      // Answers to an open bet are private until it closes; the counts are not.
      const [{ data: subs }, { data: counts }] = await Promise.all([
        supabase
          .from('bet_submissions')
          .select('bet_instance_id, answer, is_correct, squads!squad_id(users!user_id(username))')
          .in('bet_instance_id', ids),
        supabase.rpc('bet_pick_counts', { p_league_id: leagueId }),
      ]);
      const picks = Object.fromEntries((counts ?? []).map(c => [c.bet_instance_id, c.picks]));

      // Build per-bet stats: total picks, winner count, picks grouped by answer key
      const statMap = {};
      (subs || []).forEach(s => {
        if (!statMap[s.bet_instance_id]) {
          statMap[s.bet_instance_id] = { total: 0, winners: 0, byAnswer: {} };
        }
        statMap[s.bet_instance_id].total++;
        if (s.is_correct) statMap[s.bet_instance_id].winners++;
        const name = s.squads?.users?.username ?? '—';
        if (!statMap[s.bet_instance_id].byAnswer[s.answer]) {
          statMap[s.bet_instance_id].byAnswer[s.answer] = [];
        }
        statMap[s.bet_instance_id].byAnswer[s.answer].push(name);
      });

      setAllBets(instances.map(b => {
        const stats = statMap[b.id] ?? { total: 0, winners: 0, byAnswer: {} };
        const total = picks[b.id] ?? stats.total;
        return { ...b, stats: { ...stats, total, hidden: total - stats.total } };
      }));
    } catch (err) {
      console.error('[fetchAllBets] failed:', err);
    } finally {
      setAllBetsLoading(false);
    }
  }, [leagueId]);

  // Wizard-driven create: accepts pre-assembled data so wizard state doesn't
  // need to be synced into hook state before calling.
  const createBetFromData = useCallback((data) => commAction(async () => {
    const { title, prompt, deadline, rewardValue, scopeType, scopeRef, templateId, options } = data;
    if (!title)           throw new Error('Enter a bet title.');
    if (!prompt)          throw new Error('Enter a bet prompt.');
    if (!deadline)        throw new Error('Set a deadline.');
    if (!options || options.length < 2) throw new Error('Add at least 2 answer options.');

    // Look up the real UUID for this template slug (templateId is a slug string like 'match_result')
    let resolvedTemplateId = null;
    if (templateId) {
      const { data: tmpl } = await supabase
        .from('bet_templates')
        .select('id')
        .eq('slug', templateId)
        .maybeSingle();
      resolvedTemplateId = tmpl?.id ?? null;
    }

    const { error } = await supabase.from('bet_instances').insert({
      league_id:    leagueId,
      template_id:  resolvedTemplateId,
      title,
      prompt,
      options,
      deadline_at:  new Date(deadline).toISOString(),
      reward_value: Number(rewardValue) || 5,
      reward_type:  'points',
      scope_type:   scopeType || 'matchday',
      scope_ref:    scopeRef || null,
      status:       'open',
    });
    if (error) throw new Error(error.message);
    setCommMsg({ type: 'ok', text: 'Bet created and published to the league.' });
    await Promise.all([fetchOpenBets(), fetchAllBets()]);
  }), [commAction, leagueId, fetchOpenBets, fetchAllBets]);

  // ── Bet resolution ────────────────────────────────────────────────────────
  const fetchBetSubmissions = useCallback(async (betId) => {
    if (!betId) { setBetSubmissions([]); setAnswerGrouped({}); setBetPickCount(0); return; }
    try {
      const [{ data, error }, { data: counts }] = await Promise.all([
        supabase
          .from('bet_submissions')
          .select('answer, user_id, squads!squad_id(users!user_id(username))')
          .eq('bet_instance_id', betId),
        supabase.rpc('bet_pick_counts', { p_league_id: leagueId }),
      ]);
      if (error) throw error;
      setBetPickCount(counts?.find(c => c.bet_instance_id === betId)?.picks ?? data?.length ?? 0);
      setBetSubmissions(data || []);
      const grouped = {};
      (data || []).forEach(sub => {
        if (!grouped[sub.answer]) grouped[sub.answer] = [];
        grouped[sub.answer].push(sub.squads?.users?.username || 'Unknown');
      });
      setAnswerGrouped(grouped);
    } catch (err) {
      console.error('Failed to fetch submissions:', err);
    }
  }, [leagueId]);

  const voidBet = useCallback((betInstanceId) => commAction(async () => {
    const { data, error } = await supabase.rpc('void_bet', { p_instance_id: betInstanceId });
    if (error) throw new Error(error.message);
    if (data?.ok === false) throw new Error(data.error || 'Void failed');
    setCommMsg({ type: 'ok', text: `Bet voided — ${data?.submissions_cleared ?? 0} picks cleared.` });
    setSelectedBetForResolution(null);
    setBetSubmissions([]);
    setAnswerGrouped({});
    await Promise.all([fetchOpenBets(), fetchAllBets()]);
  }), [commAction, fetchOpenBets, fetchAllBets]);

  // Shared resolution helper — accepts an array of winning answer keys.
  // Pass [] for a "no winner" resolution (valid bet, 0 pts awarded).
  const _doResolve = useCallback((answers) => commAction(async () => {
    if (!selectedBetForResolution) throw new Error('Select a bet to resolve.');
    const { data, error } = await supabase.rpc('resolve_bet', {
      p_instance_id: selectedBetForResolution.id,
      p_answers:     answers,
    });
    if (error) throw new Error(error.message);
    if (data?.ok === false) {
      const msg = data.error === 'BET_CANCELLED' ? 'This bet was cancelled, so it cannot be settled.'
                : data.error === 'BET_STILL_OPEN'   ? 'Bet deadline has not passed yet — close the bet first.'
                : data.error === 'UNAUTHORIZED'     ? 'Only the commissioner can resolve bets.'
                : (data.error || 'Failed to resolve bet');
      throw new Error(msg);
    }
    const winners = data?.winners ?? 0;
    const noWinner = answers.length === 0;
    const wasOverride = selectedBetForResolution?.status === 'resolved';
    setCommMsg({
      type: 'ok',
      text: noWinner
        ? `${wasOverride ? 'Override applied' : 'Resolved'} — no winner — ${data?.total ?? 0} picks graded.`
        : `${wasOverride ? 'Override applied' : 'Resolved'} — ${winners} manager${winners !== 1 ? 's' : ''} correct out of ${data?.total ?? 0}.`,
    });
    setBetResolutionAnswers([]);
    setSelectedBetForResolution(null);
    setBetSubmissions([]);
    setAnswerGrouped({});
    await Promise.all([fetchOpenBets(), fetchAllBets()]);
  }), [commAction, selectedBetForResolution, fetchOpenBets, fetchAllBets]);

  // Resolve with one or more correct answers (at least one must be selected)
  const resolveBet = useCallback(() => {
    if (!betResolutionAnswers.length) throw new Error('Select at least one correct answer.');
    return _doResolve(betResolutionAnswers);
  }, [_doResolve, betResolutionAnswers]);

  // Resolve with no winner — valid outcome, 0 pts awarded, not a cancellation
  const resolveNoWinner = useCallback(() => _doResolve([]), [_doResolve]);

  return {
    commLoading, commMsg, setCommMsg, commAction,
    windowOpensAt, setWindowOpensAt,
    windowClosesAt, setWindowClosesAt,
    windowTransfers, setWindowTransfers,
    openTransferWindow, closeTransferWindow,
    draftDeadline, setDraftDeadline, setLeagueDraftDeadline, triggerDraftAllocation, triggerKnockoutAllocation,
    archiveLeague, unarchiveLeague,
    scoreFixtureId, setScoreFixtureId, triggerScores, triggerScoresLatestRound,
    createBetFromData,
    openBets, resolutionBetsLoading,
    allBets, allBetsLoading, fetchAllBets,
    selectedBetForResolution, setSelectedBetForResolution,
    betResolutionAnswers, setBetResolutionAnswers, toggleBetResolutionAnswer,
    betSubmissions, answerGrouped, betPickCount,
    fetchOpenBets, fetchBetSubmissions, resolveBet, resolveNoWinner, voidBet,
  };
}
