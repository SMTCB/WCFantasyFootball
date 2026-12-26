// A manager's players, opened from the league table, with the way to a trade or a comparison.
import { useEffect, useState } from 'react';
import { leagueRoster } from '../../lib/leagueRoster';
import { mgrHue } from './HubConstants';
import { LoadingRows } from '../Skeleton';
import ClubCrest from '../ClubCrest';
import ManagerTeamSheet from './ManagerTeamSheet';

const ordinal = n => { const v = n % 100; const ends = ['th', 'st', 'nd', 'rd']; return n + (ends[(v - 20) % 10] || ends[v] || 'th'); };
const initials = name => { const w = name.trim().split(/\s+/); return (w.length > 1 ? w[0][0] + w[1][0] : name.slice(0, 2)).toUpperCase(); };

/** `manager`: { user_id, name, rank, total_points }. */
export default function ManagerTeam({ leagueId, manager, canCompare, onCompare, canTrade, onTrade, onClose }) {
  const [roster, setRoster] = useState(null); // null until loaded
  useEffect(() => {
    let gone = false;
    leagueRoster(leagueId, manager.user_id).then(players => { if (!gone) setRoster(players); });
    return () => { gone = true; };
  }, [leagueId, manager.user_id]);

  const { name, rank, total_points: points } = manager;
  return (
    <ManagerTeamSheet
      name={name}
      initials={initials(name || '?')}
      hue={mgrHue(name || '')}
      subtitle={[rank ? ordinal(rank) : null, points != null ? `${Math.round(points)} pts` : null].filter(Boolean).join(' · ')}
      roster={roster}
      canCompare={canCompare} onCompare={onCompare}
      canTrade={canTrade} onTrade={onTrade}
      onClose={onClose}
      crest={ClubCrest}
      loading={LoadingRows}
    />
  );
}
