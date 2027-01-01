"use strict";

const crypto = require("node:crypto");
const ipaddr = require("ipaddr.js");
const { logSafeEvent } = require("../safe-logger");

const DEFAULT_MAX_ATTEMPTS = 10;
const DEFAULT_WINDOW_MINUTES = 15;
const MIN_SECRET_BYTES = 32;

function normalizeEmail(email) {
  if (typeof email !== "string") {
    return null;
  }

  const normalized = email.trim().toLowerCase();

  if (
    normalized.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
  ) {
    return null;
  }

  return normalized;
}

function normalizeIp(address) {
  if (
    typeof address !== "string" ||
    address.length === 0 ||
    address !== address.trim()
  ) {
    return null;
  }

  try {
    const parsed = ipaddr.parse(address);

    if (
      parsed.kind() === "ipv6" &&
      parsed.isIPv4MappedAddress()
    ) {
      return parsed.toIPv4Address().toString();
    }

    return parsed.toNormalizedString();
  } catch {
    return null;
  }
}

function createIdentifierHash(secret, type, value) {
  return crypto
    .createHmac("sha256", secret)
    .update(`${type}:${value}`, "utf8")
    .digest("hex");
}

function safeLog(logger, eventName) {
  try {
    logSafeEvent(logger, eventName);
  } catch {
    // Logging must never expose or replace the original failure.
  }
}

function safeRelease(client, logger) {
  try {
    client.release();
  } catch {
    safeLog(logger, "adminLoginLimiterReleaseFailed");
  }
}

function validateConfiguration(options) {
  if (!options || typeof options !== "object") {
    return false;
  }

  if (
    !options.pool ||
    typeof options.pool.connect !== "function"
  ) {
    return false;
  }

  if (
    typeof options.secret !== "string" ||
    Buffer.byteLength(options.secret, "utf8") < MIN_SECRET_BYTES
  ) {
    return false;
  }

  const maxAttempts =
    options.maxAttempts === undefined
      ? DEFAULT_MAX_ATTEMPTS
      : options.maxAttempts;

  const windowMinutes =
    options.windowMinutes === undefined
      ? DEFAULT_WINDOW_MINUTES
      : options.windowMinutes;

  if (
    !Number.isInteger(maxAttempts) ||
    maxAttempts < 1 ||
    maxAttempts > 10 ||
    !Number.isInteger(windowMinutes) ||
    windowMinutes < 1 ||
    windowMinutes > 60
  ) {
    return false;
  }

  return true;
}

