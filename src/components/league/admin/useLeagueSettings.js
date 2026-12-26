// The league's switches, read and stored: emergency transfers, free transfers, chips, shared players.
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../../lib/supabase';
import useConfirmDialog from '../../../hooks/useConfirmDialog';

// Free transfer window state — emergency "open the market mid-matchday" toggle.
// Shared by the desktop LifecycleOps grid and the mobile lifecycle cards so
// EMERGENCY TRANSFERS is available on both layouts.
export function useFreeTransferWindow(leagueId, commissioner) {
  const FREE_WINDOW_HOURS = 24;
  const [activeFreeWindow, setActiveFreeWindow] = useState(null); // row or null

  const refreshFreeWindow = useCallback(() => {
    if (!leagueId) return;
    const now = new Date().toISOString();
    supabase
      .from('transfer_windows')
      .select('id, closes_at')
      .eq('league_id', leagueId)
      .eq('window_type', 'unlimited')
      .lte('opens_at', now)
      .gte('closes_at', now)
      .limit(1)
      .maybeSingle()
      .then(({ data }) => setActiveFreeWindow(data ?? null));
  }, [leagueId]);

  useEffect(() => { refreshFreeWindow(); }, [refreshFreeWindow]);

  const [askConfirm, freeWindowDialog] = useConfirmDialog();
  const doOpenFreeWindow = () => {
    commissioner.commAction(async () => {
      const closesAt = new Date(Date.now() + FREE_WINDOW_HOURS * 3600 * 1000).toISOString();
      const { error } = await supabase.from('transfer_windows').insert({
        league_id:           leagueId,
        window_type:         'unlimited',
        transfers_remaining: null,
        opens_at:            new Date().toISOString(),
        closes_at:           closesAt,
      });
      if (error) throw new Error(error.message);
      refreshFreeWindow();
      commissioner.setCommMsg({ type: 'ok', text: 'Emergency transfers ON — managers can now trade regardless of the matchday lock.' });
    });
  };

  const openFreeWindow = () => {
    askConfirm({
      title: 'Turn on emergency transfers?',
      body:
        'This allows transfers during a live matchday, bypassing the deadline and live-fixture locks (budget, position, club cap, and ownership rules still apply).\n\n' +
        'This can distort the game:\n' +
        '- Managers can sub IN players who have already played this round, banking points they already earned elsewhere.\n' +
        '- Managers can sub OUT underperforming players, erasing points they have already conceded this round.\n\n' +
        `The window stays open for ${FREE_WINDOW_HOURS}h or until you turn it off.`,
      confirmLabel: 'Turn on',
      onConfirm: doOpenFreeWindow,
    });
  };

  const closeFreeWindow = () => {
    if (!activeFreeWindow) return;
    askConfirm({
      title: 'Turn off emergency transfers?',
      body: 'Normal deadline and live-fixture locks apply again immediately.',
      confirmLabel: 'Turn off',
      onConfirm: doCloseFreeWindow,
    });
  };

  const doCloseFreeWindow = () => {
    commissioner.commAction(async () => {
      const { error } = await supabase
        .from('transfer_windows')
        .update({ closes_at: new Date().toISOString() })
        .eq('id', activeFreeWindow.id);
      if (error) throw new Error(error.message);
      setActiveFreeWindow(null);
      commissioner.setCommMsg({ type: 'ok', text: 'Emergency transfers OFF.' });
    });
  };

  return { activeFreeWindow, openFreeWindow, closeFreeWindow, freeWindowDialog };
}

// Free transfers config — toggle that lifts the per-round transfer cap while the
// window is open. Stored in league_config('free_transfers'). Classic leagues only;
// draft leagues already have unlimited transfers via limitMatchdayId=null.
// Follows the same dual-call pattern as useFreeTransferWindow.
export function useFreeTransfersConfig(leagueId, commissioner) {
  const [freeTransfers, setFreeTransfersState] = useState(false);

  const refresh = useCallback(() => {
    if (!leagueId) return;
    supabase
      .from('league_config')
      .select('config_value')
      .eq('league_id', leagueId)
      .eq('config_key', 'free_transfers')
      .maybeSingle()
      .then(({ data }) => { setFreeTransfersState(data?.config_value === true); });
  }, [leagueId]);

  useEffect(() => { refresh(); }, [refresh]);

  const toggle = (enabled) => {
    commissioner.commAction(async () => {
      const { error } = await supabase
        .from('league_config')
        .upsert(
          { league_id: leagueId, config_key: 'free_transfers', config_value: enabled },
          { onConflict: 'league_id,config_key' }
        );
      if (error) throw new Error(error.message);
      setFreeTransfersState(enabled);
      commissioner.setCommMsg({
        type: 'ok',
        text: enabled
          ? 'Free transfers ON — no per-round limit while the window is open.'
          : 'Free transfers OFF — per-round limit restored.',
      });
    });
  };

  return { freeTransfers, toggleFreeTransfers: toggle };
}

