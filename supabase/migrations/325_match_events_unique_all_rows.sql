-- match_events: make the unique index a plain one so the ingest upsert
-- (onConflict fixture_id,type,minute,player_id) can use it. The old partial index
-- (WHERE player_id IS NOT NULL) made every upsert fail with 42P10, so no
-- player-linked event was ever stored. Events without a player_id are inserted
-- separately and are unaffected (NULLs never collide in a unique index).
DROP INDEX IF EXISTS match_events_ingest_unique;
CREATE UNIQUE INDEX match_events_ingest_unique ON match_events (fixture_id, type, minute, player_id);