function createAdminLoginLimiter(options) {
  if (!validateConfiguration(options)) {
    throw new TypeError(
      "Invalid administrator login limiter configuration."
    );
  }

  const {
    pool,
    secret,
    logger = console
  } = options;

  const maxAttempts =
    options.maxAttempts === undefined
      ? DEFAULT_MAX_ATTEMPTS
      : options.maxAttempts;

  const windowMinutes =
    options.windowMinutes === undefined
      ? DEFAULT_WINDOW_MINUTES
      : options.windowMinutes;

  const consumeSql = `
    INSERT INTO public.admin_login_rate_limits (
      identifier_type,
      identifier_hash,
      attempt_count,
      window_started_at,
      updated_at,
      expires_at
    )
    VALUES (
      $1,
      $2,
      1,
      CURRENT_TIMESTAMP,
      CURRENT_TIMESTAMP,
      CURRENT_TIMESTAMP + ($4 * INTERVAL '1 minute')
    )
    ON CONFLICT (identifier_type, identifier_hash)
    DO UPDATE SET
      attempt_count = CASE
        WHEN public.admin_login_rate_limits.window_started_at
          <= CURRENT_TIMESTAMP - ($4 * INTERVAL '1 minute')
          OR public.admin_login_rate_limits.expires_at
          <= CURRENT_TIMESTAMP
        THEN 1
        ELSE public.admin_login_rate_limits.attempt_count + 1
      END,
      window_started_at = CASE
        WHEN public.admin_login_rate_limits.window_started_at
          <= CURRENT_TIMESTAMP - ($4 * INTERVAL '1 minute')
          OR public.admin_login_rate_limits.expires_at
          <= CURRENT_TIMESTAMP
        THEN CURRENT_TIMESTAMP
        ELSE public.admin_login_rate_limits.window_started_at
      END,
      updated_at = CURRENT_TIMESTAMP,
      expires_at = CASE
        WHEN public.admin_login_rate_limits.window_started_at
          <= CURRENT_TIMESTAMP - ($4 * INTERVAL '1 minute')
          OR public.admin_login_rate_limits.expires_at
          <= CURRENT_TIMESTAMP
        THEN CURRENT_TIMESTAMP + ($4 * INTERVAL '1 minute')
        ELSE public.admin_login_rate_limits.expires_at
      END
    WHERE
      public.admin_login_rate_limits.window_started_at
        <= CURRENT_TIMESTAMP - ($4 * INTERVAL '1 minute')
      OR public.admin_login_rate_limits.expires_at <= CURRENT_TIMESTAMP
      OR public.admin_login_rate_limits.attempt_count < $3
    RETURNING attempt_count
  `;

  function getIdentifierHashes(input) {
    if (!input || typeof input !== "object") {
      return null;
    }

    const email = normalizeEmail(input.email);
    const ip = normalizeIp(input.ip);

    if (!email || !ip) {
      return null;
    }

    return [
      {
        type: "ip",
        hash: createIdentifierHash(secret, "ip", ip)
      },
      {
        type: "email",
        hash: createIdentifierHash(secret, "email", email)
      }
    ];
  }

  async function consumeAttempt(input) {
    const identifiers = getIdentifierHashes(input);

    if (!identifiers) {
      return { kind: "invalid_identifier" };
    }

    let client;

    try {
      client = await pool.connect();

      await client.query("BEGIN");

      let blocked = false;

      // Each upsert is atomic. PostgreSQL serializes conflicting
      // updates so concurrent requests cannot exceed the limit.
      for (const identifier of identifiers) {
        const result = await client.query(consumeSql, [
          identifier.type,
          identifier.hash,
          maxAttempts,
          windowMinutes
        ]);

        if (!result.rows || result.rows.length === 0) {
          blocked = true;
        }
      }

      // Commit both counters even if one identifier is blocked.
      await client.query("COMMIT");

      return blocked
        ? { kind: "blocked" }
        : { kind: "allowed" };
    } catch {
      if (client) {
        try {
          await client.query("ROLLBACK");
        } catch {
          safeLog(logger, "adminLoginLimiterRollbackFailed");
        }
      }

      safeLog(logger, "adminLoginLimiterFailed");

      return { kind: "database_error" };
    } finally {
      if (client) {
        safeRelease(client, logger);
      }
    }
  }

  async function resetCounters(input) {
    const identifiers = getIdentifierHashes(input);

    if (!identifiers) {
      return { kind: "invalid_identifier" };
    }

    let client;

    try {
      client = await pool.connect();

      await client.query("BEGIN");

      await client.query(
        `DELETE FROM public.admin_login_rate_limits
         WHERE identifier_type = $1
           AND identifier_hash = $2`,
        [
          identifiers[1].type,
          identifiers[1].hash
        ]
      );

      await client.query("COMMIT");

      return { kind: "reset" };
    } catch {
      if (client) {
        try {
          await client.query("ROLLBACK");
        } catch {
          safeLog(logger, "adminLoginLimiterRollbackFailed");
        }
      }

      safeLog(logger, "loginCounterResetFailed");

      return { kind: "database_error" };
    } finally {
      if (client) {
        safeRelease(client, logger);
      }
    }
  }

  return Object.freeze({
    consumeAttempt,
    resetCounters
  });
}

module.exports = {
  normalizeEmail,
  normalizeIp,
  createAdminLoginLimiter
};
