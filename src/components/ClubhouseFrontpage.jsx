import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useClubhouseFrontpage, FT_EMOJIS } from '../hooks/useClubhouseFrontpage';
import { ReactionStrip, LettersPanel } from './league/FrontpageInteractive';
import { Icon } from './UiIcons';

// Clubhouse Newspaper palette — intentional broadsheet design, NOT Kit Light tokens.
// FT_INK (#1A1A18) and FT_PAPER (#F2EEE5) are warm editorial colours that differ from
// the Kit Light --shell/--bg tokens by design: the newspaper sits inside a light-mode
// card but uses its own cream/dark-ink axis for the broadsheet feel.
// FT_SERIF uses var(--font-serif) — registered in src/index.css as the Clubhouse-only
// serif token (Georgia). All other surfaces use the 3-font system (display/body/mono).
const FT_INK    = '#1A1A18';   // intentional: warm dark ink (≠ --shell navy)
const FT_PAPER  = '#F2EEE5';   // intentional: warm cream broadsheet (≠ --bg)
const FT_CREAM  = '#EAE6DC';
const FT_RULE   = '#C8C4BA';
const FT_MUTE   = '#8A8680';
const FT_GOLD   = '#B5933A';
const FT_MONO   = 'JetBrains Mono, monospace';
const FT_SERIF  = 'var(--font-serif)';  // Georgia — registered token, Clubhouse-only
const FT_SLAB   = 'Archivo Black, Impact, sans-serif';
const FT_BODY   = 'Archivo, sans-serif';
const FT_SECTION_TEXT = '#4a4436';   // warm section-body tone, distinct from full-ink lead

const REGEN_COOLDOWN_MS = 4 * 60 * 60 * 1000;

// generated_at + 4h cooldown, ticking every 30s — used to show "next in Xh Ym" inline
// in the masthead instead of a separate bottom button, per the S-04 spec markup.
function useRegenCooldown(generatedAt) {
  const [label, setLabel] = useState(null);
  useEffect(() => {
    if (!generatedAt) { setLabel(null); return; }
    const nextAt = new Date(generatedAt).getTime() + REGEN_COOLDOWN_MS;
    function tick() {
      const remaining = nextAt - Date.now();
      if (remaining <= 0) { setLabel(null); return; }
      const h = Math.floor(remaining / 3600000);
      const m = Math.floor((remaining % 3600000) / 60000);
      setLabel(`${h}h${String(m).padStart(2, '0')}m`);
    }
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, [generatedAt]);
  return label;
}

function FtSection({ label, content, sectionKey, ft }) {
  if (!content) return null;
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_MUTE, marginBottom: 6 }}>
        {label}
      </div>
      <p style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-body)', color: FT_SECTION_TEXT, lineHeight: 1.65, margin: '0 0 8px' }}>
        {content}
      </p>
      <ReactionStrip
        sectionKey={sectionKey}
        toggleReaction={ft.toggleReaction}
        getReactionCounts={ft.getReactionCounts}
        isMyReaction={ft.isMyReaction}
        EMOJIS={FT_EMOJIS}
        ftInk={FT_INK} ftRule={FT_RULE} ftMute={FT_MUTE} ftMono={FT_MONO}
      />
      <LettersPanel
        sectionKey={sectionKey}
        addComment={ft.addComment}
        getComments={ft.getComments}
        deleteComment={ft.deleteComment}
        members={[]}
        currentUserId={null}
        isCommissioner={false}
        ftInk={FT_INK} ftRule={FT_RULE} ftMute={FT_MUTE} ftMono={FT_MONO} ftSerif={FT_SERIF}
      />
    </div>
  );
}

const FT_UP   = 'var(--good)';
const FT_DOWN = 'var(--danger)';

function Label({ children }) {
  return (
    <div style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_MUTE, marginBottom: 8 }}>
      {children}
    </div>
  );
}

function MoveBadge({ move }) {
  if (move === null || move === undefined) return null;
  if (move === 0) return <span style={{ color: FT_MUTE, fontFamily: FT_MONO, fontSize: 'var(--fs-micro)' }} aria-label="Sem alteração">=</span>;
  const up = move > 0;
  return (
    <span
      style={{ color: up ? FT_UP : FT_DOWN, fontFamily: FT_MONO, fontSize: 'var(--fs-micro)', fontWeight: 700 }}
      aria-label={up ? `Subiu ${move}` : `Desceu ${-move}`}
    >
      {up ? '▲' : '▼'}{Math.abs(move)}
    </span>
  );
}

