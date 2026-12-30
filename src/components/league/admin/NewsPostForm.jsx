// Post news or a small ad.
import { useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { MONO, btnBase } from './look';

export function NewsPostForm({ leagueId, setCommMsg, isMobile = false }) {
  const [postType,     setPostType]     = useState('breaking_news');
  const [headline,     setHeadline]     = useState('');
  const [bulletsText,  setBulletsText]  = useState('');
  const [posting,      setPosting]      = useState(false);

  const POST_TYPES = [
    { key: 'breaking_news', label: 'Breaking news' },
    { key: 'classified',    label: 'Classified ad'  },
  ];

  const handlePost = async () => {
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

  const pad = isMobile ? '0 14px' : '16px 24px';
  const canPost = !!headline.trim();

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
        {posting ? 'Posting…' : 'Post to league →'}
      </button>
    </div>
  );
}
