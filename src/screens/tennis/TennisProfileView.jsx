import { LoadingRows } from '../../components/Skeleton';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { SurfaceDot, ChevronRight } from '../../components/tennis/TennisKit';
import { typeShort } from '../../lib/tennis/tennis-data';

export default function TennisProfileView({ userId, seasonYear = 2026 }) {
  const navigate = useNavigate();
  const [scores, setScores] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      if (!userId) return;
      setLoading(true);
      const { data } = await supabase
        .from('tennis_tournament_scores')
        .select(`
          total_points, base_points, ace_card_bonus, captain_bonus, scored_at,
          tournament:tennis_tournaments(id, name, tournament_type, surface, start_date, status)
        `)
        .eq('user_id', userId)
        .order('scored_at', { ascending: false });
      setScores(data ?? []);
      setLoading(false);
    }
    load();
  }, [userId, seasonYear]);

  if (loading) return <div style={{ padding: 20 }}><LoadingRows rows={3} /></div>;
  if (scores.length === 0) return (
    <div className="ten-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
      <span className="ten-eb">Tennis · {seasonYear}</span>
      <p className="ten-sub" style={{ margin: 0 }}>No tennis scores yet this season.</p>
      <button type="button" className="ten-btn auto" onClick={() => navigate('/tennis')}>Open tennis</button>
    </div>
  );

  const seasonTotal = scores.reduce((s, r) => s + (r.total_points ?? 0), 0);

  return (
    <div className="ten-card">
      <div className="ten-card-head">
        <span className="ten-eb">Tennis · {seasonYear}</span>
        <span className="ten-num" style={{ fontSize: 'var(--fs-body-lg)', color: 'var(--paper)' }}>{seasonTotal.toLocaleString()}</span>
      </div>
      {scores.map((s, i) => (
        <button key={s.tournament?.id ?? i} type="button" className={`ten-tr ten-cal${i === 0 ? ' first' : ''}`}
          style={{ gridTemplateColumns: '8px minmax(0,1fr) auto 12px' }}
          disabled={!s.tournament?.id}
          onClick={() => s.tournament?.id && navigate(`/tennis/tournament/${s.tournament.id}`)}>
          <SurfaceDot surface={s.tournament?.surface} />
          <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <span className="ten-clip" style={{ fontWeight: 700 }}>{s.tournament?.name ?? '—'}</span>
            <span className="t ten-mono" style={{ fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>
              {typeShort(s.tournament?.tournament_type)}
              {s.ace_card_bonus > 0 ? ` · +${s.ace_card_bonus} ACE CARD` : ''}
              {s.captain_bonus > 0 ? ` · +${s.captain_bonus} CAPTAIN` : ''}
            </span>
          </span>
          <span className="ten-num">{(s.total_points ?? 0).toLocaleString()}</span>
          <ChevronRight size={12} />
        </button>
      ))}
    </div>
  );
}
