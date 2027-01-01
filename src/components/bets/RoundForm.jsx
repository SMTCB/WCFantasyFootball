// Who scores most this round: nothing to fill in, only how many coins.
import { useState } from 'react';
import { betError, gwLabel, stakeWords } from '../../lib/betText';
import { COINS } from '../../lib/oneTapBet';
import { Choice, Group } from './choices';
import { Btn } from './pieces';

export default function RoundForm({ round, balance, onPut, onBack }) {
  const [coins, setCoins] = useState(50);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function send() {
    if (balance != null && coins > balance) return setError('Not enough coins');
    setBusy(true);
    setError('');
    try {
      await onPut({ leagueId: round.league_id, coins });
      onBack();
    } catch (e) {
      setError(betError(e.message));
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div>
        <div style={{ fontSize: 'var(--fs-body)', fontWeight: 700, color: 'var(--text)' }}>Who scores most in {gwLabel(round.matchday_id)}?</div>
        <div style={{ fontSize: 'var(--fs-label)', color: 'var(--text2)', marginTop: 4 }}>
          Everybody plays with their own team in {round.league_name}. It closes {new Date(round.closes_at).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}, when the round starts.
        </div>
      </div>
      <Group label="Coins each" inline>
        {COINS.map(n => <Choice key={n} on={coins === n} onClick={() => { setCoins(n); setError(''); }}>{n || 'None'}</Choice>)}
      </Group>
      {error && <div role="alert" style={{ fontSize: 'var(--fs-label)', color: 'var(--neg)' }}>{error}</div>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Btn kind="gold" onClick={send} disabled={busy}>I'm in</Btn>
        <Btn onClick={onBack} disabled={busy}>Another bet</Btn>
        <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>{stakeWords(coins)} · the app settles it · level at the top share</span>
      </div>
    </div>
  );
}
