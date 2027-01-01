// A result as a picture, to send to a chat. I see it first; the phone's own menu then asks where it goes.
import { useEffect, useState } from 'react';
import { useToast } from '../hooks/useToast';
import { track } from '../lib/analytics';
import { resultFile } from '../lib/drawResult';
import { inWords } from '../lib/resultCard';
import { Btn } from './bets/pieces';
import { HEAD } from './bets/look';
import BottomSheet from './shared/BottomSheet';
import ErrorState from './ui/ErrorState';
import Skeleton from './Skeleton';

export default function ShareResult({ card, title = 'Share the result', onClose }) {
  const { show } = useToast();
  const [picture, setPicture] = useState(null); // { file, src } or 'failed'
  const [tries, setTries] = useState(0);

  // Made before the tap: a phone only opens its menu right after one.
  useEffect(() => {
    let gone = false;
    resultFile(card).then(made => { if (!gone) setPicture(made); }, () => { if (!gone) setPicture('failed'); });
    return () => { gone = true; };
  }, [card, tries]);

  const ready = picture?.file;
  const byMenu = ready && !!navigator.canShare?.({ files: [ready] });
  const byCopy = ready && !byMenu && !!navigator.clipboard?.write && typeof ClipboardItem !== 'undefined';

  const done = (how, words) => {
    track('result_shared', { look: card.look, how });
    if (words) show(words, 'success');
    onClose();
  };
  const send = async () => {
    try {
      await navigator.share({ files: [ready] }); // only the picture: with words next to it some phones drop one of the two
      done('menu');
    } catch (e) {
      if (e.name !== 'AbortError') show('Could not open the menu. Please try again.', 'error'); // closed without sending is fine
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': ready })]);
      done('copied', 'Picture copied. Paste it in the chat.');
    } catch {
      show('Could not copy the picture. Save it instead.', 'error');
    }
  };
  const save = () => {
    const link = document.createElement('a');
    link.href = picture.src;
    link.download = ready.name;
    link.click();
    done('saved', 'Picture saved.');
  };

  return (
    <BottomSheet onClose={onClose} maxWidth={440} maxHeight="92vh" ariaLabel={title} contentStyle={{ width: '100%', padding: '6px 20px 20px' }}>
      <h2 style={{ ...HEAD, fontSize: 'var(--fs-heading)', lineHeight: 1.2, color: 'var(--paper)', margin: '4px 0 12px' }}>{title}</h2>
      {picture === 'failed' ? <ErrorState title="Could not make the picture" onRetry={() => { setPicture(null); setTries(n => n + 1); }} />
        : ready ? <img src={picture.src} alt={inWords(card)} style={{ display: 'block', width: '100%', maxWidth: 'min(100%, 56vh)', margin: '0 auto', aspectRatio: 1, borderRadius: 'var(--radius)', border: '1px solid var(--rule)' }} />
        : <Skeleton shape="block" style={{ height: 'auto', maxWidth: 'min(100%, 56vh)', margin: '0 auto', aspectRatio: 1 }} />}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
        {(byMenu || !ready) && <Btn kind="gold" onClick={send} disabled={!ready}>Send to a chat</Btn>}
        {byCopy && <Btn kind="gold" onClick={copy}>Copy picture</Btn>}
        {ready && !byMenu && <Btn kind={byCopy ? 'ghost' : 'gold'} onClick={save}>Save picture</Btn>}
        <Btn kind="ghost" onClick={onClose}>Not now</Btn>
      </div>
    </BottomSheet>
  );
}
