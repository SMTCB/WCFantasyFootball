// Entry fee and stake limits of a league.
import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabase';
import { MONO } from './look';
import { ToggleSwitch, MobLifecycleCard } from './parts';

// P2P challenges config — entry fee (league_config) + stake limits (p2p_config)
export function P2PChallengesConfig({ leagueId, isMobile = false, commLoading, setCommMsg }) {
  const [entryFee, setEntryFee] = useState('');
  const [minStake, setMinStake] = useState('10');
  const [maxStake, setMaxStake] = useState('500');
  const [enabled, setEnabled]   = useState(true);
  const [saved, setSaved]       = useState(false);
  const [saving, setSaving]     = useState(false);

  useEffect(() => {
    if (!leagueId) return;
    // Load coin_entry_fee from league_config
    supabase.from('league_config')
      .select('config_value')
      .eq('league_id', leagueId)
      .eq('config_key', 'coin_entry_fee')
      .maybeSingle()
      .then(({ data }) => { if (data?.config_value != null) setEntryFee(String(data.config_value)); });
    // Load stake limits from p2p_config via RPC
    supabase.rpc('get_p2p_config', { p_league_id: leagueId })
      .then(({ data }) => {
        if (!data || data.error) return;
        setMinStake(String(data.min_stake ?? 10));
        setMaxStake(String(data.max_stake ?? 500));
        setEnabled(data.challenges_enabled ?? true);
      });
  }, [leagueId]);

  const save = async () => {
    setSaving(true);
    const fee = parseInt(entryFee, 10);
    let feeResult = {};
    // Upsert coin_entry_fee in league_config
    if (!isNaN(fee) && fee >= 0) {
      feeResult = await supabase.from('league_config').upsert(
        [{ league_id: leagueId, config_key: 'coin_entry_fee', config_value: fee }],
        { onConflict: 'league_id,config_key' }
      );
    } else if (entryFee === '' || entryFee === '0') {
      feeResult = await supabase.from('league_config').delete()
        .eq('league_id', leagueId).eq('config_key', 'coin_entry_fee');
    }
    // Update p2p_config via RPC
    const { data, error } = await supabase.rpc('update_p2p_config', {
      p_league_id: leagueId,
      p_min_stake: parseInt(minStake, 10) || 10,
      p_max_stake: parseInt(maxStake, 10) || 500,
      p_challenges_enabled: enabled,
    });
    setSaving(false);
    const problem = feeResult.error?.message ?? error?.message ?? data?.error;
    if (problem) { setCommMsg({ type: 'err', text: `Bet settings not saved: ${problem}` }); return; }
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };


  const row = { display: 'flex', flexDirection: 'column', gap: 4 };
  const lbl = { fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' };

  const content = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={row}>
        <span style={lbl}>COIN ENTRY FEE (0 = free)</span>
        <input type="number" min={0} step={10} value={entryFee} onChange={e => setEntryFee(e.target.value)} placeholder="0" className="ffl-input" />
        <span style={{ ...lbl, lineHeight: 1.5 }}>Charged to joiners via join_league_by_code. Leave blank or 0 to disable.</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div style={row}>
          <span style={lbl}>Min stake</span>
          <input type="number" min={1} value={minStake} onChange={e => setMinStake(e.target.value)} className="ffl-input" />
        </div>
        <div style={row}>
          <span style={lbl}>Max stake</span>
          <input type="number" min={1} max={10000} value={maxStake} onChange={e => setMaxStake(e.target.value)} className="ffl-input" />
        </div>
      </div>
      <ToggleSwitch
        checked={enabled}
        onChange={() => setEnabled(v => !v)}
        labelOn="Challenges enabled"
        labelOff="Challenges disabled"
      />
      <button
        onClick={save}
        disabled={saving || commLoading}
        style={{
          padding: '9px 0',
          borderRadius: 'var(--radius)',
          border: 'none',
          background: saved ? 'var(--positive)' : 'var(--gold)',
          color: 'var(--bg)',
          fontFamily: MONO,
          fontSize: 'var(--fs-label)',
          fontWeight: 700,
          cursor: saving ? 'wait' : 'pointer',
          opacity: saving ? 0.7 : 1,
        }}
      >
        {saved ? 'Saved ✓' : saving ? 'SAVING…' : 'Save bet settings'}
      </button>
    </div>
  );

  if (isMobile) {
    return (
      <MobLifecycleCard title="Bets" status={enabled ? 'ON' : 'OFF'} tone={enabled ? 'var(--positive)' : 'var(--mute)'} when="Set entry fee for new joiners and stake limits for challenges.">
        {content}
      </MobLifecycleCard>
    );
  }

  return (
    <div style={{ padding: '18px 24px', borderTop: '1px solid var(--rule)' }}>
      <div style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 14 }}>Bets config</div>
      {content}
    </div>
  );
}
