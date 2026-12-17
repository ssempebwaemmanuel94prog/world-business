"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  logSafeEvent,
  logSafePoolError,
} = require("../safe-logger");

test("safe events log only their predefined messages", () => {
  const entries = [];
  const logger = {
    log(...args) {
      entries.push(["log", ...args]);
    },
    error(...args) {
      entries.push(["error", ...args]);
    },
  };

  assert.equal(logSafeEvent(logger, "databaseReady"), true);
  assert.equal(logSafeEvent(logger, "apiRequestFailed"), true);
  assert.equal(logSafeEvent(logger, "startupFailed"), true);

  assert.deepEqual(entries, [
    ["log", "Neon PostgreSQL businesses table is ready."],
    ["error", "API request failed."],
    ["error", "Server startup failed."],
  ]);
});

test("unknown event names are rejected", () => {
  assert.throws(
    () => logSafeEvent({ error() {} }, "unknownEvent"),
    {
      name: "TypeError",
      message: "Unknown safe logging event.",
    }
  );
});

test("inherited object property names are rejected as unknown events", () => {
  for (const eventName of ["toString", "constructor", "__proto__"]) {
    assert.throws(
      () => logSafeEvent({ error() {} }, eventName),
      {
        name: "TypeError",
        message: "Unknown safe logging event.",
      }
    );
  }
});

test("missing logger methods do not cause failures", () => {
  assert.equal(logSafeEvent({}, "apiRequestFailed"), false);
  assert.equal(logSafeEvent(null, "startupFailed"), false);
});

test("pool errors log only a validated PostgreSQL error code", () => {
  const entries = [];
  const logger = {
    error(...args) {
      entries.push(args);
    },
  };

  const error = new Error("sensitive connection details");
  error.code = "ECONNRESET";
  error.stack = "sensitive stack details";

  assert.equal(logSafePoolError(logger, error), true);

  assert.deepEqual(entries, [
    ["PostgreSQL application pool error (code: ECONNRESET)."],
  ]);

  assert.equal(
    JSON.stringify(entries).includes("sensitive"),
    false
  );
});

test("invalid pool error codes are replaced with unknown", () => {
  const entries = [];
  const logger = {
    error(...args) {
      entries.push(args);
    },
  };

  const error = new Error("secret");
  error.code = "SECRET\nsensitive details";

  logSafePoolError(logger, error);

  assert.deepEqual(entries, [
    ["PostgreSQL application pool error (code: unknown)."],
  ]);
  assert.equal(JSON.stringify(entries).includes("sensitive"), false);
});

test("pool logging safely handles missing errors and logger methods", () => {
  const entries = [];
  const logger = {
    error(...args) {
      entries.push(args);
    },
  };

  assert.equal(logSafePoolError(logger, null), true);
  assert.deepEqual(entries, [
    ["PostgreSQL application pool error (code: unknown)."],
  ]);
  assert.equal(logSafePoolError({}, new Error("private")), false);
});
