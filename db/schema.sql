-- Drift history, PostgreSQL. Plain table: about 3.5M rows a year at 100 tokens every 15 minutes.
-- TimescaleDB is optional: SELECT create_hypertable('drift_sample', 'bucket');
CREATE TABLE IF NOT EXISTS drift_sample (
  bucket          timestamptz      NOT NULL,
  observed_at     timestamptz      NOT NULL,
  token           text             NOT NULL,
  symbol          text             NOT NULL,
  reference       double precision,
  reference_spread_pct double precision,
  market          double precision,
  gap_bps         integer,          -- NULL means unknown, never zero
  liquidity_usd   double precision,
  session         text             NOT NULL CHECK (session IN ('market','extended','overnight','closed')),
  halted          boolean          NOT NULL,
  level           text             NOT NULL CHECK (level IN ('fair','slight','far','unknown')),
  policy_version  text             NOT NULL,
  PRIMARY KEY (token, bucket)       -- a repeated run cannot duplicate a sample
);
CREATE INDEX IF NOT EXISTS drift_symbol_time ON drift_sample (symbol, bucket DESC);

-- 30-day context for one token:
-- SELECT percentile_cont(0.95) WITHIN GROUP (ORDER BY abs(gap_bps)), count(*)
-- FROM drift_sample WHERE token = $1 AND gap_bps IS NOT NULL AND bucket > now() - interval '30 days';
