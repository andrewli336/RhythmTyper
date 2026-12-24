-- =============================================================================
-- Rhythm Typer — Postgres schema
--
--   * IDs are TEXT, because they're baked into Firebase Auth and shared URLs
--   * Each fact lives in one place: usernames and titles are JOINed, not copied
--   * Anything derivable is a query or view, except first_places, which keeps
--     "when you took #1" history
--   * All history is kept, and scores and plays are keyed for monthly partitions
-- =============================================================================

-- ---------- shared trigger: keep updated_at current --------------------------
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- ---------- maps: record when the status began --------------------------
-- A trigger sets it, so no status change can forget it, even one made by hand
-- The *_at columns can't be used instead, because several routes clear them
CREATE OR REPLACE FUNCTION set_status_since() RETURNS trigger AS $$
BEGIN
  NEW.status_since = now();
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- =============================================================================
-- IDENTITY & PROFILE
-- =============================================================================

-- Gameplay counters live in player_stats so this table hardly changes and caches well
CREATE TABLE users (
  id                TEXT PRIMARY KEY,              -- the Firebase Auth UID (kept forever)
  username          TEXT NOT NULL,                 -- in the casing the player typed
  country           TEXT NOT NULL DEFAULT 'XX',    -- ISO 3166-1 alpha-2
  region            TEXT,                          -- ISO 3166-2 (e.g. US-CA), optional
  description       TEXT,                          -- the profile bio
  avatar_url        TEXT,
  provider          TEXT,                          -- the OAuth provider ('discord', 'google', …)
  preferences       JSONB NOT NULL DEFAULT '{}',   -- unused
  is_admin          BOOLEAN NOT NULL DEFAULT false,
  is_nominator      BOOLEAN NOT NULL DEFAULT false, -- allowed to nominate maps
  is_rank_manager   BOOLEAN NOT NULL DEFAULT false, -- can rank/unrank and manage BN permissions
  discord_id        TEXT,                          -- linked through /admin/linkDiscordId
  banned            BOOLEAN NOT NULL DEFAULT false,
  banned_at         TIMESTAMPTZ,
  banned_by         TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at        TIMESTAMPTZ
);
-- The database makes sure names are unique, ignoring case
CREATE UNIQUE INDEX users_username_unique ON users (lower(username)) WHERE deleted_at IS NULL;
-- Unique, because the bot works out who's calling it from their Discord id
CREATE UNIQUE INDEX users_discord ON users (discord_id)
  WHERE discord_id IS NOT NULL AND deleted_at IS NULL;
CREATE TRIGGER users_updated BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Every name change, for rename cooldowns, impersonation checks and "formerly known as"
CREATE TABLE username_history (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id),
  old_username  TEXT NOT NULL,
  new_username  TEXT NOT NULL,
  changed_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX username_history_user ON username_history (user_id, changed_at DESC);
CREATE INDEX username_history_old ON username_history (lower(old_username));

