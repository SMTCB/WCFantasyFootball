import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useTransferBasket, pairBasket, moneyAfter } from '../lib/transferBasket';

/**
 * The pending transfers of My team (S31, MD-12): players stand on the pitch as if they had been
 * signed, and nothing is sent until "Confirm transfers". `confirmTransfers` is useTransfer's.
 */
export function useMyTransfers({ leagueId, squad, budgetTotal, reload, confirmTransfers, showToast }) {
  const [basket, setBasket] = useTransferBasket(leagueId);
  const [busy,   setBusy]   = useState(false);
  const [clubCap, setClubCap] = useState(3);

  const round = squad?.matchdayId;
  useEffect(() => {
    if (!round) return;
    supabase.rpc('get_club_cap', { p_league_id: leagueId, p_matchday_id: round })
      .then(({ data }) => { if (data !== null && data !== undefined) setClubCap(data); });
  }, [leagueId, round]);

  const starters = squad?.players ?? [];
  const everyone = [...starters, ...(squad?.bench ?? [])];
  const pairs    = pairBasket(basket);
  const inFor    = Object.fromEntries(pairs.filter(p => p.out && p.in).map(p => [p.out.id, p.in]));
  const isPending = id => basket.some(i => i.player.id === id);
  const moneyLeft = moneyAfter(basket, squad?.budget.current ?? budgetTotal);

  // An incoming player stands where the outgoing one stood.
  const asIncoming = p => (inFor[p.id] ? { ...inFor[p.id], points: 0, isBench: p.isBench, pendingFor: p } : p);

  // Everything is saved in one go, or nothing is and it all stays pending.
  const confirm = async () => {
    if (busy || basket.length === 0) return;
    setBusy(true);
    try {
      const saved = await confirmTransfers(basket);
      if (!saved.ok) {
        showToast(`Nothing was changed. ${saved.item ? `${saved.item.player.name}: ` : ''}${saved.error}`, 'error');
        return;
      }
      setBasket([]);

      // A signing takes the place in the eleven, and the armband, of the player who left.
      if (squad && starters.some(p => inFor[p.id])) {
        const xi = starters.map(p => inFor[p.id]?.id ?? p.id);
        const { error } = await supabase.from('squads').update({ starting_xi: xi }).eq('id', squad.squadId);
        if (error) console.error('S31: starting XI update failed', error);
      }
      const captain = inFor[squad?.captainId];
      if (captain) {
        const { data: res, error } = await supabase.rpc('set_captain', { p_squad_id: squad.squadId, p_player_id: captain.id });
        if (error || !res?.ok) showToast(`Your captain was replaced. Pick a new captain${res?.code === 'FIXTURE_STARTED' ? ` (${captain.name}'s match has started)` : ''}.`, 'warning');
      }
      // Said before the team is read again: on a slow server that takes seconds.
      showToast(`Transfers confirmed: ${pairs.length} change${pairs.length === 1 ? '' : 's'}.`, 'success');
      await reload();
    } finally {
      setBusy(false);
    }
  };

  // From an empty place in the list: signed at once, nobody has to leave.
  const sign = async (player) => {
    const saved = await confirmTransfers([{ type: 'buy', player }]);
    if (saved.ok) await reload({ quiet: true });
    else showToast(saved.error, 'error');
  };

  // Would `player`'s club be over its limit if they came in for `out`?
  const clubIsFull = (player, out) => {
    const after = new Map(everyone.map(p => [p.id, p]));
    for (const i of basket) if (i.type === 'sell') after.delete(i.player.id); else after.set(i.player.id, i.player);
    after.delete(out.id);
    return [...after.values()].filter(p => p.club === player.club).length >= clubCap;
  };

  return {
    basket, busy, moneyLeft, count: pairs.length, isPending, asIncoming, confirm, sign, clubIsFull,
    captainId: inFor[squad?.captainId]?.id ?? squad?.captainId,
    marks:     basket.length ? Object.fromEntries(Object.values(inFor).map(p => [p.id, 'in'])) : undefined,
    remove:    ids => setBasket(prev => prev.filter(i => !ids.includes(i.player.id))),
    clear:     () => setBasket([]),
    sell:      out => setBasket(prev => (prev.some(i => i.player.id === out.id) ? prev : [...prev, { type: 'sell', player: out }])),
    replace:   (out, into) => setBasket(prev => [...prev.filter(i => i.player.id !== out.id), { type: 'sell', player: out }, { type: 'buy', player: into }]),
  };
}
