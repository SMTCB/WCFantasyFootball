// The one-sentence form in a drawer: to change a bet, play one again, or make one from the Room.
import { HEAD } from './look';
import OneTapForm from './OneTapForm';
import { BetSheet } from './parts';

export default function OneTapSheet({ title = 'New bet', onClose, onPut, onPutRound, ...form }) {
  return (
    <BetSheet onClose={onClose} maxWidth={520}>
      <h2 style={{ ...HEAD, fontSize: 'var(--fs-heading)', color: 'var(--text)', margin: '0 0 14px' }}>{title}</h2>
      <OneTapForm {...form} onPut={async bet => { await onPut(bet); onClose(); }}
        onPutRound={onPutRound && (async bet => { await onPutRound(bet); onClose(); })} />
    </BetSheet>
  );
}
