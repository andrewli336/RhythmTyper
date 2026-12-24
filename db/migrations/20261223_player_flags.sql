BEGIN;

-- account-level flags from scores or unfinished attempts.
-- deleting a score removes its linked flags.
CREATE TABLE player_flags (
  id              BIGSERIAL PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score_id        TEXT REFERENCES scores(id) ON DELETE CASCADE,
  source          TEXT NOT NULL,
  mapset_id       TEXT NOT NULL,
  difficulty_name TEXT NOT NULL,
  kind            TEXT NOT NULL,
  details         JSONB NOT NULL DEFAULT '{}'::jsonb,
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'cleared', 'confirmed')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at     TIMESTAMPTZ,
  reviewed_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (user_id, source, kind)
);

CREATE INDEX player_flags_score ON player_flags (score_id) WHERE score_id IS NOT NULL;
CREATE INDEX player_flags_pending ON player_flags (status, created_at DESC, id DESC);

COMMIT;
