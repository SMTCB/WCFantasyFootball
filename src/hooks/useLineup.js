import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { validateFormation } from '../lib/formations';

const started = player => ['live', 'finished'].includes(player.fixtureInfo?.state);

/**
 * Tapping, substituting and choosing the captain on My team. The server decides (set_lineup,
 * set_captain); the screen changes only after it said yes.
 */
export function useLineup({ squad, setSquad, minFormation, showToast, setConfirm }) {
  const [selected, setSelected] = useState(null);
  const [swapMode, setSwapMode] = useState(false);
  const [saving,   setSaving]   = useState(false);
  const stop = () => { setSwapMode(false); setSelected(null); };

  const substitute = async (out, into) => {
    if (saving) return;
    try {
      setSaving(true);
      stop();
      const newPlayers = squad.players.map(p => (p.id === out.id ? into : p));
      const problem = validateFormation(newPlayers, minFormation);
      if (problem) { showToast(problem, 'warning'); return; }

      const { data: result, error } = await supabase.rpc('set_lineup', { p_squad_id: squad.squadId, p_player_out: out.id, p_player_in: into.id });
      if (error || !result?.ok) {
        if (result?.code === 'FIXTURE_COMPLETED') {
          showToast(`Cannot sub in ${into.name} — their match already finished this gameweek. They'll be available next round.`, 'warning');
        } else {
          showToast(result?.error ?? error?.message ?? 'Lineup change failed', result?.code === 'PLAYER_LOCKED' ? 'warning' : 'error');
        }
        return;
      }

      const wasCaptain = squad.captainId === out.id;
      setSquad(prev => ({
        ...prev,
        players:   newPlayers,
        // Locked only when the server says so: before kick-off the player may come straight back.
        bench:     prev.bench.map(b => (b.id === into.id ? { ...out, isLineupLocked: result.locked === true } : b)),
        captainId: wasCaptain ? (result.captain_id ?? null) : prev.captainId,
      }));
      if (result.deduction > 0) showToast(`−${result.deduction} pts deducted (${out.name} benched).`, 'warning', 5000);
      if (wasCaptain) {
        const next = newPlayers.find(p => p.id === result.captain_id);
        showToast(next
          ? `${out.name} was your captain — the armband passed to ${next.name}, who has not played yet. You can change it.`
          : `${out.name} was your captain — select a new captain.`, 'warning', 7000);
      }
    } catch (err) {
      console.error('Swap failed', err);
      showToast('Lineup change failed — please try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const chooseSwap = (a, b) => {
    const onBench = p => squad.bench.some(x => x.id === p.id);
    if (onBench(a) === onBench(b)) {
      showToast(onBench(a) ? 'Tap a starter to bring them on' : 'Tap a bench player to substitute in', 'info');
      return;
    }
    const [out, into] = onBench(a) ? [b, a] : [a, b];
    if (into.isLineupLocked) {
      showToast(`${into.name} was already subbed out this round and cannot return.`, 'warning');
      stop();
      return;
    }
    // rawPoints: the server takes off what the player scored, without the armband.
    if (out.rawPoints > 0 && started(out)) {
      const armband = squad.captainId === out.id
        ? ' The armband then passes to the first player in your XI whose match has not started yet (you can change it to another player who has not played).'
        : '';
      setConfirm({
        title:        `Move ${out.name} to bench?`,
        body:         `${out.name} has scored ${out.rawPoints} pts this round. Moving them to the bench will deduct those points from your total.${armband}`,
        warning:      'This action cannot be undone.',
        confirmLabel: `Confirm (-${out.rawPoints} pts)`,
        danger:       true,
        onConfirm:    () => substitute(out, into),
      });
      stop();
      return;
    }
    substitute(out, into);
  };

  const tap = (player) => {
    if (swapMode && selected) chooseSwap(selected, player);
    else setSelected(prev => (prev?.id === player.id ? null : player));
  };

  const saveCaptain = async (player) => {
    try {
      setSaving(true);
      const { data: result, error } = await supabase.rpc('set_captain', { p_squad_id: squad.squadId, p_player_id: player.id });
      if (error || !result?.ok) {
        if (result?.code === 'FIXTURE_STARTED') showToast(`Cannot make ${player.name} captain — their match has already started or finished this round.`, 'warning');
        else showToast(result?.error ?? error?.message ?? 'Failed to set captain — please try again.', 'error');
        return;
      }
      // Only now: whoever closes the app before the answer must not have seen a captain that is not saved.
      setSquad(prev => ({ ...prev, captainId: player.id }));
    } finally { setSaving(false); setSelected(null); }
  };

  const makeCaptain = () => {
    const player = selected;
    if (!player) return;
    if (!squad.players.some(p => p.id === player.id)) {
      showToast('Only players in your starting XI can be captain.', 'warning');
      return;
    }
    if (started(player)) {
      showToast(`Cannot make ${player.name} captain — their match has already started or finished this round.`, 'warning');
      return;
    }
    const before = [...squad.players, ...squad.bench].find(p => p.id === squad.captainId);
    const bonus  = (before?.rawPoints ?? 0) * (squad.isTripleCaptain ? 2 : 1);
    if (bonus > 0) {
      setConfirm({
        title:        `Change captain to ${player.name}?`,
        body:         `${before.name} has already scored points as captain this round. Switching the armband to ${player.name} will remove ${before.name}'s captain bonus (${bonus} pts) from your total.`,
        warning:      'This action cannot be reverted.',
        confirmLabel: `Confirm (-${bonus} pts)`,
        danger:       true,
        onConfirm:    () => saveCaptain(player),
      });
      setSelected(null);
      return;
    }
    saveCaptain(player);
  };

  return { selected, setSelected, swapMode, startSwap: () => setSwapMode(true), stopSwap: stop, saving, tap, makeCaptain };
}