-- Kept apart from `users` so each score submission writes less
-- The fillfactor leaves free space in each page so updates can happen in place
CREATE TABLE player_stats (
  user_id          TEXT PRIMARY KEY REFERENCES users(id),
  total_pp         DOUBLE PRECISION NOT NULL DEFAULT 0,
  accuracy         DOUBLE PRECISION NOT NULL DEFAULT 0,   -- weighted average of the top plays
  play_count       INTEGER NOT NULL DEFAULT 0,
  total_score      BIGINT NOT NULL DEFAULT 0,
  ranked_score     BIGINT NOT NULL DEFAULT 0,             -- the sum of the best score on each difficulty
  playtime_ms      BIGINT NOT NULL DEFAULT 0,             -- SUM(attempts.duration_ms) (recomputePlaytime)
  total_playtime   BIGINT GENERATED ALWAYS AS (playtime_ms / 1000) STORED, -- in seconds, which is what everything reads
  level            INTEGER NOT NULL DEFAULT 0,
  experience       BIGINT NOT NULL DEFAULT 0,
  global_rank      INTEGER,
  country_rank     INTEGER,
  -- grade counts as proper typed columns
  grades_ss INTEGER NOT NULL DEFAULT 0,
  grades_s  INTEGER NOT NULL DEFAULT 0,
  grades_a  INTEGER NOT NULL DEFAULT 0,
  grades_b  INTEGER NOT NULL DEFAULT 0,
  grades_c  INTEGER NOT NULL DEFAULT 0,
  grades_d  INTEGER NOT NULL DEFAULT 0,
  grades_f  INTEGER NOT NULL DEFAULT 0,
  play_heatmap     JSONB NOT NULL DEFAULT '{}',           -- {'YYYY-MM-DD': count}, exactly what JSONB is for
  recent_activity  JSONB NOT NULL DEFAULT '[]',           -- the profile's activity feed (first places etc.)
  last_activity    TIMESTAMPTZ,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
) WITH (fillfactor = 80);
CREATE INDEX player_stats_global_pp  ON player_stats (total_pp DESC);
CREATE TRIGGER player_stats_updated BEFORE UPDATE ON player_stats FOR EACH ROW EXECUTE FUNCTION set_updated_at();
-- The country is stored on users and an index can't span a join, so the views work out country rank

-- Each player's rank and pp, day by day
CREATE TABLE rank_history (
  user_id  TEXT NOT NULL REFERENCES users(id),
  date     DATE NOT NULL,
  rank     INTEGER NOT NULL,
  pp       DOUBLE PRECISION NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, date)
);

-- =============================================================================
-- CONTENT: MAPS
-- =============================================================================

