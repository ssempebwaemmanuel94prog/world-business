"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { validateMigrationTarget } = require("../scripts/migration-target");

const targetName = "worldlink-migration-test";
const approvedUrl =
  "postgresql://fake_user:fake_password@ep-twilight-thunder-b828q78q-pooler.c-14.us-east-1.aws.neon.tech/neondb?sslmode=verify-full";

test("requires explicit confirmation", () => {
  assert.deepEqual(validateMigrationTarget(), {
    ok: false,
    reason: "confirmation_required"
  });
});

test("requires confirmation even when other details exist", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: approvedUrl,
      targetName,
      confirmTarget: false
    }),
    { ok: false, reason: "confirmation_required" }
  );
});

test("rejects a missing database URL", () => {
  assert.deepEqual(
    validateMigrationTarget({ targetName, confirmTarget: true }),
    { ok: false, reason: "database_url_missing" }
  );
});

test("rejects a blank database URL", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: " ",
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_url_missing" }
  );
});

test("requires a target name", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: approvedUrl,
      confirmTarget: true
    }),
    { ok: false, reason: "target_name_missing" }
  );
});

test("rejects an unapproved target name", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: approvedUrl,
      targetName: "production",
      confirmTarget: true
    }),
    { ok: false, reason: "target_not_approved" }
  );
});

test("rejects a malformed database URL", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: "not-a-url",
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_url_invalid" }
  );
});

test("rejects a non-PostgreSQL protocol", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: "https://example.com/neondb",
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_protocol_not_approved" }
  );
});

test("rejects a database URL with an empty username", () => {
  const databaseUrl =
    "postgresql://:fake_password@ep-twilight-thunder-b828q78q-pooler.c-14.us-east-1.aws.neon.tech/neondb?sslmode=verify-full";

  assert.deepEqual(
    validateMigrationTarget({ databaseUrl, targetName, confirmTarget: true }),
    { ok: false, reason: "database_username_missing" }
  );
});

test("rejects a database URL with an empty password", () => {
  const databaseUrl =
    "postgresql://fake_user:@ep-twilight-thunder-b828q78q-pooler.c-14.us-east-1.aws.neon.tech/neondb?sslmode=verify-full";

  assert.deepEqual(
    validateMigrationTarget({ databaseUrl, targetName, confirmTarget: true }),
    { ok: false, reason: "database_password_missing" }
  );
});

test("rejects a different database hostname", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl:
        "postgresql://fake:fake@production.example.com/neondb?sslmode=verify-full",
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_host_not_approved" }
  );
});

test("rejects a different database name", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl:
        "postgresql://fake:fake@ep-twilight-thunder-b828q78q-pooler.c-14.us-east-1.aws.neon.tech/otherdb?sslmode=verify-full",
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_name_not_approved" }
  );
});

test("rejects a URL without required SSL mode", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl:
        "postgresql://fake:fake@ep-twilight-thunder-b828q78q-pooler.c-14.us-east-1.aws.neon.tech/neondb",
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_ssl_not_verified" }
  );
});

test("rejects sslmode=require without required channel binding", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: approvedUrl.replace(
        "sslmode=verify-full",
        "sslmode=require"
      ),
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_channel_binding_not_required" }
  );
});

test("rejects libpq compatibility mode", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: approvedUrl.replace(
        "sslmode=verify-full",
        "sslmode=require&channel_binding=require&uselibpqcompat=true"
      ),
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_parameter_not_approved" }
  );
});

test("accepts and normalizes the approved Neon require mode", () => {
  const neonUrl = approvedUrl.replace(
    "sslmode=verify-full",
    "sslmode=require&channel_binding=require"
  );

  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: neonUrl,
      targetName,
      confirmTarget: true
    }),
    {
      ok: true,
      targetName,
      databaseUrl: approvedUrl + "&channel_binding=require"
    }
  );
});

test("accepts the explicitly approved test endpoint", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: approvedUrl,
      targetName,
      confirmTarget: true
    }),
    {
      ok: true,
      targetName,
      databaseUrl: approvedUrl
    }
  );
});

test("rejects duplicate sslmode parameters", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: `${approvedUrl}&sslmode=disable`,
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_security_parameter_duplicated" }
  );
});

test("rejects duplicate channel_binding parameters", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: `${approvedUrl}&channel_binding=require&channel_binding=disable`,
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_security_parameter_duplicated" }
  );
});

test("rejects unapproved uselibpqcompat parameters", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: `${approvedUrl}&uselibpqcompat=false&uselibpqcompat=true`,
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_parameter_not_approved" }
  );
});

test("rejects case-insensitive duplicate sslmode parameters", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: `${approvedUrl}&SSLMODE=disable`,
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_security_parameter_duplicated" }
  );
});

test("rejects mixed-case duplicate sslmode parameters", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: `${approvedUrl}&SslMode=disable`,
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_security_parameter_duplicated" }
  );
});

test("rejects case-insensitive duplicate channel_binding parameters", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: `${approvedUrl}&channel_binding=require&CHANNEL_BINDING=disable`,
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_security_parameter_duplicated" }
  );
});

test("rejects a host query parameter", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: `${approvedUrl}&host=attacker.example`,
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_parameter_not_approved" }
  );
});

test("rejects a case-insensitive host query parameter", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: `${approvedUrl}&HOST=attacker.example`,
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_parameter_not_approved" }
  );
});

test("rejects a port query parameter", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: `${approvedUrl}&port=6543`,
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_parameter_not_approved" }
  );
});

test("rejects a case-insensitive port query parameter", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: `${approvedUrl}&PORT=6543`,
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_parameter_not_approved" }
  );
});

for (const parameter of [
  "ssl=false",
  "SSL=false",
  "sslcert=%2Ftmp%2Ffake-cert",
  "sslkey=%2Ftmp%2Ffake-key",
  "sslrootcert=%2Ftmp%2Ffake-ca",
  "db=attacker_db",
  "options=-csearch_path%3Dattacker",
  "hostaddr=203.0.113.10",
  "application_name=test",
  "unknown_parameter=value",
  "uselibpqcompat=true"
]) {
  test(`rejects unapproved URL parameter: ${parameter.split("=")[0]}`, () => {
    assert.deepEqual(
      validateMigrationTarget({
        databaseUrl: `${approvedUrl}&${parameter}`,
        targetName,
        confirmTarget: true
      }),
      { ok: false, reason: "database_parameter_not_approved" }
    );
  });
}

test("rejects sslmode=no-verify", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: approvedUrl.replace(
        "sslmode=verify-full",
        "sslmode=no-verify"
      ),
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_ssl_not_verified" }
  );
});

test("rejects channel_binding values other than require", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: `${approvedUrl}&channel_binding=disable`,
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_channel_binding_not_required" }
  );
});

test("rejects a database URL containing a fragment", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: `${approvedUrl}#unexpected`,
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_url_fragment_not_approved" }
  );
});

test("rejects a database URL containing an explicit port", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: approvedUrl.replace(".tech/", ".tech:5433/"),
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_port_not_approved" }
  );
});

test("rejects a database URL containing an empty fragment delimiter", () => {
  assert.deepEqual(
    validateMigrationTarget({
      databaseUrl: `${approvedUrl}#`,
      targetName,
      confirmTarget: true
    }),
    { ok: false, reason: "database_url_fragment_not_approved" }
  );
});
