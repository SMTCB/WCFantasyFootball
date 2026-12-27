import { useState } from 'react';
import { joinError } from '../../lib/clubhouseText';
import Button from '../Button';
import Card from '../ui/Card';

const MONO = { fontFamily: 'Archivo, sans-serif' };
const HEAD = { fontFamily: 'Archivo Black, sans-serif' };
const BODY = { fontFamily: 'Archivo, sans-serif' };

// Find, join or create a Clubhouse, at the bottom of Home.
export default function FindOrCreatePanel({ searchClubhouses, joinCircleByCode, createCircle, creating, setCreating }) {
  const [newName, setNewName] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const [createErr, setCreateErr] = useState('');

  const [code, setCode] = useState('');
  const [joinBusy, setJoinBusy] = useState(false);
  const [joinErr, setJoinErr] = useState('');

  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchJoining, setSearchJoining] = useState(null);
  const [searchErr, setSearchErr] = useState('');

  async function handleCreate(e) {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreateBusy(true); setCreateErr('');
    try { await createCircle(newName.trim()); setNewName(''); setCreating(false); }
    catch (e) { setCreateErr(joinError(e, 'Could not create the Clubhouse. Try again.')); }
    finally { setCreateBusy(false); }
  }

  async function handleJoinByCode(e) {
    e.preventDefault();
    if (code.trim().length < 6) return;
    setJoinBusy(true); setJoinErr('');
    try { await joinCircleByCode(code.trim()); setCode(''); }
    catch (e) { setJoinErr(joinError(e, 'Could not join that Clubhouse. Try again.')); }
    finally { setJoinBusy(false); }
  }

  async function handleSearch(e) {
    e.preventDefault();
    if (query.trim().length < 2) return;
    setSearchBusy(true); setSearchErr('');
    try { setResults(await searchClubhouses(query)); }
    catch (e) { setSearchErr(joinError(e, 'Could not search. Try again.')); }
    finally { setSearchBusy(false); }
  }

  async function handleSearchJoin(inviteCode) {
    setSearchJoining(inviteCode); setSearchErr('');
    try { await joinCircleByCode(inviteCode); }
    catch (e) { setSearchErr(joinError(e, 'Could not join that Clubhouse. Try again.')); }
    finally { setSearchJoining(null); }
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 20 }}>
        {/* Create — primary */}
        <div style={{ flex: '1 1 240px', background: 'var(--card)', border: '1px solid var(--rule)', borderLeft: '4px solid var(--accent)', borderRadius: 'var(--radius)', padding: '18px 18px' }}>
          <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 8 }}>
            Start fresh
          </div>
          <div style={{ ...HEAD, fontSize: 'var(--fs-body)', color: 'var(--paper)', marginBottom: 6 }}>Create a Clubhouse</div>
          <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 14 }}>
            Name it, invite your group, add competitions as you go
          </div>

          {creating ? (
            <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <input
                autoFocus
                value={newName}
                onChange={e => setNewName(e.target.value)}
                placeholder="e.g. The Friday Night Crew"
                maxLength={40}
                className="ffl-input"
              />
              {createErr && <div style={{ ...BODY, fontSize: 'var(--fs-label)', color: 'var(--danger)' }}>{createErr}</div>}
              <Button fullWidth
                type="submit"
                disabled={createBusy || !newName.trim()}>
                {createBusy ? 'Creating…' : 'Create Clubhouse'}
              </Button>
            </form>
          ) : (
            <Button fullWidth
              onClick={() => setCreating(true)}>
              Create a new Clubhouse
            </Button>
          )}
        </div>

        {/* Join by code — secondary */}
        <div style={{ flex: '1 1 240px', background: 'var(--card)', border: '1px solid var(--rule)', borderRadius: 'var(--radius)', padding: '18px 18px' }}>
          <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 8 }}>
            Have a code?
          </div>
          <div style={{ ...HEAD, fontSize: 'var(--fs-body)', color: 'var(--paper)', marginBottom: 6 }}>Join with an invite</div>
          <form onSubmit={handleJoinByCode} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
            <input
              value={code}
              onChange={e => setCode(e.target.value.toUpperCase())}
              placeholder="FK-XXXXX"
              maxLength={8}
              className="ffl-input" style={{ ...MONO, fontWeight: 600, letterSpacing: '0.1em' }}
            />
            {joinErr && <div style={{ ...BODY, fontSize: 'var(--fs-label)', color: 'var(--danger)' }}>{joinErr}</div>}
            <Button fullWidth
              type="submit"
              disabled={joinBusy || code.trim().length < 6}>
              {joinBusy ? 'Joining…' : 'Join Clubhouse'}
            </Button>
          </form>
        </div>
      </div>

      {/* Search public clubhouses */}
      <Card padded={false} style={{ padding: '18px 18px' }}>
        <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 10 }}>
          Search public Clubhouses
        </div>
        <form onSubmit={handleSearch} style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search by name…"
            className="ffl-input" style={{ flex: 1 }}
          />
          <button
            type="submit"
            disabled={searchBusy || query.trim().length < 2}
            style={{ minHeight: 'var(--tap)', padding: '10px 16px', background: searchBusy || query.trim().length < 2 ? 'var(--mute)' : 'var(--accent)', color: 'var(--on-accent)', border: 'none', borderRadius: 'var(--radius)', ...BODY, fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
          >
            {searchBusy ? '…' : 'Search'}
          </button>
        </form>

        {searchErr && <div style={{ ...BODY, fontSize: 'var(--fs-label)', color: 'var(--danger)', marginBottom: 12 }}>{searchErr}</div>}

        {results !== null && results.length === 0 && (
          <div style={{ textAlign: 'center', padding: '24px 0', ...BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
            No public Clubhouses found for "{query}".
          </div>
        )}

        {results !== null && results.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {results.map(r => (
              <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '12px 14px', background: 'var(--elev)', border: '1px solid var(--rule)', borderRadius: 'var(--radius)' }}>
                <div>
                  <div style={{ ...HEAD, fontSize: 'var(--fs-body)', color: 'var(--paper)' }}>{r.name}</div>
                  <div style={{ ...BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', marginTop: 2 }}>
                    {r.member_count} {r.member_count === 1 ? 'member' : 'members'}
                  </div>
                </div>
                {r.already_member ? (
                  <span style={{ fontSize: 'var(--fs-label)', color: 'var(--positive)', fontWeight: 700 }}>Joined ✓</span>
                ) : (
                  <Button size="sm"
                    onClick={() => handleSearchJoin(r.invite_code)}
                    disabled={searchJoining === r.invite_code}>
                    {searchJoining === r.invite_code ? 'Joining…' : 'Join'}
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}

        {results === null && !searchBusy && (
          <div style={{ textAlign: 'center', padding: '24px 0', ...BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.8 }}>
            Search for public Clubhouses by name.<br />
            Private Clubhouses are invite-code only.
          </div>
        )}
      </Card>
    </div>
  );
}
