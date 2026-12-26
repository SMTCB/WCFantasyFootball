import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { leagueRoster } from '../lib/leagueRoster';

const position = p => (p?.position ?? '').toUpperCase().replace(/^FW$/, 'FWD');
const EMPTY = { target: null, mine: null, theirs: null, cash: 0, points: 0, error: null, mySquad: [], theirSquad: [], listed: new Set() };

/**
 * The offer being made to another manager. `sheet` holds what TradeBuilderSheet needs, or null
 * while no offer is open. Every offer starts empty.
 */
export function useTradeBuilder({ leagueId, userId, submitProposal, showToast }) {
  const [offer, setOffer] = useState(EMPTY);
  const [sending, setSending] = useState(false);
  const change = more => setOffer(o => ({ ...o, ...more }));
  const close = () => setOffer(EMPTY);

  /** `target`: { user_id, name }, `theirs`: the player I want. */
  const open = async (target, theirs) => {
    setOffer({ ...EMPTY, target, theirs });
    const [mySquad, theirSquad, squad, listings] = await Promise.all([
      leagueRoster(leagueId, userId),
      leagueRoster(leagueId, target.user_id),
      supabase.from('squads').select('id').eq('league_id', leagueId).eq('user_id', target.user_id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('trade_listings').select('player_id').eq('league_id', leagueId).eq('user_id', userId),
    ]);
    // Unless it was closed or another manager was opened meanwhile.
    setOffer(o => (o.target !== target ? o : { ...o, mySquad, theirSquad, squadId: squad.data?.id, listed: new Set((listings.data ?? []).map(l => l.player_id)) }));
  };

  const toggleListing = async (playerId) => {
    const row = { league_id: leagueId, user_id: userId, player_id: playerId };
    const on = offer.listed.has(playerId);
    const { error } = on
      ? await supabase.from('trade_listings').delete().match(row)
      : await supabase.from('trade_listings').upsert(row, { onConflict: 'league_id,user_id,player_id' });
    if (error) { showToast('That could not be saved. Please try again.', 'error'); return; }
    setOffer(o => { const listed = new Set(o.listed); if (on) listed.delete(playerId); else listed.add(playerId); return { ...o, listed }; });
  };

  const send = async () => {
    if (sending) return;
    const { mine, theirs, squadId, cash, points } = offer;
    if (!mine || !theirs) { change({ error: 'Select a player from each squad to propose a trade.' }); return; }
    if (position(mine) !== position(theirs)) { change({ error: 'Both players must be the same position (e.g. MID ↔ MID).' }); return; }
    if (!squadId) { change({ error: 'Could not find target squad. Please close and reopen the trade builder.' }); return; }
    setSending(true);
    change({ error: null });
    try {
      await submitProposal({ targetSquadId: squadId, myPlayerId: mine.id, theirPlayerId: theirs.id, cashSweetener: cash, pointsSweetener: points });
      showToast('Trade proposal sent!', 'success');
      close();
    } catch (err) {
      change({ error: err.message });
    } finally {
      setSending(false);
    }
  };

  return {
    open,
    sheet: offer.target && {
      target: offer.target, onClose: close, onSend: send, sending, error: offer.error,
      mySquadPlayers: offer.mySquad, theirSquadPlayers: offer.theirSquad,
      myPlayer: offer.mine, setMyPlayer: mine => change({ mine }),
      theirPlayer: offer.theirs, setTheirPlayer: theirs => change({ theirs }),
      cash: offer.cash, setCash: cash => change({ cash }),
      points: offer.points, setPoints: points => change({ points }),
      myListings: offer.listed, toggleListing,
    },
  };
}