CREATE TABLE maps (
  mapset_id            TEXT PRIMARY KEY,          -- kept, because it's in shared URLs
  song_name            TEXT NOT NULL,
  artist_name          TEXT NOT NULL,
  mapper_id            TEXT REFERENCES users(id), -- JOINed for the mapper's current name
  mapper_name          TEXT,                      -- fallback for maps from before accounts existed
  bpm                  DOUBLE PRECISION,
  duration             INTEGER,                   -- in seconds
  offset_ms            DOUBLE PRECISION,
  preview_time         DOUBLE PRECISION,
  status               TEXT NOT NULL DEFAULT 'unranked',  -- unranked|qualified|ranked|loved|custom
  qualified_at         TIMESTAMPTZ,               -- starts the 4-day auto-rank timer
  ranked_at            TIMESTAMPTZ,
  -- When the current status began, set by the trigger only when the status really changes
  -- Qualified and loved boards only show scores from after it, while ranked boards use is_ranked
  status_since         TIMESTAMPTZ NOT NULL DEFAULT now(),
  ranked_by            TEXT,                      -- the ranker's uid ('system' for auto-rank)
  qualified_by         TEXT,
  -- Changes only on uploads and status changes, unlike updated_at, which every play bumps
  -- /v2/maps/status-changes reads it
  content_updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Added to every player's audio offset, where a positive value moves notes later
  -- Not the same as offset_ms, which is where the mapper's grid starts
  online_offset_ms     SMALLINT NOT NULL DEFAULT 0,
  description          TEXT,
  tags                 TEXT,
  language             TEXT,
  explicit             BOOLEAN NOT NULL DEFAULT false,
  has_video            BOOLEAN NOT NULL DEFAULT false,
  has_custom_hitsounds BOOLEAN NOT NULL DEFAULT false,
  audio_preview_url    TEXT,
  -- More than one song or video in the set, which blocks ranking (loved is fine)
  multiple_media       BOOLEAN NOT NULL DEFAULT false,
  background_image_url TEXT,
  background_urls      TEXT[] NOT NULL DEFAULT '{}',
  rtm_url              TEXT,                      -- the downloadable .rtm file on R2
  rtm_size             BIGINT,
  version              INTEGER NOT NULL DEFAULT 1,
  version_history      JSONB NOT NULL DEFAULT '[]',
  play_count           BIGINT NOT NULL DEFAULT 0,
  download_count       BIGINT NOT NULL DEFAULT 0,
  favorite_count       INTEGER NOT NULL DEFAULT 0,
  nomination_count     INTEGER NOT NULL DEFAULT 0,
  uploaded_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_played          TIMESTAMPTZ,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at           TIMESTAMPTZ
);
CREATE INDEX maps_status_date ON maps (status, ranked_at DESC NULLS LAST) WHERE deleted_at IS NULL;
CREATE INDEX maps_uploaded    ON maps (uploaded_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX maps_mapper      ON maps (mapper_id);
CREATE TRIGGER maps_updated BEFORE UPDATE ON maps FOR EACH ROW EXECUTE FUNCTION set_updated_at();
-- Runs on update only, because on insert it couldn't tell a value that was set from the default
CREATE TRIGGER maps_status_since BEFORE UPDATE ON maps FOR EACH ROW
  WHEN (NEW.status IS DISTINCT FROM OLD.status) EXECUTE FUNCTION set_status_since();

-- The notes stay here as JSONB because it's only ever read whole, never queried into
CREATE TABLE difficulties (
  id                 TEXT PRIMARY KEY,            -- not the .rtm's diffId (that's a different set of ids)
  mapset_id          TEXT NOT NULL REFERENCES maps(mapset_id),
  name               TEXT NOT NULL,
  star_rating        DOUBLE PRECISION,
  star_rating_nc     DOUBLE PRECISION,            -- the nightcore version
  star_rating_ht     DOUBLE PRECISION,            -- the half-time version
  overall_difficulty DOUBLE PRECISION,
  od_nc              DOUBLE PRECISION,
  od_ht              DOUBLE PRECISION,
  note_count         INTEGER,                     -- every counted note, of any type
  tap_count          INTEGER,                     -- tap/click/circle notes (what the client shows as "notes")
  catch_count        INTEGER,
  hold_count         INTEGER,
  typing_count       INTEGER,
  length_seconds     DOUBLE PRECISION,
  play_count         BIGINT NOT NULL DEFAULT 0,
  notes              JSONB,                       -- the difficulty's notes
  typing_sections    JSONB NOT NULL DEFAULT '[]',
  sr_version         TEXT,                        -- the formula version that worked out the SR
  background_url     TEXT,                        -- the background it shows; NULL means the mapset's cover
  key_count          SMALLINT NOT NULL DEFAULT 30, -- 30/31/40/41: +10 for the number row, +1 for the spacebar
  last_calculated    TIMESTAMPTZ,
  UNIQUE (mapset_id, name)
);
CREATE INDEX difficulties_mapset ON difficulties (mapset_id);

-- =============================================================================
-- GAMEPLAY EVENTS (write-heavy, append-only)
-- =============================================================================

