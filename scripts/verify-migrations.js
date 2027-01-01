"use strict";

require("dotenv").config();

const { Pool } = require("pg");
const { validateMigrationTarget } = require("./migration-target");
const { validateAppliedHistory } = require("./migration-history");
const { validateMigrationIntegrity } = require("./migration-integrity");

async function main() {
  const targetName = "worldlink-migration-test";

  const targetCheck = validateMigrationTarget({
    databaseUrl: process.env.DATABASE_URL,
    targetName,
    confirmTarget: true
  });

  if (!targetCheck.ok) {
    throw new Error(
      `Verification target rejected: ${targetCheck.reason}. No database connection was opened.`
    );
  }

  const pool = new Pool({
    connectionString: targetCheck.databaseUrl,
    enableChannelBinding: true,
    connectionTimeoutMillis: 10000
  });

  try {
    const connection = await pool.connect();

    try {
      const historyTable = await connection.query(
        "SELECT to_regclass('public.schema_migrations') AS table_name"
      );

      if (!historyTable.rows[0].table_name) {
        throw new Error("Migration history table is missing.");
      }

      const history = await connection.query(
        "SELECT version FROM public.schema_migrations ORDER BY version"
      );

      const appliedVersions = history.rows.map((row) => row.version);

      validateAppliedHistory(appliedVersions);
      await validateMigrationIntegrity(connection, appliedVersions);

      console.log("Migration history is valid.");
      console.log("Migration integrity checks passed.");
      console.log(`Verified ${appliedVersions.length} recorded migrations.`);
    } finally {
      connection.release();
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Migration verification failed. Check the database configuration and verification logs.");
  process.exitCode = 1;
});
