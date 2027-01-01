"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  normalizeEmail,
  normalizeIp,
  createAdminLoginLimiter
} = require("../services/admin-login-limiter");

const SECRET = "test-only-secret-with-at-least-32-bytes";

function createMockPool(options = {}) {
  const calls = [];
  let insertCount = 0;

  const client = {
    async query(sql, params) {
      calls.push({ sql, params });

      if (
        options.failOn === sql ||
        (options.failOnInsertNumber === insertCount + 1 &&
          sql.includes("INSERT INTO public.admin_login_rate_limits")) ||
        (options.failOnRollback && sql === "ROLLBACK") ||
        (options.failOnDelete && sql.includes(
          "DELETE FROM public.admin_login_rate_limits"
        ))
      ) {
        throw new Error("Sensitive database error");
      }

      if (sql.includes("INSERT INTO public.admin_login_rate_limits")) {
        insertCount += 1;

        if (options.blockAt === insertCount) {
          return { rows: [] };
        }

        return { rows: [{ attempt_count: insertCount }] };
      }

      return { rows: [] };
    },

    release() {
      calls.push({ sql: "RELEASE" });

      if (options.releaseFails) {
        throw new Error("Sensitive release error");
      }
    }
  };

  return {
    calls,
    pool: {
      async connect() {
        if (options.connectFails) {
          throw new Error("Sensitive connection error");
        }

        return client;
      }
    }
  };
}

function createLimiter(pool, extra = {}) {
  return createAdminLoginLimiter({
    pool,
    secret: SECRET,
    ...extra
  });
}

const validInput = {
  email: "Admin@Example.com",
  ip: "192.0.2.10"
};

test("normalizeEmail trims and lowercases valid email addresses", () => {
  assert.equal(
    normalizeEmail("  Admin@Example.COM  "),
    "admin@example.com"
  );
});

test("normalizeEmail rejects invalid email addresses", () => {
  for (const value of [
    null,
    undefined,
    "",
    "invalid",
    "missing-domain@",
    "spaces in@email.com",
    "a".repeat(250) + "@example.com"
  ]) {
    assert.equal(normalizeEmail(value), null);
  }
});

test("normalizeIp accepts and normalizes IPv4 addresses", () => {
  assert.equal(normalizeIp("192.0.2.10"), "192.0.2.10");
});

test("normalizeIp normalizes IPv4-mapped IPv6 addresses", () => {
  assert.equal(
    normalizeIp("::ffff:192.0.2.10"),
    "192.0.2.10"
  );
});

test("normalizeIp rejects invalid or padded addresses", () => {
  assert.equal(normalizeIp("not-an-ip"), null);
  assert.equal(normalizeIp(" 192.0.2.10"), null);
  assert.equal(normalizeIp(""), null);
  assert.equal(normalizeIp(null), null);
});

test("limiter rejects invalid configuration", () => {
  const { pool } = createMockPool();

  assert.throws(
    () => createAdminLoginLimiter({ pool, secret: "short" }),
    {
      name: "TypeError",
      message: "Invalid administrator login limiter configuration."
    }
  );

  assert.throws(
    () => createAdminLoginLimiter({
      pool,
      secret: SECRET,
      maxAttempts: 11
    }),
    { name: "TypeError" }
  );

  assert.throws(
    () => createAdminLoginLimiter({
      pool,
      secret: SECRET,
      windowMinutes: 61
    }),
    { name: "TypeError" }
  );
});

test("consumeAttempt records both identifiers in one transaction", async () => {
  const { pool, calls } = createMockPool();
  const limiter = createLimiter(pool);

  const result = await limiter.consumeAttempt(validInput);

  assert.deepEqual(result, { kind: "allowed" });

  assert.equal(calls[0].sql, "BEGIN");

  const inserts = calls.filter(
    call => call.sql.includes(
      "INSERT INTO public.admin_login_rate_limits"
    )
  );

  assert.equal(inserts.length, 2);
  assert.equal(inserts[0].params[0], "ip");
  assert.equal(inserts[1].params[0], "email");

  assert.ok(calls.some(call => call.sql === "COMMIT"));
  assert.ok(calls.some(call => call.sql === "RELEASE"));
});

test("consumeAttempt returns blocked when an identifier reaches its limit", async () => {
  const { pool, calls } = createMockPool({ blockAt: 1 });
  const limiter = createLimiter(pool);

  const result = await limiter.consumeAttempt(validInput);

  assert.deepEqual(result, { kind: "blocked" });

  const inserts = calls.filter(
    call => call.sql.includes("INSERT INTO public.admin_login_rate_limits")
  );

  assert.equal(inserts.length, 2);
  assert.deepEqual(
    inserts.map(call => call.params[0]),
    ["ip", "email"]
  );
  assert.ok(calls.some(call => call.sql === "COMMIT"));
});

test("consumeAttempt rejects invalid identifiers without connecting", async () => {
  const { pool, calls } = createMockPool();
  const limiter = createLimiter(pool);

  const result = await limiter.consumeAttempt({
    email: "invalid",
    ip: "192.0.2.10"
  });

  assert.deepEqual(result, { kind: "invalid_identifier" });
  assert.equal(calls.length, 0);
});