// Chips config — which chips managers in this league may play. Stored as
// league_config('chips_disabled') = JSON array of chip ids; missing key = all chips on
// (fail-open, so existing leagues are unchanged). Enforced server-side in migration 304
// (activate_chip / set_joker → CHIP_DISABLED). Same dual-call pattern as useFreeTransfersConfig.
export function useChipsConfig(leagueId, commissioner) {
  const [disabled, setDisabled] = useState([]);

  const refresh = useCallback(() => {
    if (!leagueId) return;
    supabase
      .from('league_config')
      .select('config_value')
      .eq('league_id', leagueId)
      .eq('config_key', 'chips_disabled')
      .maybeSingle()
      .then(({ data }) => { setDisabled(Array.isArray(data?.config_value) ? data.config_value : []); });
  }, [leagueId]);

  useEffect(() => { refresh(); }, [refresh]);

  const toggle = (chip, enabled) => {
    const next = enabled ? disabled.filter(id => id !== chip.id) : [...new Set([...disabled, chip.id])];
    commissioner.commAction(async () => {
      const { error } = await supabase
        .from('league_config')
        .upsert(
          { league_id: leagueId, config_key: 'chips_disabled', config_value: next },
          { onConflict: 'league_id,config_key' }
        );
      if (error) throw new Error(error.message);
      setDisabled(next);
      commissioner.setCommMsg({
        type: 'ok',
        text: enabled
          ? `${chip.name} ON — managers can play it again.`
          : `${chip.name} OFF — hidden from managers. Chips already played keep their effect.`,
      });
    });
  };

  return { chipsDisabled: disabled, toggleChip: toggle };
}

// Relaxation formula config — draft leagues only. Admin on/off switch for the
// pool-pressure no-repeat relaxation (see docs/architecture/POOL_RELAXATION_SYSTEM.md).
// Default OFF (missing key = disabled, fail-closed — matches process-transfer's
// missing-key=0 pattern). Stored in league_config('relaxation_formula_enabled').
// Once current_relaxation_tier > 0 (shared ownership already happened on live
// squads), a DB trigger (migration 279) blocks turning this back off — the
// `locked` flag here just mirrors that server-side rule for the UI.
export function useRelaxationFormulaConfig(leagueId, commissioner) {
  const [enabled, setEnabledState] = useState(false);
  const [tier, setTier] = useState(0);

  const refresh = useCallback(() => {
    if (!leagueId) return;
    supabase
      .from('league_config')
      .select('config_key, config_value')
      .eq('league_id', leagueId)
      .in('config_key', ['relaxation_formula_enabled', 'current_relaxation_tier'])
      .then(({ data }) => {
        const row = (key) => data?.find(r => r.config_key === key)?.config_value;
        setEnabledState(row('relaxation_formula_enabled') === true);
        setTier(Number(row('current_relaxation_tier')) || 0);
      });
  }, [leagueId]);

  useEffect(() => { refresh(); }, [refresh]);

  const locked = tier > 0;

  const toggle = (next) => {
    if (!next && locked) {
      commissioner.setCommMsg({ type: 'err', text: `Can't disable — this league already has shared ownership (tier ${tier}).` });
      return;
    }
    commissioner.commAction(async () => {
      const { error } = await supabase
        .from('league_config')
        .upsert(
          { league_id: leagueId, config_key: 'relaxation_formula_enabled', config_value: next },
          { onConflict: 'league_id,config_key' }
        );
      if (error) throw new Error(error.message);
      setEnabledState(next);
      commissioner.setCommMsg({
        type: 'ok',
        text: next
          ? 'Relaxation formula ON — the no-repeat rule will relax as the player pool tightens.'
          : 'Relaxation formula OFF — no shared ownership, regardless of pool pressure.',
      });
    });
  };

  return { relaxationEnabled: enabled, relaxationLocked: locked, relaxationTier: tier, toggleRelaxation: toggle };
}