-- star_rating and od are kept per row as facts about the play, not copies of current values
CREATE TABLE scores (
  id              TEXT PRIMARY KEY,
  short_id        TEXT,                           -- the 8-character share link id (kept)
  user_id         TEXT NOT NULL REFERENCES users(id),
  mapset_id       TEXT NOT NULL,                  -- no foreign key (maps can be deleted)
  difficulty_id   TEXT,                           -- null on some old rows
  difficulty_name TEXT NOT NULL,
  score           BIGINT NOT NULL,
  accuracy        DOUBLE PRECISION NOT NULL,
  pp              DOUBLE PRECISION,               -- set on every play, null only when it couldn't be worked out
  max_combo       INTEGER NOT NULL DEFAULT 0,
  grade           TEXT,
  perfect_count   INTEGER NOT NULL DEFAULT 0,
  good_count      INTEGER NOT NULL DEFAULT 0,
  ok_count        INTEGER NOT NULL DEFAULT 0,
  miss_count      INTEGER NOT NULL DEFAULT 0,
  caught_count    INTEGER,                        -- catch notes; NULL means an old score from before catch notes
  catch_miss_count INTEGER,
  mods            TEXT[] NOT NULL DEFAULT '{}',
  is_ranked       BOOLEAN NOT NULL DEFAULT false,
  star_rating     DOUBLE PRECISION,               -- the SR with mods, at the time of the play
  od              DOUBLE PRECISION,               -- the OD at the time of the play
  pp_version      TEXT,                           -- the formula that gave the pp
  replay_id       TEXT,                           -- the replay's id; the file is replays/<id>.json.gz on R2
  played_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  failed          BOOLEAN,                        -- health hit 0 (NF zeroes pp); NULL means before 2026-11-02, unknown
  unranked        BOOLEAN NOT NULL DEFAULT false, -- played with an unranked mod (UNRANKED_MODS): has pp but is on no board
  mod_settings    JSONB                           -- the unranked mods' values {rate, preservePitch, od, seed}; NULL means none
);
-- the main indexes: a player's top plays, map leaderboards, most recent
CREATE INDEX scores_user_pp     ON scores (user_id, pp DESC NULLS LAST);
CREATE INDEX scores_user_recent ON scores (user_id, played_at DESC);
CREATE INDEX scores_map_board   ON scores (mapset_id, difficulty_name, score DESC) WHERE is_ranked;
CREATE INDEX scores_short_id    ON scores (short_id);
CREATE INDEX scores_pp_global   ON scores (pp DESC) WHERE is_ranked;  -- /admin/getTopPPScores
-- The top plays board needs exactly this order, or it sorts every ranked play on disk
-- NULLS LAST is there only to match the route's ORDER BY
CREATE INDEX scores_top_plays   ON scores (user_id, mapset_id, difficulty_name,
                                           pp DESC NULLS LAST, played_at DESC, id DESC)
  WHERE is_ranked AND pp IS NOT NULL;
-- Finds a player's plays on a difficulty, which every submission does
-- It covers every play because these queries need plays with no pp, which scores_top_plays skips
CREATE INDEX scores_user_map_diff ON scores (user_id, mapset_id, difficulty_name,
                                             score DESC);
-- For map boards, and it covers every play, not just ranked ones
-- Qualified and loved boards go by status_since rather than is_ranked,
-- so scores_map_board can't serve them
CREATE INDEX scores_map_user_best ON scores (mapset_id, difficulty_name, user_id,
                                             score DESC, played_at, id);
CREATE INDEX scores_played      ON scores (played_at DESC);   -- a likely partition key

-- Every attempt, finished or not, so total playtime can be recomputed as a sum
-- A 'legacy' row covers playtime from before attempts were recorded, and can be negative
CREATE TABLE attempts (
  id              BIGSERIAL PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id),
  mapset_id       TEXT NOT NULL,
  difficulty_name TEXT NOT NULL,
  played_at       TIMESTAMPTZ NOT NULL DEFAULT now(),  -- when the server found out about it
  progress_ms     BIGINT NOT NULL,                     -- how far into the song they got, in song ms
  rate            DOUBLE PRECISION NOT NULL DEFAULT 1, -- the playback rate (DT 1.5, HT 0.75, or CR's value)
  -- The only definition of an attempt's playtime, so the submit and recompute agree
  duration_ms     BIGINT GENERATED ALWAYS AS (round(progress_ms / rate)::bigint) STORED,
  outcome         TEXT NOT NULL CHECK (outcome IN ('completed', 'retry', 'quit', 'failed', 'legacy')),
  -- The play a finished attempt submitted, whose deletion leaves the time in place
  score_id        TEXT REFERENCES scores(id) ON DELETE SET NULL,
  -- The client's id for an unfinished attempt, so a batch that's sent again
  -- after a lost response doesn't get counted twice
  client_id       UUID UNIQUE
);
-- Lets the playtime recompute and the 24-hour attempt cap read only the index
CREATE INDEX attempts_user ON attempts (user_id, played_at) INCLUDE (duration_ms);
CREATE UNIQUE INDEX attempts_score ON attempts (score_id) WHERE score_id IS NOT NULL;