function LeagueTable({ league }) {
  if (!league.table?.length) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {(league.standings ?? []).map((line, j) => (
          <div key={j} style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_SECTION_TEXT, lineHeight: 1.6 }}>{line}</div>
        ))}
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {league.table.map(r => (
        <div key={r.name} style={{ display: 'grid', gridTemplateColumns: '22px 1fr auto 34px', alignItems: 'baseline', gap: 6, padding: '4px 0', borderBottom: `1px dotted ${FT_RULE}` }}>
          <span style={{ fontFamily: FT_MONO, fontSize: 'var(--fs-micro)', color: FT_MUTE }}>{r.rank}</span>
          <span style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_INK, fontWeight: r.rank === 1 ? 700 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
          <span style={{ fontFamily: FT_MONO, fontSize: 'var(--fs-label)', color: FT_SECTION_TEXT }}>{r.pts} pts</span>
          <span style={{ textAlign: 'right' }}><MoveBadge move={r.move} /></span>
        </div>
      ))}
    </div>
  );
}

function RoundScores({ round }) {
  const scores = [...(round?.scores ?? [])].sort((a, b) => b.pts - a.pts);
  if (scores.length === 0) return null;
  const max = Math.max(...scores.map(s => s.pts), 1);
  return (
    <div style={{ marginTop: 14 }}>
      <Label>Jornada{round.number ? ` ${round.number}` : ''} · pontos de cada um</Label>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        {scores.map((s, i) => (
          <div key={s.name} style={{ display: 'grid', gridTemplateColumns: 'minmax(70px, 110px) 1fr 30px', alignItems: 'center', gap: 8 }}>
            <span style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_INK, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
            <span style={{ display: 'block', height: 8, background: FT_CREAM }}>
              <span style={{ display: 'block', height: '100%', width: `${Math.max(4, (s.pts / max) * 100)}%`, background: i === 0 ? FT_GOLD : FT_INK }} />
            </span>
            <span style={{ fontFamily: FT_MONO, fontSize: 'var(--fs-label)', color: FT_SECTION_TEXT, textAlign: 'right' }}>{s.pts}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ClassificationSection({ leagues }) {
  const withStandings = (leagues ?? []).filter(l => l?.table?.length > 0 || l?.standings?.length > 0);
  if (withStandings.length === 0) return null;
  return (
    <div style={{ marginBottom: 20, borderTop: `1px solid ${FT_RULE}`, paddingTop: 18 }}>
      <Label><Icon name="chart" /> Classificação</Label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 24 }}>
        {withStandings.map((l, i) => (
          <div key={i}>
            <div style={{ fontFamily: FT_SERIF, fontWeight: 700, fontSize: 'var(--fs-body)', color: FT_INK, marginBottom: 6 }}>
              {l.name}
            </div>
            <LeagueTable league={l} />
            <RoundScores round={l.round} />
          </div>
        ))}
      </div>
    </div>
  );
}

function RecapSection({ ai }) {
  if (!ai?.round_recap && !(ai?.movers?.length > 0)) return null;
  return (
    <div style={{ marginBottom: 20, borderTop: `1px solid ${FT_RULE}`, paddingTop: 18 }}>
      <Label><Icon name="newspaper" /> Crónica da jornada</Label>
      {ai.round_recap && (
        <p style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-body)', color: FT_SECTION_TEXT, lineHeight: 1.65, margin: '0 0 12px' }}>
          {ai.round_recap}
        </p>
      )}
      {ai.movers?.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {ai.movers.map((m, i) => (
            <div key={i} style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_SECTION_TEXT, lineHeight: 1.5 }}>
              <strong style={{ color: FT_INK }}>{m.name}</strong> — {m.line}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StatList({ title, rows, render }) {
  if (!rows?.length) return null;
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontFamily: FT_MONO, fontSize: 'var(--fs-micro)', color: FT_MUTE, marginBottom: 4 }}>{title}</div>
      {rows.map((r, i) => (
        <div key={r.name} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_SECTION_TEXT, padding: '2px 0' }}>
          <span><span style={{ color: FT_MUTE }}>{i + 1}.</span> <strong style={{ color: FT_INK }}>{r.name}</strong></span>
          <span style={{ fontFamily: FT_MONO }}>{render(r)}</span>
        </div>
      ))}
    </div>
  );
}

function BetsSection({ leagues, ai }) {
  const withBets = (leagues ?? []).filter(l => l?.bets && (l.bets.last || l.bets.open?.length));
  if (withBets.length === 0) return null;
  return (
    <div style={{ marginBottom: 20, borderTop: `1px solid ${FT_RULE}`, paddingTop: 18 }}>
      <Label><Icon name="flame" /> As Apostas</Label>
      {ai?.bets_take && (
        <p style={{ fontFamily: FT_SERIF, fontStyle: 'italic', fontSize: 'var(--fs-body)', color: FT_INK, lineHeight: 1.6, margin: '0 0 14px' }}>
          {ai.bets_take}
        </p>
      )}
      {withBets.map((l, i) => {
        const b = l.bets;
        return (
          <div key={i} style={{ marginBottom: 16 }}>
            {withBets.length > 1 && (
              <div style={{ fontFamily: FT_SERIF, fontWeight: 700, color: FT_INK, marginBottom: 8 }}>{l.name}</div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 24 }}>
              <div>
                <div style={{ fontFamily: FT_BODY, fontWeight: 700, fontSize: 'var(--fs-label)', color: FT_INK, marginBottom: 8 }}>Última aposta</div>
                {b.last && (
                  <>
                    <div style={{ fontFamily: FT_SERIF, fontSize: 'var(--fs-body)', color: FT_INK, lineHeight: 1.35 }}>{b.last.title}</div>
                    <div style={{ fontFamily: FT_MONO, fontSize: 'var(--fs-micro)', color: FT_GOLD, margin: '4px 0 6px' }}>{b.last.reward}</div>
                    <div style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_SECTION_TEXT, lineHeight: 1.5 }}>
                      {b.last.winners.length === 0
                        ? `Ninguém acertou (${b.last.submissions} ${b.last.submissions === 1 ? 'palpite' : 'palpites'}).`
                        : `Acertaram ${b.last.winners.length} de ${b.last.submissions}: ${b.last.winners.join(', ')}.`}
                    </div>
                  </>
                )}
                {b.open?.length > 0 && (
                  <div style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_MUTE, marginTop: 10 }}>
                    A decorrer: {b.open.map(o => o.title).join(' · ')}
                  </div>
                )}
              </div>
              <div>
                <div style={{ fontFamily: FT_BODY, fontWeight: 700, fontSize: 'var(--fs-label)', color: FT_INK, marginBottom: 8 }}>
                  Historial · {b.total} {b.total === 1 ? 'aposta resolvida' : 'apostas resolvidas'}
                </div>
                <StatList title="QUEM MAIS APOSTA" rows={b.mostActive} render={r => `${r.answered} apostas`} />
                <StatList title="MAIS CERTEIROS" rows={b.mostAccurate} render={r => `${r.accuracy}% (${r.correct}/${r.answered})`} />
                <StatList title="PIOR PONTARIA" rows={b.coldest} render={r => `${r.accuracy}% (${r.correct}/${r.answered})`} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function EditionView({ edition, ft, circleName, isOwner, onGenerate, generating, genError }) {
  const dateLabel = new Date(edition.edition_date).toLocaleDateString('pt-PT', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
  const cooldownLabel = useRegenCooldown(edition.generated_at);

  return (
    <div style={{ background: FT_PAPER, color: FT_INK, fontFamily: FT_BODY, padding: '24px 20px 32px' }}>

      {/* Masthead — single combined meta line with inline regenerate control, double-rule close */}
      <div style={{ textAlign: 'center', paddingBottom: 14, marginBottom: 18, borderBottom: `3px double ${FT_INK}` }}>
        <div style={{ fontFamily: FT_SERIF, fontWeight: 700, fontSize: 'var(--fs-title)', letterSpacing: '-0.01em', color: FT_INK, lineHeight: 1, marginBottom: 6 }}>
          O Jornal
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', gap: 8, fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_MUTE }}>
          <span>Edição n.º {edition.edition_number} · {dateLabel} · {circleName}</span>
          {isOwner && (
            cooldownLabel ? (
              <span>↻ Regenerar (dono · próxima em {cooldownLabel})</span>
            ) : (
              <button
                onClick={onGenerate}
                disabled={generating}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: FT_GOLD,
                  fontFamily: FT_BODY,
                  fontSize: 'var(--fs-label)',
                  fontWeight: 700,
                  cursor: generating ? 'default' : 'pointer',
                  minHeight: 'var(--tap)',
                  padding: '0 8px',
                }}
              >
                {generating ? '↻ A gerar…' : '↻ Regenerar (dono)'}
              </button>
            )
          )}
        </div>
        {genError && (
          <div style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: 'var(--danger)', marginTop: 8 }}>{genError}</div>
        )}
      </div>

      {/* Commissioner notices — verbatim, so an admin announcement is never lost in the AI copy */}
      {(edition.raw_input?.announcements ?? []).map((a, i) => (
        <div key={i} style={{ background: FT_INK, color: FT_PAPER, padding: '12px 14px', marginBottom: 16 }}>
          <div style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_GOLD, marginBottom: 6 }}>
            <Icon name="megaphone" /> Aviso do comissário{a.league ? ` · ${a.league}` : ''}
          </div>
          <div style={{ fontFamily: FT_SERIF, fontWeight: 700, fontSize: 'var(--fs-body)', lineHeight: 1.3 }}>{a.headline}</div>
          {(a.bullets ?? []).map((b, j) => (
            <div key={j} style={{ fontFamily: FT_SERIF, fontSize: 'var(--fs-label)', lineHeight: 1.5, marginTop: 4 }}>{b}</div>
          ))}
        </div>
      ))}

      {/* Lead story */}
      {edition.headline && (
        <div style={{ marginBottom: 20 }}>
          <h2 style={{ fontFamily: FT_SERIF, fontWeight: 700, fontSize: 'var(--fs-title)', lineHeight: 1.2, color: FT_INK, margin: '0 0 10px' }}>
            {edition.headline}
          </h2>
          {edition.deck && (
            <p style={{ fontFamily: FT_SERIF, fontSize: 'var(--fs-body)', lineHeight: 1.65, color: FT_INK, margin: '0 0 8px', fontStyle: 'italic' }}>
              {edition.deck}
            </p>
          )}
          <div style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_MUTE, marginTop: 10 }}>
            Redação d'O Jornal
          </div>
          <ReactionStrip
            sectionKey="lead"
            toggleReaction={ft.toggleReaction}
            getReactionCounts={ft.getReactionCounts}
            isMyReaction={ft.isMyReaction}
            EMOJIS={FT_EMOJIS}
            ftInk={FT_INK} ftRule={FT_RULE} ftMute={FT_MUTE} ftMono={FT_MONO}
          />
          <LettersPanel
            sectionKey="lead"
            addComment={ft.addComment}
            getComments={ft.getComments}
            deleteComment={ft.deleteComment}
            members={[]}
            currentUserId={null}
            isCommissioner={false}
            ftInk={FT_INK} ftRule={FT_RULE} ftMute={FT_MUTE} ftMono={FT_MONO} ftSerif={FT_SERIF}
          />
        </div>
      )}

      {/* Round recap, classification with movement + round scores, then bets */}
      <RecapSection ai={edition.raw_input?.ai} />
      <ClassificationSection leagues={edition.raw_input?.leagues} />
      <BetsSection leagues={edition.raw_input?.leagues} ai={edition.raw_input?.ai} />

      {/* Hot Take / Wooden Spoon / Transfer Desk — 3-column grid on wide, stacked on narrow */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 20, borderTop: `1px solid ${FT_RULE}`, paddingTop: 18 }}>
        {edition.hot_take && (
          <FtSection label={<><Icon name="flame" /> Opinião Quente</>} content={edition.hot_take} sectionKey="hot_take" ft={ft} />
        )}
        {edition.wooden_spoon && (
          <FtSection label={<><Icon name="spoon" /> Colher de Pau</>} content={edition.wooden_spoon} sectionKey="scores" ft={ft} />
        )}
        {edition.transfer_rumour && (
          <FtSection label={<><Icon name="newspaper" /> Mercado</>} content={edition.transfer_rumour} sectionKey="transfers" ft={ft} />
        )}
      </div>
    </div>
  );
}