test("resetCounters deletes only the email counter", async () => {
  const { pool, calls } = createMockPool();
  const limiter = createLimiter(pool);

  const result = await limiter.resetCounters(validInput);

  assert.deepEqual(result, { kind: "reset" });

  const deletion = calls.find(
    call => call.sql.includes(
      "DELETE FROM public.admin_login_rate_limits"
    )
  );

  assert.ok(deletion);
  assert.equal(deletion.params[0], "email");
  assert.ok(calls.some(call => call.sql === "COMMIT"));
  assert.ok(calls.some(call => call.sql === "RELEASE"));
});

test("database connection failures return a safe error result", async () => {
  const { pool } = createMockPool({ connectFails: true });
  const logged = [];

  const limiter = createLimiter(pool, {
    logger: {
      error(message) {
        logged.push(message);
      }
    }
  });

  const result = await limiter.consumeAttempt(validInput);

  assert.deepEqual(result, { kind: "database_error" });
  assert.deepEqual(logged, ["Administrator login limiter operation failed."]);
});

for (const failedInsertNumber of [1, 2]) {
  test(`consumeAttempt rolls back and releases the client when identifier write ${failedInsertNumber} fails`, async () => {
    const { pool, calls } = createMockPool({
      failOnInsertNumber: failedInsertNumber
    });
    const logged = [];
    const limiter = createLimiter(pool, {
      logger: {
        error(message) {
          logged.push(message);
        }
      }
    });

    const result = await limiter.consumeAttempt(validInput);

    assert.deepEqual(result, { kind: "database_error" });
    assert.ok(calls.some(call => call.sql === "ROLLBACK"));
    assert.ok(calls.some(call => call.sql === "RELEASE"));
    assert.ok(!calls.some(call => call.sql === "COMMIT"));
    assert.deepEqual(logged, [
      "Administrator login limiter operation failed."
    ]);
    assert.ok(!logged.some(message =>
      message.includes("Sensitive database error") ||
      message.includes(validInput.email) ||
      message.includes(validInput.ip)
    ));
  });
}

test("consumeAttempt safely logs a rollback failure and releases the client", async () => {
  const { pool, calls } = createMockPool({
    failOnInsertNumber: 2,
    failOnRollback: true
  });
  const logged = [];
  const limiter = createLimiter(pool, {
    logger: {
      error(message) {
        logged.push(message);
      }
    }
  });

  const result = await limiter.consumeAttempt(validInput);

  assert.deepEqual(result, { kind: "database_error" });
  assert.ok(calls.some(call => call.sql === "ROLLBACK"));
  assert.ok(calls.some(call => call.sql === "RELEASE"));
  assert.deepEqual(logged, [
    "Administrator login limiter rollback failed.",
    "Administrator login limiter operation failed."
  ]);
  assert.ok(!logged.some(message =>
    message.includes("Sensitive database error") ||
    message.includes(validInput.email) ||
    message.includes(validInput.ip)
  ));
});

test("resetCounters rolls back, releases the client, and logs a safe error when deletion fails", async () => {
  const { pool, calls } = createMockPool({ failOnDelete: true });
  const logged = [];
  const limiter = createLimiter(pool, {
    logger: {
      error(message) {
        logged.push(message);
      }
    }
  });

  const result = await limiter.resetCounters(validInput);

  assert.deepEqual(result, { kind: "database_error" });
  assert.ok(calls.some(call => call.sql === "BEGIN"));
  assert.ok(calls.some(call =>
    call.sql.includes("DELETE FROM public.admin_login_rate_limits")
  ));
  assert.ok(calls.some(call => call.sql === "ROLLBACK"));
  assert.ok(calls.some(call => call.sql === "RELEASE"));
  assert.ok(!calls.some(call => call.sql === "COMMIT"));
  assert.deepEqual(logged, [
    "Administrator login counter reset failed."
  ]);
  assert.ok(!logged.some(message =>
    message.includes("Sensitive database error") ||
    message.includes(validInput.email) ||
    message.includes(validInput.ip)
  ));
});

test("consumeAttempt safely handles client release failure", async () => {
  const { pool, calls } = createMockPool({ releaseFails: true });
  const logged = [];
  const limiter = createLimiter(pool, {
    logger: {
      error(message) {
        logged.push(message);
      }
    }
  });

  const result = await limiter.consumeAttempt(validInput);

  assert.deepEqual(result, { kind: "allowed" });
  assert.ok(calls.some(call => call.sql === "COMMIT"));
  assert.ok(calls.some(call => call.sql === "RELEASE"));
  assert.deepEqual(logged, [
    "Administrator login limiter client release failed."
  ]);
  assert.ok(!logged.some(message =>
    message.includes("Sensitive release error") ||
    message.includes(validInput.email) ||
    message.includes(validInput.ip)
  ));
});

test("resetCounters safely handles client release failure", async () => {
  const { pool, calls } = createMockPool({ releaseFails: true });
  const logged = [];
  const limiter = createLimiter(pool, {
    logger: {
      error(message) {
        logged.push(message);
      }
    }
  });

  const result = await limiter.resetCounters(validInput);

  assert.deepEqual(result, { kind: "reset" });
  assert.ok(calls.some(call => call.sql === "COMMIT"));
  assert.ok(calls.some(call => call.sql === "RELEASE"));
  assert.deepEqual(logged, [
    "Administrator login limiter client release failed."
  ]);
  assert.ok(!logged.some(message =>
    message.includes("Sensitive release error") ||
    message.includes(validInput.email) ||
    message.includes(validInput.ip)
  ));
});