-- Whether a submitted replay, judged again, gives the counts it was submitted with
CREATE TABLE replay_checks (
  score_id        TEXT PRIMARY KEY REFERENCES scores(id) ON DELETE CASCADE,
  checked_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  status          TEXT NOT NULL,      -- match | mismatch | error | timeout | skipped
  judge_version   TEXT,               -- a hash of the judge bundle
  client_version  TEXT,               -- the client build (from the replay's metadata)
  count_diff      INTEGER,            -- the sum of |submitted - judged| over all the counts
  judged          JSONB,              -- the counts, maxCombo and score from judging it again
  duration_ms     INTEGER,
  replay_key      TEXT,               -- the replay's R2 key, if one is stored
  error           TEXT
);
CREATE INDEX replay_checks_status ON replay_checks (status, checked_at DESC);

-- First place records, kept up to date by score submission
-- Stored rather than derived, because achieved_at can't be worked out again
CREATE TABLE first_places (
  user_id         TEXT NOT NULL REFERENCES users(id),
  mapset_id       TEXT NOT NULL,
  difficulty_name TEXT NOT NULL,
  score_id        TEXT,
  achieved_at     TIMESTAMPTZ,
  is_tied         BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (user_id, mapset_id, difficulty_name)
);
CREATE INDEX first_places_user ON first_places (user_id, achieved_at DESC);
-- At most one untied #1 per difficulty, while a tie can have many holders
-- The index is checked after each statement, so delete the old #1 before writing the new one
CREATE UNIQUE INDEX first_places_one_untied
  ON first_places (mapset_id, difficulty_name) WHERE NOT is_tied;

-- =============================================================================
-- RELATIONSHIPS & SOCIAL
-- =============================================================================

CREATE TABLE favorites (
  user_id    TEXT NOT NULL REFERENCES users(id),
  mapset_id  TEXT NOT NULL REFERENCES maps(mapset_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, mapset_id)
);
CREATE INDEX favorites_map ON favorites (mapset_id, created_at DESC);

CREATE TABLE follows (
  follower_id TEXT NOT NULL REFERENCES users(id),
  followed_id TEXT NOT NULL REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, followed_id)
);
CREATE INDEX follows_followed ON follows (followed_id, created_at DESC);

-- Scores a player shows off on their profile (at most MAX_PINNED_SCORES, see
-- functions/src/profile/pinnedScores.ts), in the order they pinned them
CREATE TABLE pinned_scores (
  user_id   TEXT NOT NULL REFERENCES users(id),
  score_id  TEXT NOT NULL REFERENCES scores(id),
  pinned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, score_id)
);