function EmptyState({ isOwner, onGenerate, generating, genError }) {
  return (
    <div style={{ background: FT_PAPER, color: FT_INK, padding: '48px 20px', textAlign: 'center' }}>
      <div style={{ fontFamily: FT_SLAB, fontSize: 'var(--fs-title)', letterSpacing: '.04em', color: FT_INK, marginBottom: 4 }}>
        O Jornal
      </div>
      <div style={{ height: 2, background: FT_INK, maxWidth: 200, margin: '0 auto 20px' }} />
      <p style={{ fontFamily: FT_SERIF, fontSize: 'var(--fs-body)', color: FT_MUTE, fontStyle: 'italic', lineHeight: 1.6, marginBottom: 24, maxWidth: 320, margin: '0 auto 24px' }}>
        Ainda não há edição publicada hoje. O Jornal ganha vida assim que as tuas ligas arrancarem.
      </p>
      {isOwner && (
        <div>
          <button
            onClick={onGenerate}
            disabled={generating}
            style={{
              minHeight: 'var(--tap)', padding: '11px 24px',
              border: 'none',
              background: FT_GOLD,
              color: FT_PAPER,
              fontFamily: FT_MONO,
              fontSize: 'var(--fs-micro)',
              fontWeight: 700,
              
              cursor: generating ? 'default' : 'pointer',
            }}
          >
            {generating ? 'A gerar…' : 'Publicar edição especial →'}
          </button>
          {genError && (
            <div style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: 'var(--danger)', marginTop: 10 }}>{genError}</div>
          )}
          <p style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_MUTE, marginTop: 10 }}>
            Como dono do Clubhouse · máx. 1 por cada 4 horas
          </p>
        </div>
      )}
    </div>
  );
}

