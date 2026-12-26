// Post news, a small ad or a quote, and ask for a special edition.
import { useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { MONO, btnBase } from './look';

// ── League News form — Breaking News / Classified Ad / Pin Quote / Special Edition
export function NewsPostForm({ leagueId, setCommMsg, isMobile = false }) {
  const [postType,     setPostType]     = useState('breaking_news');
  const [headline,     setHeadline]     = useState('');
  const [bulletsText,  setBulletsText]  = useState('');
  const [quoteText,    setQuoteText]    = useState('');
  const [quoteAuthor,  setQuoteAuthor]  = useState('');
  const [posting,      setPosting]      = useState(false);
  const [generating,   setGenerating]   = useState(false);

  const POST_TYPES = [
    { key: 'breaking_news', label: 'Breaking news' },
    { key: 'classified',    label: 'Classified ad'  },
    { key: 'pin_quote',     label: 'Pin quote'      },
  ];

  const handlePost = async () => {
    if (postType === 'pin_quote') {
      if (!quoteText.trim()) return;
      setPosting(true);
      const rows = [
        { league_id: leagueId, config_key: 'frontpage_pinned_quote',        config_value: quoteText.trim() },
        { league_id: leagueId, config_key: 'frontpage_pinned_quote_author', config_value: quoteAuthor.trim() || '' },
      ];
      const { error } = await supabase
        .from('league_config')
        .upsert(rows, { onConflict: 'league_id,config_key' });
      setPosting(false);
      if (error) {
        setCommMsg({ type: 'err', text: `Failed to pin quote: ${error.message}` });
      } else {
        setCommMsg({ type: 'ok', text: 'Quote pinned — visible on the Frontpage.' });
        setQuoteText('');
        setQuoteAuthor('');
      }
      return;
    }

    if (!headline.trim()) return;
    setPosting(true);
    const bullets = bulletsText.split('\n').map(l => l.trim()).filter(Boolean);
    const { error } = await supabase.from('gazette_entries').insert({
      league_id:    leagueId,
      entry_type:   postType,
      headline:     headline.trim(),
      bullets:      bullets.length ? bullets : null,
      published_at: new Date().toISOString(),
    });
    setPosting(false);
    if (error) {
      setCommMsg({ type: 'err', text: `Failed to post: ${error.message}` });
    } else {
      setCommMsg({ type: 'ok', text: postType === 'classified' ? 'Classified posted.' : 'News posted to league activity and the Paper.' });
      // Fire-and-forget: refresh the Clubhouse Frontrow so the announcement is front-page news.
      if (postType === 'breaking_news') {
        supabase.functions.invoke('generate-frontpage-edition', { body: { announce_league_id: leagueId } }).catch(() => {});
      }
      setHeadline('');
      setBulletsText('');
    }
  };

  const handleGenerateEdition = async () => {
    setGenerating(true);
    const { error } = await supabase.functions.invoke('generate-frontpage-edition', {
      body: { league_id: leagueId },
    });
    setGenerating(false);
    if (error) {
      const msg = error.message ?? '';
      if (msg.includes('429') || msg.includes('RATE_LIMIT')) {
        setCommMsg({ type: 'err', text: 'Edition generated recently — wait 4h before triggering again.' });
      } else {
        setCommMsg({ type: 'err', text: `Generation failed: ${msg}` });
      }
    } else {
      setCommMsg({ type: 'ok', text: 'Special edition generated — refresh the Frontpage tab to see it.' });
    }
  };

  const pad = isMobile ? '0 14px' : '16px 24px';
  const canPost = postType === 'pin_quote' ? !!quoteText.trim() : !!headline.trim();

  return (
    <div style={{ padding: pad, display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Type selector */}
      <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid var(--rule)' }}>
        {POST_TYPES.map(t => (
          <button className="hit-44"
            key={t.key}
            onClick={() => setPostType(t.key)}
            style={{
              padding: '6px 12px', border: 'none', cursor: 'pointer',
              fontFamily: MONO, fontSize: 'var(--fs-label)',
              background: postType === t.key ? 'var(--elev)' : 'transparent',
              color: postType === t.key ? 'var(--paper)' : 'var(--mute)',
              borderBottom: postType === t.key ? '2px solid var(--danger)' : '2px solid transparent',
              marginBottom: -1,
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Fields */}
      {postType === 'pin_quote' ? (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>Quote text</span>
            <input
              type="text"
              placeholder="e.g. May the best manager win — good luck everyone"
              value={quoteText}
              onChange={e => setQuoteText(e.target.value)}
              maxLength={280}
              className="ffl-input"
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>AUTHOR (OPTIONAL)</span>
            <input
              type="text"
              placeholder="e.g. The Commissioner"
              value={quoteAuthor}
              onChange={e => setQuoteAuthor(e.target.value)}
              maxLength={60}
              className="ffl-input"
            />
          </div>
        </>
      ) : (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>
              {postType === 'classified' ? 'Ad headline' : 'HEADLINE'}
            </span>
            <input
              type="text"
              placeholder={postType === 'classified'
                ? 'e.g. WANTED: Left winger, experienced. Contact the market.'
                : 'e.g. Transfer window opens Monday — plan your moves'}
              value={headline}
              onChange={e => setHeadline(e.target.value)}
              maxLength={200}
              className="ffl-input"
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
              Details · one line each (optional)
            </span>
            <textarea
              placeholder={postType === 'classified'
                ? 'Budget: €4.5M\nPreference: 4-3-3 roles'
                : 'Deadline: Sunday 22:00\nUse the market to find value\nTop tip: check injuries'}
              value={bulletsText}
              onChange={e => setBulletsText(e.target.value)}
              rows={3}
              className="ffl-input"
            />
          </div>
        </>
      )}

      <button
        onClick={handlePost}
        disabled={posting || !canPost}
        style={{
          ...btnBase, fontSize: 'var(--fs-label)',
          background: posting || !canPost ? 'var(--elev)' : 'var(--danger)',
          color: posting || !canPost ? 'var(--mute)' : 'var(--paper)',
          cursor: posting || !canPost ? 'not-allowed' : 'pointer',
          alignSelf: 'flex-start',
        }}
      >
        {posting ? 'Posting…' : postType === 'pin_quote' ? 'Pin quote →' : 'Post to league →'}
      </button>

      {/* Special Edition generator */}
      <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 14, marginTop: 4 }}>
        <div style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 8 }}>
          Ai special edition · the frontrow
        </div>
        <p style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.5, marginBottom: 10 }}>
          Generate a fresh AI-written edition now — headline, hot take, wooden spoon, transfer rumour. Shows immediately on the Frontpage. 4h rate limit.
        </p>
        <button
          onClick={handleGenerateEdition}
          disabled={generating}
          style={{
            ...btnBase, fontSize: 'var(--fs-label)',
            background: generating ? 'var(--elev)' : 'var(--gold)',
            color: generating ? 'var(--mute)' : 'var(--bg)',
            cursor: generating ? 'not-allowed' : 'pointer',
            alignSelf: 'flex-start',
          }}
        >
          {generating ? 'Generating…' : 'Generate special edition →'}
        </button>
      </div>
    </div>
  );
}