CREATE TABLE comments (
  id         TEXT PRIMARY KEY,
  mapset_id  TEXT NOT NULL,
  user_id    TEXT NOT NULL REFERENCES users(id),
  body       TEXT NOT NULL,
  like_count INTEGER NOT NULL DEFAULT 0,          -- a copied counter; the real count is below
  parent_id  TEXT REFERENCES comments(id),        -- unused
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX comments_map ON comments (mapset_id, created_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE comment_likes (
  comment_id TEXT NOT NULL REFERENCES comments(id),
  user_id    TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (comment_id, user_id)
);

CREATE TABLE nominations (
  id           TEXT PRIMARY KEY,
  mapset_id    TEXT NOT NULL,
  nominator_id TEXT NOT NULL REFERENCES users(id),
  nominated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  backfilled   BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX nominations_map ON nominations (mapset_id);
CREATE INDEX nominations_user ON nominations (nominator_id, nominated_at DESC);

-- set_by is a user id from the bot route, or a label for a bulk import
CREATE TABLE online_offset_history (
  id          BIGSERIAL PRIMARY KEY,
  mapset_id   TEXT NOT NULL REFERENCES maps(mapset_id),
  offset_ms   SMALLINT NOT NULL,
  previous_ms SMALLINT NOT NULL,
  set_by      TEXT NOT NULL,
  source      TEXT NOT NULL,               -- 'bot' | 'web' | 'import'
  set_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX online_offset_history_map ON online_offset_history (mapset_id, set_at DESC);

-- =============================================================================
-- HISTORY & ANALYTICS
-- =============================================================================

-- Usernames are frozen here so old snapshots keep the name the player had that day
CREATE TABLE leaderboard_snapshot_days (
  date                  DATE PRIMARY KEY,
  total_players         INTEGER,
  average_pp            DOUBLE PRECISION,
  countries_represented INTEGER,
  top_player            JSONB
);
CREATE TABLE leaderboard_snapshot_entries (
  date           DATE NOT NULL REFERENCES leaderboard_snapshot_days(date),
  rank           INTEGER NOT NULL,
  user_id        TEXT NOT NULL,
  username       TEXT NOT NULL,                   -- as it was on that date
  country        TEXT,
  total_pp       DOUBLE PRECISION,
  total_playtime BIGINT,
  PRIMARY KEY (date, rank)
);
CREATE INDEX snapshot_entries_user ON leaderboard_snapshot_entries (user_id, date DESC);

CREATE TABLE online_stats (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at           TIMESTAMPTZ NOT NULL,
  online_count INTEGER NOT NULL
);
CREATE INDEX online_stats_at ON online_stats (at DESC);

-- =============================================================================
-- CONFIG: FORMULAS
-- =============================================================================

-- Only ever soft-deleted, because scores point at their pp_version forever
CREATE TABLE formulas (
  type        TEXT NOT NULL CHECK (type IN ('pp','star_rating')),
  version     TEXT NOT NULL,
  name        TEXT,
  description TEXT,
  code        TEXT NOT NULL,                      -- JS source, run on the server (only admins can set it)
  is_active   BOOLEAN NOT NULL DEFAULT false,
  test_cases  JSONB NOT NULL DEFAULT '[]',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by  TEXT,
  deleted_at  TIMESTAMPTZ,
  PRIMARY KEY (type, version)
);

-- Which formula version is live, one row per type (clients check updated_at)
CREATE TABLE formula_current (
  type       TEXT PRIMARY KEY CHECK (type IN ('pp','star_rating')),
  version    TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =============================================================================
-- OPERATIONS
-- =============================================================================

-- Keeps track of background jobs (admin recalculations)
CREATE TABLE recalculation_jobs (
  id           TEXT PRIMARY KEY,
  type         TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending',   -- pending|running|completed|failed
  config       JSONB NOT NULL DEFAULT '{}',
  progress     JSONB NOT NULL DEFAULT '{}',
  cursor       TEXT,                              -- unused
  error        TEXT,
  created_by   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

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

-- =============================================================================
-- DERIVED VIEWS
-- =============================================================================

-- Map boards and each player's bests are live queries, limited to the current status
-- See functions/src/db/boardScope.ts and boardQuery in functions/src/repos/mapInfo.ts

-- Totals per country
CREATE VIEW country_stats AS
SELECT
  u.country                    AS country_code,
  count(*)                     AS player_count,
  sum(ps.total_pp)             AS total_pp,
  sum(ps.play_count)           AS total_play_count,
  sum(ps.total_score)          AS total_score
FROM player_stats ps
JOIN users u ON u.id = ps.user_id
WHERE u.banned = false AND u.deleted_at IS NULL
GROUP BY u.country;

-- A database built from this file has every migration, so mark them with
-- `db/migrate.sh baseline`
CREATE TABLE schema_migrations (
  filename   TEXT PRIMARY KEY,
  checksum   TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
