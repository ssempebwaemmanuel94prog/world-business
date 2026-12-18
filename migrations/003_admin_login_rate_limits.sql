BEGIN;

CREATE TABLE public.admin_login_rate_limits (
  id BIGSERIAL PRIMARY KEY,
  identifier_type TEXT NOT NULL,
  identifier_hash TEXT NOT NULL,
  attempt_count INTEGER NOT NULL,
  window_started_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,

  CONSTRAINT admin_login_rate_limits_identifier_type_check
    CHECK (identifier_type IN ('ip', 'email')),

  CONSTRAINT admin_login_rate_limits_identifier_hash_check
    CHECK (identifier_hash ~ '^[0-9a-f]{64}$'),

  CONSTRAINT admin_login_rate_limits_attempt_count_check
    CHECK (attempt_count BETWEEN 1 AND 10),

  CONSTRAINT admin_login_rate_limits_expiry_check
    CHECK (expires_at > window_started_at),

  CONSTRAINT admin_login_rate_limits_identifier_unique
    UNIQUE (identifier_type, identifier_hash)
);

CREATE INDEX idx_admin_login_rate_limits_expires_at
  ON public.admin_login_rate_limits (expires_at);

INSERT INTO public.schema_migrations(version)
VALUES ('003_admin_login_rate_limits')
ON CONFLICT (version) DO NOTHING;

COMMIT;
