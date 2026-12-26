// Making a league from My Leagues: pick a Clubhouse, then the name, tournament and format.
// The league's invite card comes right after (it is the only place that shows the code).
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { LoadingRows } from '../Skeleton';
import LeagueInviteCard from '../LeagueInviteCard';

export default function CreateLeague({ userId, onClose, onCreated, showToast }) {
  const navigate = useNavigate();
  const [circle, setCircle] = useState(null);
  const [league, setLeague] = useState(null);
  if (league) return <LeagueInviteCard league={league} onDone={() => navigate(`/league/${league.id}`)} />;
  if (!circle) return <PickClubhouse userId={userId} onBack={onClose} onPick={setCircle} />;
  return <LeagueForm circle={circle} userId={userId} onBack={() => setCircle(null)} onCreated={l => { setLeague(l); onCreated(); }} showToast={showToast} />;
}

function PickClubhouse({ userId, onBack, onPick }) {
  const navigate = useNavigate();
  const [circles, setCircles] = useState(null); // null until loaded
  const [picked, setPicked] = useState(null);
  useEffect(() => {
    let gone = false;
    supabase.from('circle_members').select('role, circles(id, name, archived)').eq('user_id', userId).then(({ data }) => {
      if (gone) return;
      setCircles((data ?? []).filter(r => r.circles?.id && !r.circles.archived).map(r => ({ id: r.circles.id, name: r.circles.name, role: r.role })));
    });
    return () => { gone = true; };
  }, [userId]);

  return (
    <div className="pb-16 min-h-screen bg-bg">
      <div className="flex items-center p-4 border-b border-border bg-surface sticky top-0 z-10">
        <button onClick={onBack} className="text-xl mr-4 text-text-secondary">←</button>
        <h1 className="fz-display text-[var(--paper)] text-[18px]">Choose Clubhouse</h1>
      </div>
      <div className="p-4 flex flex-col gap-4 mt-4">
        <p style={{ fontFamily: 'monospace', fontSize: 'var(--fs-micro)', color: 'var(--mute)', marginBottom: 4 }}>
          Link this league to a Clubhouse so all members can access it together
        </p>
        {!circles ? (
          <LoadingRows rows={2} />
        ) : circles.length > 0 ? (
          <div className="flex flex-col gap-2">
            {circles.map(c => (
              <button
                key={c.id}
                type="button"
                onClick={() => setPicked(prev => (prev?.id === c.id ? null : c))}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '14px 16px',
                  border: `1px solid ${picked?.id === c.id ? 'var(--gold)' : 'var(--rule)'}`,
                  background: picked?.id === c.id ? 'rgba(181,147,58,0.07)' : 'var(--surface)',
                  cursor: 'pointer', textAlign: 'left', transition: 'border-color .15s',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ fontFamily: 'monospace', fontSize: 'var(--fs-label)', color: 'var(--paper)', fontWeight: 700 }}>{c.name}</span>
                  <span style={{ fontFamily: 'monospace', fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>{c.role}</span>
                </div>
                {picked?.id === c.id && (
                  <span style={{ width: 18, height: 18, borderRadius: '50%', background: 'var(--gold)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <span style={{ color: 'var(--paper)', fontSize: 'var(--fs-micro)', fontWeight: 900, lineHeight: 1 }}>✓</span>
                  </span>
                )}
              </button>
            ))}
          </div>
        ) : (
          <div style={{ padding: '20px 0', textAlign: 'center' }}>
            <p style={{ fontFamily: 'monospace', fontSize: 'var(--fs-micro)', color: 'var(--mute)', lineHeight: 1.6 }}>
              YOU DON&apos;T HAVE A CLUBHOUSE YET<br />
              <span style={{ color: 'var(--mute)' }}>Every league needs a Clubhouse — create one first.</span>
            </p>
          </div>
        )}
        <button
          type="button"
          onClick={() => {
            if (circles?.length === 0) { navigate('/home'); return; }
            onPick(picked);
          }}
          disabled={!circles || (circles.length > 0 && !picked)}
          className="w-full mt-2 bg-cyan text-white font-bold py-4 uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {circles?.length === 0 ? 'Create a Clubhouse' : 'Continue'}
        </button>
      </div>
    </div>
  );
}

function LeagueForm({ circle, userId, onBack, onCreated, showToast }) {
  const [name, setName] = useState('');
  const [format, setFormat] = useState('classic'); // 'noduplicate_h2h' is a draft league with duels
  const [tournaments, setTournaments] = useState(null); // null until loaded
  const [tournament, setTournament] = useState(null);
  const [saving, setSaving] = useState(false);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    let gone = false;
    supabase.from('tournaments').select('forza_id, name').eq('available_for_league_creation', true)
      .neq('status', 'completed') // every club is out by then, so no player could be signed
      .order('name')
      .then(({ data }) => { if (!gone) { setTournaments(data ?? []); setTournament(data?.[0]?.forza_id ?? null); } });
    return () => { gone = true; };
  }, []);

  const create = async (e) => {
    e.preventDefault();
    if (!name.trim() || !tournament) return;
    setSaving(true);
    try {
      const h2h = format === 'noduplicate_h2h';
      const { data, error } = await supabase.rpc('create_league', {
        p_name: name.trim(), p_format: h2h ? 'noduplicate' : format, p_user_id: userId,
        p_tournament_id: tournament, p_h2h_enabled: h2h, p_circle_id: circle.id,
      });
      if (error) throw error;
      onCreated(data);
    } catch (err) {
      console.error('[CreateLeague]', err);
      showToast(`Could not create league: ${err.message || 'Unknown error'}`, 'error');
      setSaving(false);
    }
  };

  return (
    <div className="pb-16 min-h-screen bg-bg">
      <div className="flex items-center p-4 border-b border-border bg-surface sticky top-0 z-10">
        <button onClick={onBack} className="text-xl mr-4 text-text-secondary">←</button>
        <h1 className="fz-display text-[var(--paper)] text-[18px]">{`${circle.name} · New League`}</h1>
      </div>
      <form onSubmit={create} className="p-4 flex flex-col gap-6 mt-4">
        <div className="flex flex-col gap-2">
          <label className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider">League Name</label>
          <div className="bg-surface border border-border p-1">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-transparent px-3 py-3 text-[15px] font-medium outline-none text-[var(--paper)]"
              placeholder="e.g. Champions Draft League"
              maxLength={40}
              required
            />
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <label className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider">League</label>
          {!tournaments ? <LoadingRows rows={3} /> : tournaments.length === 0 ? (
            <p className="text-[13px]" style={{ color: 'var(--mute)' }}>No tournament is open right now.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {tournaments.map(t => (
                <button
                  key={t.forza_id}
                  type="button"
                  onClick={() => setTournament(t.forza_id)}
                  className={`flex items-center justify-between p-3 border text-left transition-colors ${
                    tournament === t.forza_id
                      ? 'border-cyan bg-cyan/5'
                      : 'border-border bg-surface hover:border-cyan/40'
                  }`}
                >
                  <span className="text-[13px] font-bold uppercase tracking-wider text-[var(--paper)]">{t.name}</span>
                  {tournament === t.forza_id && (
                    <span className="text-[11px] font-bold uppercase tracking-wider text-cyan border border-cyan/40 px-1 py-[1px] leading-none">Selected</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
        {help && <ModeHelp onClose={() => setHelp(false)} />}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <label className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider">Format</label>
            <button
              type="button"
              onClick={() => setHelp(true)}
              title="What's the difference?"
              style={{ width: 16, height: 16, borderRadius: '50%', border: '1px solid var(--rule)', background: 'transparent', color: 'var(--mute)', fontSize: 'var(--fs-micro)', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontFamily: 'monospace' }}
            >?</button>
          </div>
          <div className="flex flex-col gap-3">
            {/* Classic */}
            <button
              type="button"
              onClick={() => setFormat('classic')}
              className={`flex flex-col items-start gap-2 p-3 border rounded text-left transition-colors ${
                format === 'classic'
                  ? 'border-white bg-white/5'
                  : 'border-border bg-surface hover:border-white/30'
              }`}
            >
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--paper)]">Classic</span>
              <span className="text-[11px] leading-snug" style={{ color: 'var(--paper)' }}>All managers build freely — the same player can appear in any squad.</span>
              <ul className="flex flex-col gap-[3px]">
                <li className="text-[11px]" style={{ color: 'var(--mute)' }}>• No draft required · join and pick</li>
                <li className="text-[11px]" style={{ color: 'var(--mute)' }}>• 6 free transfers per round</li>
              </ul>
            </button>

            {/* Draft (noduplicate) */}
            <button
              type="button"
              onClick={() => setFormat('noduplicate')}
              className={`flex flex-col items-start gap-2 p-3 border rounded text-left transition-colors ${
                format === 'noduplicate'
                  ? 'border-cyan bg-cyan/5'
                  : 'border-border bg-surface hover:border-cyan/40'
              }`}
            >
              <div className="flex items-center gap-2 w-full">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--paper)]">Draft</span>
                <span className="text-[11px] font-bold uppercase tracking-wider text-cyan border border-cyan/40 rounded px-1 py-[1px] leading-none">Recommended</span>
              </div>
              <span className="text-[11px] leading-snug" style={{ color: 'var(--paper)' }}>Each player owned by one manager — allocated by blind draft lottery.</span>
              <ul className="flex flex-col gap-[3px]">
                <li className="text-[11px]" style={{ color: 'var(--mute)' }}>• Submit ranked wishlist pre-season</li>
                <li className="text-[11px]" style={{ color: 'var(--mute)' }}>• Lottery resolves contested picks</li>
                <li className="text-[11px]" style={{ color: 'var(--mute)' }}>• New players between rounds by wishlist</li>
              </ul>
            </button>

            {/* Draft + H2H */}
            <button
              type="button"
              onClick={() => setFormat('noduplicate_h2h')}
              className={`flex flex-col items-start gap-2 p-3 border rounded text-left transition-colors ${
                format === 'noduplicate_h2h'
                  ? 'border-yellow-400 bg-yellow-400/5'
                  : 'border-border bg-surface hover:border-yellow-400/40'
              }`}
            >
              <div className="flex items-center gap-2 w-full">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--paper)]">Draft + H2H</span>
                <span style={{ fontFamily: "Archivo, sans-serif", fontSize: 'var(--fs-micro)', color: 'var(--gold-text)', border: '1px solid rgba(240,180,0,0.4)', padding: '1px 5px' }}>{/* inline: LeagueScreen must not import UiIcons (TDZ rule) */}<svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: 'inline-block', verticalAlign: '-0.125em' }}><path d="M4 4l10.5 10.5M4 4h3.5M4 4v3.5M13 16l3-3M16.5 16.5 20 20M20 4 9.5 14.5M20 4h-3.5M20 4v3.5M11 16l-3-3M7.5 16.5 4 20" /></svg> H2H</span>
              </div>
              <span className="text-[11px] leading-snug" style={{ color: 'var(--paper)' }}>Draft league with a parallel head-to-head competition each matchday.</span>
              <ul className="flex flex-col gap-[3px]">
                <li className="text-[11px]" style={{ color: 'var(--mute)' }}>• All draft rules apply</li>
                <li className="text-[11px]" style={{ color: 'var(--mute)' }}>• Win 5 pts · Draw 2 pts · Loss 0 pts</li>
                <li className="text-[11px]" style={{ color: 'var(--gold-text)' }}>• Two parallel tables: pts + H2H</li>
              </ul>
            </button>
          </div>
          <p className="text-[11px]" style={{ color: 'var(--mute)', marginTop: 2 }}>
            Both modes: max 3 players per club · position rules always apply
          </p>
        </div>
        <button type="submit" disabled={saving || !tournament || !name.trim()} className="w-full mt-4 bg-cyan text-white font-bold py-4 uppercase tracking-wider disabled:opacity-50">
          {saving ? 'Creating…' : 'Start Season'}
        </button>
      </form>
    </div>
  );
}

