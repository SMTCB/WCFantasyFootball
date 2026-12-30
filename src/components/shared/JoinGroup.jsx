// The page of a tennis or Formula 1 group of my Clubhouse that I am not in yet.
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Notice } from '../league/JoinLeague';

/** `onJoined()` runs after the server let me in. */
export default function JoinGroup({ sport, id, circleId, onJoined }) {
  const [name, setName] = useState('');
  const [state, setState] = useState('open'); // open, joining, over or failed
  const back = { to: `/clubhouse/${circleId}`, label: 'the Clubhouse' };

  useEffect(() => {
    let current = true;
    supabase.rpc('get_clubhouse_competitions', { p_circle_id: circleId }).then(({ data }) => {
      if (current) setName(data?.[sport]?.find(group => group.id === id)?.name ?? '');
    });
    return () => { current = false; };
  }, [sport, id, circleId]);

  const join = async () => {
    setState('joining');
    const { error } = await supabase.rpc('join_clubhouse_group', { p_circle_id: circleId, p_sport: sport, p_group_id: id });
    if (!error) return onJoined();
    if (!error.message?.includes('GROUP_OVER')) console.error('[JoinGroup]', error);
    setState(error.message?.includes('GROUP_OVER') ? 'over' : 'failed');
  };

  if (state === 'over') return <Notice title={name || 'This league'} body="This league's season is over, so nobody can join it any more." back={back} />;
  return (
    <Notice eyebrow="Join To Continue" title={name || 'This league'} body="It belongs to your Clubhouse, but you are not in it yet. Join to make your picks and to be in its table." back={back}>
      <button type="button" onClick={join} disabled={state === 'joining'} className="ffl-btn ffl-btn--gold ffl-btn--md" style={{ marginTop: 28 }}>
        {state === 'joining' ? 'Joining…' : 'Join this league'}
      </button>
      {state === 'failed' && <div role="alert" style={{ marginTop: 12, fontSize: 'var(--fs-label)', color: 'var(--danger)' }}>Joining did not work. Please try again.</div>}
    </Notice>
  );
}
