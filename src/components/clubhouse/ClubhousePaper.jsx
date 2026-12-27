import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useClubhouseFrontpage } from '../../hooks/useClubhouseFrontpage';
import Edition from './paper/Edition';
import EditionPicker from './paper/EditionPicker';
import NoEdition from './paper/NoEdition';
import { FT_BODY, FT_GOLD, FT_MUTE, FT_PAPER } from './paper/palette';

// The function answers a refusal with its reason in the body; the error itself only says "non-2xx".
async function refusal(error) {
  const answer = await error.context?.json?.().catch(() => null);
  return answer?.error?.includes('já publicada') ? answer.error : 'Não foi possível gerar a edição. Tenta de novo daqui a pouco.';
}

const plain = { background: FT_PAPER, padding: '48px 20px', textAlign: 'center', fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_MUTE };

// O Jornal, the Clubhouse's newspaper: today's edition, or an earlier one from the list.
export default function ClubhousePaper({ circleId, circleName, isOwner, members, date }) {
  const ft = { ...useClubhouseFrontpage(circleId, { withArchive: true, date }), members, isOwner };
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');

  async function onGenerate() {
    setGenerating(true);
    setGenError('');
    const { error } = await supabase.functions.invoke('generate-frontpage-edition', { body: { circle_id: circleId } });
    if (error) setGenError(await refusal(error));
    else ft.refresh();
    setGenerating(false);
  }

  const making = { isOwner: isOwner && ft.isToday, onGenerate, generating, genError };
  return (
    <>
      <EditionPicker ft={ft} />
      {ft.loading ? <div style={plain}>A carregar O Jornal…</div>
        : ft.failed ? (
          <div role="alert" style={plain}>
            Não foi possível abrir O Jornal.{' '}
            <button onClick={ft.refresh} style={{ border: 'none', background: 'transparent', color: FT_GOLD, fontFamily: FT_BODY, fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer', minHeight: 'var(--tap)', padding: '0 8px' }}>Tentar de novo</button>
          </div>
        ) : ft.edition ? <Edition edition={ft.edition} ft={ft} circleName={circleName ?? 'Clubhouse'} {...making} />
          : <NoEdition {...making} />}
    </>
  );
}