function ModeHelp({ onClose }) {
  return (
    <div role="presentation"
      onClick={() => onClose()}
      style={{
        position: 'fixed', inset: 0, zIndex: 'var(--z-popover)',
        background: 'rgba(0,0,0,0.75)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 16,
      }}
    >
      <div role="presentation"
        onClick={e => e.stopPropagation()}
        style={{
          background: 'var(--card)',
          border: '1px solid var(--rule)',
          width: '100%', maxWidth: 520,
          maxHeight: '82vh', overflowY: 'auto',
          display: 'flex', flexDirection: 'column',
          boxShadow: '0 24px 60px rgba(0,0,0,0.6)',
        }}
      >
        <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--rule)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ width: 3, height: 12, background: 'var(--accent)', flexShrink: 0 }} />
          <span style={{ fontFamily: 'monospace', fontSize: 'var(--fs-micro)', color: 'var(--paper, #e8e8e8)', flex: 1 }}>League Mode — Classic vs Draft</span>
          <button onClick={() => onClose()} style={{ background: 'none', border: 'none', color: 'var(--mute)', cursor: 'pointer', fontSize: 'var(--fs-heading)', lineHeight: 1 }}>✕</button>
        </div>
        <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 20 }}>
          {[
            {
              label: 'Draft + H2H', color: 'var(--gold-text)',
              summary: 'Draft league with a parallel head-to-head competition. Every matchday you face one opponent — winner takes 5 H2H pts, draw 2, loss 0.',
              rows: [
                ['Draft', 'All draft rules apply: a blind lottery, and every player has one owner.'],
                ['H2H', 'Each matchday your fantasy points total is compared against one opponent. Two parallel standings: classic pts + H2H pts.'],
                ['Scoring', 'Win 5 pts · Draw 2 pts · Loss 0 pts (configurable). Bye = automatic win.'],
                ['Schedule', 'Everyone meets everyone before anyone meets twice. The league admin makes the calendar on the admin page.'],
                ['Best for', 'Competitive groups wanting both individual excellence (classic) and weekly head-to-head drama (H2H).'],
              ],
            },
            {
              label: 'CLASSIC', color: 'var(--mute)',
              summary: 'All managers build freely. The same player can appear in multiple squads simultaneously.',
              rows: [
                ['Market', 'Open until the round deadline, and again after the last match of the round. Any player can be in several squads.'],
                ['Setup', 'No draft required. Managers can start picking immediately after joining.'],
                ['Transfers', '6 free per round. Your first squad is free.'],
                ['Best for', 'Casual groups, first-time leagues, tournaments where simplicity matters.'],
              ],
            },
            {
              label: 'DRAFT', color: 'var(--accent)',
              summary: 'Each player belongs to exactly one manager at a time. The season starts with a blind draft.',
              rows: [
                ['Draft', 'Everyone sends a ranked list of up to 45 players before the deadline, with no limits on position, club or price. A lottery decides who picks first, and the order turns around every round.'],
                ['After the draft', 'Between rounds you say which players you want and which you let go. The wishlist run gives each free player to one manager. 3 free transfers per round.'],
                ['Cup format', 'The club limit rises when few clubs are left, and then a player may belong to more than one manager.'],
                ['Incomplete squad', 'If your list runs out before you have 15 players, you complete the squad from who is left.'],
                ['Best for', 'Competitive leagues where fairness and player uniqueness define the game.'],
              ],
            },
          ].map(({ label, color, summary, rows }) => (
            <div key={label} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontFamily: 'monospace', fontSize: 'var(--fs-micro)', color, fontWeight: 700 }}>{label}</span>
                <span style={{ flex: 1, height: 1, background: 'var(--elev)' }} />
              </div>
              <p style={{ fontSize: 'var(--fs-label)', color: 'var(--text)', lineHeight: 1.5, margin: 0 }}>{summary}</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {rows.map(([k, v]) => (
                  <div key={k} style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: 10 }}>
                    <span style={{ fontFamily: 'monospace', fontSize: 'var(--fs-micro)', color: 'var(--mute)', paddingTop: 2 }}>{k}</span>
                    <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--mute)', lineHeight: 1.55 }}>{v}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
          <p style={{ fontSize: 'var(--fs-micro)', color: 'var(--mute)', lineHeight: 1.5, margin: 0, borderTop: '1px solid var(--rule)', paddingTop: 14 }}>
            In every league: 15 players (2 goalkeepers, 5 defenders, 5 midfielders, 3 forwards) and at most 3 from one club.
          </p>
        </div>
        <div style={{ padding: '10px 18px', borderTop: '1px solid var(--rule)', display: 'flex', justifyContent: 'flex-end' }}>
          <button className="hit-44" onClick={() => onClose()} style={{ background: 'transparent', border: '1px solid var(--rule)', color: 'var(--mute)', padding: '6px 14px', fontSize: 'var(--fs-micro)', cursor: 'pointer', fontFamily: 'monospace' }}>CLOSE</button>
        </div>
      </div>
    </div>
  );
}