function formatEditionDate(d) {
  return new Date(`${d}T00:00:00Z`).toLocaleDateString('pt-PT', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

// "Today" shows the current edition (or the empty state if none yet); the
// dropdown lists only earlier dates that actually have an edition.
function EditionPicker({ ft }) {
  const earlier = ft.archive.filter(e => e.edition_date !== ft.today);
  if (earlier.length === 0) return null;
  return (
    <div style={{ background: FT_CREAM, borderBottom: `1px solid ${FT_RULE}`, padding: '10px 20px', display: 'flex', alignItems: 'center', gap: 10 }}>
      <button
        onClick={() => ft.selectDate(null)}
        aria-pressed={ft.isToday}
        style={{
          minHeight: 'var(--tap)', padding: '0 16px', cursor: 'pointer', flexShrink: 0,
          fontFamily: FT_BODY, fontSize: 'var(--fs-label)', fontWeight: 700,
          border: `1px solid ${ft.isToday ? FT_INK : FT_RULE}`,
          background: ft.isToday ? FT_INK : 'transparent',
          color: ft.isToday ? FT_PAPER : FT_INK,
        }}
      >
        Hoje
      </button>
      <select
        aria-label="Edições anteriores"
        value={ft.isToday ? '' : ft.viewDate}
        onChange={(e) => ft.selectDate(e.target.value || null)}
        style={{
          flex: 1, minWidth: 0, minHeight: 'var(--tap)', padding: '0 10px',
          fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_INK,
          background: ft.isToday ? 'transparent' : FT_PAPER,
          border: `1px solid ${ft.isToday ? FT_RULE : FT_INK}`,
        }}
      >
        <option value="">Edições anteriores…</option>
        {earlier.map(e => (
          <option key={e.edition_date} value={e.edition_date}>
            {formatEditionDate(e.edition_date)} · #{e.edition_number}
          </option>
        ))}
      </select>
    </div>
  );
}

export default function ClubhouseFrontpage({ circleId, circleName, isOwner }) {
  const ft = useClubhouseFrontpage(circleId, { withArchive: true });
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');

  async function handleGenerate() {
    setGenerating(true);
    setGenError('');
    try {
      const { error } = await supabase.functions.invoke('generate-frontpage-edition', {
        body: { circle_id: circleId },
      });
      if (error) throw new Error(error.message ?? 'Falha ao gerar a edição');
      ft.refresh();
    } catch (err) {
      const msg = err?.message ?? '';
      setGenError(
        msg.includes('já publicada')
          ? msg
          : 'Não foi possível gerar a edição. Tenta de novo daqui a pouco.'
      );
    } finally {
      setGenerating(false);
    }
  }

  let body;
  if (ft.loading) {
    body = (
      <div style={{ background: FT_PAPER, padding: '48px 20px', textAlign: 'center' }}>
        <div style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_MUTE }}>
          A carregar O Jornal…
        </div>
      </div>
    );
  } else if (!ft.edition) {
    body = (
      <EmptyState
        isOwner={isOwner && ft.isToday}
        onGenerate={handleGenerate}
        generating={generating}
        genError={genError}
      />
    );
  } else {
    body = (
      <EditionView
        edition={ft.edition}
        ft={ft}
        circleName={circleName ?? 'Clubhouse'}
        isOwner={isOwner && ft.isToday}
        onGenerate={handleGenerate}
        generating={generating}
        genError={genError}
      />
    );
  }

  return (
    <>
      <EditionPicker ft={ft} />
      {body}
    </>
  );
}
