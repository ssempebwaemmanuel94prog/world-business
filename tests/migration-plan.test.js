"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  APPROVED_MIGRATIONS,
  getPendingMigrations
} = require("../scripts/migration-plan");

const EXPECTED = [
  "001_accounts_and_spotlight",
  "002_business_listing_moderation",
  "003_admin_login_rate_limits"
];

test("approved migrations are in the intended order", () => {
  assert.deepEqual(APPROVED_MIGRATIONS, EXPECTED);
});

test("returns all approved migrations when none are applied", () => {
  assert.deepEqual(getPendingMigrations([]), EXPECTED);
});

test("skips migrations already applied", () => {
  assert.deepEqual(
    getPendingMigrations(["001_accounts_and_spotlight"]),
    EXPECTED.slice(1)
  );
});

test("returns no pending migrations when all are applied", () => {
  assert.deepEqual(getPendingMigrations(EXPECTED), []);
});

test("approves migration 003 and rejects unapproved migration names", () => {
  assert.equal(APPROVED_MIGRATIONS.includes("003_admin_login_rate_limits"), true);
  assert.equal(APPROVED_MIGRATIONS.includes("003_core_admin_and_listing_approval"), false);
  assert.equal(APPROVED_MIGRATIONS.includes("004_unapproved_migration"), false);
  assert.deepEqual(
    getPendingMigrations(["004_unapproved_migration"]),
    EXPECTED
  );
});

test("rejects non-array input", () => {
  assert.throws(() => getPendingMigrations(null), TypeError);
});

test("rejects invalid migration versions", () => {
  assert.throws(() => getPendingMigrations([""]), TypeError);
  assert.throws(() => getPendingMigrations([null]), TypeError);
});
