"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");

const runner = path.join(__dirname, "..", "scripts", "migrate.js");

function runMigration(args) {
  return spawnSync(process.execPath, [runner, ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      DATABASE_URL:
        "postgresql://fake:fake@localhost/neondb?sslmode=require"
    },
    timeout: 5000
  });
}

test("refuses to run without --apply", () => {
  const result = runMigration([]);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /Migration not run/);
  assert.doesNotMatch(result.stderr, /No database connection was opened/);
});

test("rejects an unapproved target before connecting", () => {
  const result = runMigration([
    "--apply",
    "--target",
    "not-approved",
    "--confirm-target",
    "not-approved"
  ]);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /target_not_approved/);
  assert.match(result.stderr, /No database connection was opened/);
});

test("rejects mismatched migration target confirmation before connecting", () => {
  const result = runMigration([
    "--apply",
    "--target",
    "worldlink-migration-test",
    "--confirm-target",
    "different-target"
  ]);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /--confirm-target must exactly match --target/);
  assert.doesNotMatch(result.stderr, /No database connection was opened/);
});

const { readMigrationHistory } = require("../scripts/migrate");

test("stops when the migration history table is missing", async () => {
  let queryCount = 0;

  const connection = {
    async query() {
      queryCount += 1;
      return { rows: [{ table_name: null }] };
    }
  };

  await assert.rejects(
    readMigrationHistory(connection),
    /Migration history table is missing/
  );

  assert.equal(queryCount, 1);
});

test("accepts an existing empty migration history table", async () => {
  let queryCount = 0;

  const connection = {
    async query() {
      queryCount += 1;

      if (queryCount === 1) {
        return { rows: [{ table_name: "schema_migrations" }] };
      }

      return { rows: [] };
    }
  };

  assert.deepEqual(await readMigrationHistory(connection), []);
  assert.equal(queryCount, 2);
});

test("returns valid recorded migration history", async () => {
  let queryCount = 0;

  const connection = {
    async query() {
      queryCount += 1;

      if (queryCount === 1) {
        return { rows: [{ table_name: "schema_migrations" }] };
      }

      return { rows: [{ version: "001_accounts_and_spotlight" }] };
    }
  };

  assert.deepEqual(
    await readMigrationHistory(connection),
    ["001_accounts_and_spotlight"]
  );
  assert.equal(queryCount, 2);
});

test("stops when migration history contains duplicate versions", async () => {
  let queryCount = 0;

  const connection = {
    async query() {
      queryCount += 1;

      if (queryCount === 1) {
        return { rows: [{ table_name: "schema_migrations" }] };
      }

      return {
        rows: [
          { version: "001_accounts_and_spotlight" },
          { version: "001_accounts_and_spotlight" }
        ]
      };
    }
  };

  await assert.rejects(
    readMigrationHistory(connection),
    /Duplicate migration history entry/
  );

  assert.equal(queryCount, 2);
});

test("rejects migration 002 when migration 001 is absent", async () => {
  let queryCount = 0;

  const connection = {
    async query() {
      queryCount += 1;

      if (queryCount === 1) {
        return { rows: [{ table_name: "schema_migrations" }] };
      }

      return { rows: [{ version: "002_business_listing_moderation" }] };
    }
  };

  await assert.rejects(
    readMigrationHistory(connection),
    /001|migration|history/i
  );

  assert.equal(queryCount, 2);
});

const { main } = require("../scripts/migrate");

const approvedTarget = "worldlink-migration-test";
const approvedDatabaseUrl =
  "postgresql://fake_user:fake_password@ep-twilight-thunder-b828q78q-pooler.c-14.us-east-1.aws.neon.tech/neondb?sslmode=verify-full";

test("rejects mismatched target confirmation before creating a pool", async () => {
  let poolConstructed = false;

  class FakePool {
    constructor() {
      poolConstructed = true;
    }
  }

  await assert.rejects(
    main({
      args: [
        "--apply",
        "--target",
        approvedTarget,
        "--confirm-target",
        "different-target"
      ],
      env: { DATABASE_URL: approvedDatabaseUrl },
      PoolClass: FakePool
    }),
    /--confirm-target must exactly match --target/
  );

  assert.equal(poolConstructed, false);
});

test("rejects invalid database URLs before creating a pool", async () => {
  const invalidDatabaseUrls = [
    approvedDatabaseUrl.replace(
      "ep-twilight-thunder-b828q78q-pooler.c-14.us-east-1.aws.neon.tech",
      "unapproved.example"
    ),
    approvedDatabaseUrl.replace(
      "sslmode=verify-full",
      "sslmode=verify-full&ssl=false"
    )
  ];

  for (const databaseUrl of invalidDatabaseUrls) {
    let poolConstructed = false;

    class FakePool {
      constructor() {
        poolConstructed = true;
      }
    }

    await assert.rejects(
      main({
        args: [
          "--apply",
          "--target", approvedTarget,
          "--confirm-target", approvedTarget
        ],
        env: { DATABASE_URL: databaseUrl },
        PoolClass: FakePool
      }),
      /Migration target rejected:/
    );

    assert.equal(poolConstructed, false);
  }
});

test("preflights migration files before creating a pool", async () => {
  let poolConstructed = false;

  class FakePool {
    constructor() {
      poolConstructed = true;
    }
  }

  await assert.rejects(
    main({
      args: [
        "--apply",
        "--target", approvedTarget,
        "--confirm-target", approvedTarget
      ],
      env: { DATABASE_URL: approvedDatabaseUrl },
      fileSystem: {
        existsSync() {
          return false;
        }
      },
      PoolClass: FakePool
    }),
    /Approved migration file is missing/
  );

  assert.equal(poolConstructed, false);
});

test("rejects empty migration files before creating a pool", async () => {
  let poolConstructed = false;

  class FakePool {
    constructor() {
      poolConstructed = true;
    }
  }

  await assert.rejects(
    main({
      args: [
        "--apply",
        "--target", approvedTarget,
        "--confirm-target", approvedTarget
      ],
      env: { DATABASE_URL: approvedDatabaseUrl },
      fileSystem: {
        existsSync() {
          return true;
        },
        readFileSync() {
          return "   \n\t";
        }
      },
      PoolClass: FakePool
    }),
    /Approved migration file is empty/
  );

  assert.equal(poolConstructed, false);
});

test("stops when the businesses table is missing and cleans up", async () => {
  let releaseCalled = false;
  let poolEndCalled = false;
  let queryCount = 0;

  const connection = {
    async query() {
      queryCount += 1;
      return { rows: [{ table_name: null }] };
    },
    release() {
      releaseCalled = true;
    }
  };

  class FakePool {
    async connect() {
      return connection;
    }

    async end() {
      poolEndCalled = true;
    }
  }

  await assert.rejects(
    main({
      args: [
        "--apply",
        "--target", approvedTarget,
        "--confirm-target", approvedTarget
      ],
      env: { DATABASE_URL: approvedDatabaseUrl },
      fileSystem: {
        existsSync() {
          return true;
        },
        readFileSync() {
          return "SELECT 1;";
        }
      },
      PoolClass: FakePool
    }),
    /businesses table was not found/
  );

  assert.equal(queryCount, 1);
  assert.equal(releaseCalled, true);
  assert.equal(poolEndCalled, true);
});

test("exits cleanly when all approved migrations are already applied", async () => {
  let queryCount = 0;
  let releaseCalled = false;
  let poolEndCalled = false;
  const executedSql = [];
  const logMessages = [];

  const connection = {
    async query(sql) {
      queryCount += 1;

      if (queryCount === 1) {
        return { rows: [{ table_name: "businesses" }] };
      }

      if (queryCount === 2) {
        return { rows: [{ table_name: "schema_migrations" }] };
      }

      if (queryCount === 3) {
        return {
          rows: [
            { version: "001_accounts_and_spotlight" },
            { version: "002_business_listing_moderation" },
            { version: "003_admin_login_rate_limits" }
          ]
        };
      }

      executedSql.push(sql);
      return { rows: [] };
    },
    release() {
      releaseCalled = true;
    }
  };

  class FakePool {
    async connect() {
      return connection;
    }

    async end() {
      poolEndCalled = true;
    }
  }

  await main({
    args: [
      "--apply",
      "--target", approvedTarget,
      "--confirm-target", approvedTarget
    ],
    env: { DATABASE_URL: approvedDatabaseUrl },
    fileSystem: {
      existsSync() {
        return true;
      },
      readFileSync() {
        return "SELECT 1;";
      }
    },
    PoolClass: FakePool,
    bootstrapHistory: async () => ({ created: false }),
    validateIntegrity: async () => {},
    logger: {
      log(message) {
        logMessages.push(message);
      }
    }
  });

  assert.equal(queryCount, 3);
  assert.deepEqual(executedSql, []);
  assert.equal(releaseCalled, true);
  assert.equal(poolEndCalled, true);
  assert.ok(
    logMessages.includes("All approved migrations are already applied.")
  );
});

test("logs when migration history is newly created", async () => {
  let queryCount = 0;
  const logMessages = [];
  let releaseCalled = false;
  let poolEndCalled = false;

  const connection = {
    async query() {
      queryCount += 1;

      if (queryCount === 1) {
        return { rows: [{ table_name: "businesses" }] };
      }

      if (queryCount === 2) {
        return { rows: [{ table_name: "schema_migrations" }] };
      }

      return {
        rows: [
          { version: "001_accounts_and_spotlight" },
          { version: "002_business_listing_moderation" },
          { version: "003_admin_login_rate_limits" }
        ]
      };
    },
    release() {
      releaseCalled = true;
    }
  };

  class FakePool {
    async connect() {
      return connection;
    }

    async end() {
      poolEndCalled = true;
    }
  }

  await main({
    args: [
      "--apply",
      "--target", approvedTarget,
      "--confirm-target", approvedTarget
    ],
    env: { DATABASE_URL: approvedDatabaseUrl },
    fileSystem: {
      existsSync() { return true; },
      readFileSync() { return "SELECT 1;"; }
    },
    PoolClass: FakePool,
    bootstrapHistory: async () => ({ created: true }),
    validateIntegrity: async () => {},
    logger: {
      log(message) { logMessages.push(message); }
    }
  });

  assert.equal(queryCount, 3);
  assert.equal(releaseCalled, true);
  assert.equal(poolEndCalled, true);
  assert.ok(logMessages.includes(
    "Migration history table prepared after baseline verification."
  ));
  assert.ok(logMessages.includes(
    "All approved migrations are already applied."
  ));
});

test("rejects pending migration versions without preflighted SQL", async () => {
  let queryCount = 0;
  let releaseCalled = false;
  let poolEndCalled = false;

  const connection = {
    async query() {
      queryCount += 1;

      if (queryCount === 1) {
        return { rows: [{ table_name: "businesses" }] };
      }

      if (queryCount === 2) {
        return { rows: [{ table_name: "schema_migrations" }] };
      }

      return {
        rows: [
          { version: "001_accounts_and_spotlight" },
          { version: "002_business_listing_moderation" },
          { version: "003_admin_login_rate_limits" }
        ]
      };
    },
    release() {
      releaseCalled = true;
    }
  };

  class FakePool {
    async connect() {
      return connection;
    }

    async end() {
      poolEndCalled = true;
    }
  }

  await assert.rejects(
    main({
      args: [
        "--apply",
        "--target", approvedTarget,
        "--confirm-target", approvedTarget
      ],
      env: { DATABASE_URL: approvedDatabaseUrl },
      fileSystem: {
        existsSync() { return true; },
        readFileSync() { return "SELECT 1;"; }
      },
      PoolClass: FakePool,
      bootstrapHistory: async () => ({ created: false }),
      validateIntegrity: async () => {},
      getPending: () => ["999_unapproved_migration"],
      logger: { log() {} }
    }),
    /Approved migration SQL is unavailable: 999_unapproved_migration/
  );

  assert.equal(queryCount, 3);
  assert.equal(releaseCalled, true);
  assert.equal(poolEndCalled, true);
});

test("applies pending migrations in order and verifies updated history", async () => {
  let migrationStage = 0;
  let releaseCalled = false;
  let poolEndCalled = false;
  const executedSql = [];
  const logMessages = [];
  const integrityChecks = [];
  let poolOptions;

  const connection = {
    async query(sql) {
      if (sql.includes("to_regclass('public.businesses')")) {
        return { rows: [{ table_name: "businesses" }] };
      }

      if (sql.includes("to_regclass('public.schema_migrations')")) {
        return { rows: [{ table_name: "schema_migrations" }] };
      }

      if (sql.includes("SELECT version FROM public.schema_migrations")) {
        const histories = [
          ["001_accounts_and_spotlight"],
          [
            "001_accounts_and_spotlight",
            "002_business_listing_moderation"
          ],
          [
            "001_accounts_and_spotlight",
            "002_business_listing_moderation",
            "003_admin_login_rate_limits"
          ]
        ];

        return {
          rows: histories[migrationStage].map((version) => ({ version }))
        };
      }

      executedSql.push(sql);
      migrationStage += 1;
      return { rows: [] };
    },
    release() {
      releaseCalled = true;
    }
  };

  class FakePool {
    constructor(options) {
      poolOptions = options;
    }

    async connect() {
      return connection;
    }

    async end() {
      poolEndCalled = true;
    }
  }

  await main({
    args: [
      "--apply",
      "--target", approvedTarget,
      "--confirm-target", approvedTarget
    ],
    env: {
      DATABASE_URL: approvedDatabaseUrl.replace(
        "sslmode=verify-full",
        "sslmode=require&channel_binding=require"
      )
    },
    fileSystem: {
      existsSync() {
        return true;
      },
      readFileSync(filePath) {
        return `SQL for ${path.basename(filePath)}`;
      }
    },
    PoolClass: FakePool,
    bootstrapHistory: async () => ({ created: false }),
    validateIntegrity: async (connectionArg, versions) => {
      integrityChecks.push([...versions]);
    },
    logger: {
      log(message) {
        logMessages.push(message);
      }
    }
  });

  assert.equal(migrationStage, 2);
  assert.equal(
    poolOptions.connectionString,
    approvedDatabaseUrl + "&channel_binding=require"
  );
  assert.equal(poolOptions.enableChannelBinding, true);
  assert.equal(poolOptions.connectionTimeoutMillis, 10000);
  assert.deepEqual(executedSql, [
    "SQL for 002_business_listing_moderation.sql",
    "SQL for 003_admin_login_rate_limits.sql"
  ]);
  assert.deepEqual(integrityChecks, [
    ["001_accounts_and_spotlight"],
    [
      "001_accounts_and_spotlight",
      "002_business_listing_moderation"
    ],
    [
      "001_accounts_and_spotlight",
      "002_business_listing_moderation",
      "003_admin_login_rate_limits"
    ]
  ]);
  assert.ok(logMessages.includes("Applying migration: 002_business_listing_moderation"));
  assert.ok(logMessages.includes("Migration applied successfully: 002_business_listing_moderation"));
  assert.ok(logMessages.includes("Applying migration: 003_admin_login_rate_limits"));
  assert.ok(logMessages.includes("Migration applied successfully: 003_admin_login_rate_limits"));
  assert.ok(logMessages.includes("All approved migrations are applied."));
  assert.equal(releaseCalled, true);
  assert.equal(poolEndCalled, true);
});

test("releases connection and closes pool when migration history bootstrap fails", async () => {
  let releaseCalled = false;
  let poolEndCalled = false;

  const connection = {
    async query(sql) {
      if (sql.includes("to_regclass('public.businesses')")) {
        return { rows: [{ table_name: "businesses" }] };
      }

      throw new Error(`Unexpected query: ${sql}`);
    },

    release() {
      releaseCalled = true;
    }
  };

  class FakePool {
    async connect() {
      return connection;
    }

    async end() {
      poolEndCalled = true;
    }
  }

  await assert.rejects(
    main({
      args: [
        "--apply",
        "--target", approvedTarget,
        "--confirm-target", approvedTarget
      ],
      env: { DATABASE_URL: approvedDatabaseUrl },
      fileSystem: {
        existsSync() {
          return true;
        },
        readFileSync(filePath) {
          return `SQL for ${path.basename(filePath)}`;
        }
      },
      PoolClass: FakePool,
      bootstrapHistory: async () => {
        throw new Error("Simulated migration history bootstrap failure.");
      },
      validateIntegrity: async () => {
        throw new Error("Integrity validation must not run.");
      },
      logger: { log() {} }
    }),
    /Simulated migration history bootstrap failure/
  );

  assert.equal(releaseCalled, true);
  assert.equal(poolEndCalled, true);
});

test("releases connection and closes pool when migration SQL fails", async () => {
  let releaseCalled = false;
  let poolEndCalled = false;
  const executedSql = [];
  const logMessages = [];

  const connection = {
    async query(sql) {
      if (sql.includes("to_regclass('public.businesses')")) {
        return { rows: [{ table_name: "businesses" }] };
      }

      if (sql.includes("to_regclass('public.schema_migrations')")) {
        return { rows: [{ table_name: "schema_migrations" }] };
      }

      if (sql.includes("SELECT version FROM public.schema_migrations")) {
        return {
          rows: [{ version: "001_accounts_and_spotlight" }]
        };
      }

      executedSql.push(sql);
      throw new Error("Simulated migration SQL failure.");
    },

    release() {
      releaseCalled = true;
    }
  };

  class FakePool {
    async connect() {
      return connection;
    }

    async end() {
      poolEndCalled = true;
    }
  }

  await assert.rejects(
    main({
      args: [
        "--apply",
        "--target", approvedTarget,
        "--confirm-target", approvedTarget
      ],
      env: { DATABASE_URL: approvedDatabaseUrl },
      fileSystem: {
        existsSync() {
          return true;
        },
        readFileSync(filePath) {
          return `SQL for ${path.basename(filePath)}`;
        }
      },
      PoolClass: FakePool,
      bootstrapHistory: async () => ({ created: false }),
      validateIntegrity: async () => {},
      logger: {
        log(message) {
          logMessages.push(message);
        }
      }
    }),
    /Simulated migration SQL failure/
  );

  assert.deepEqual(executedSql, [
    "SQL for 002_business_listing_moderation.sql"
  ]);
  assert.ok(
    logMessages.includes(
      "Applying migration: 002_business_listing_moderation"
    )
  );
  assert.ok(
    !logMessages.includes(
      "Applying migration: 003_admin_login_rate_limits"
    )
  );
  assert.equal(releaseCalled, true);
  assert.equal(poolEndCalled, true);
});

test("closes pool when database connection fails", async () => {
  let poolEndCalled = false;

  class FakePool {
    async connect() {
      throw new Error("Simulated connection failure.");
    }

    async end() {
      poolEndCalled = true;
    }
  }

  await assert.rejects(
    main({
      args: [
        "--apply",
        "--target", approvedTarget,
        "--confirm-target", approvedTarget
      ],
      env: { DATABASE_URL: approvedDatabaseUrl },
      fileSystem: {
        existsSync() {
          return true;
        },
        readFileSync(filePath) {
          return `SQL for ${path.basename(filePath)}`;
        }
      },
      PoolClass: FakePool,
      bootstrapHistory: async () => ({ created: false }),
      validateIntegrity: async () => {},
      logger: { log() {} }
    }),
    /Simulated connection failure/
  );

  assert.equal(poolEndCalled, true);
});

test("releases connection and closes pool when initial integrity validation fails", async () => {
  let releaseCalled = false;
  let poolEndCalled = false;
  let integrityCallCount = 0;
  const executedSql = [];

  const connection = {
    async query(sql) {
      if (sql.includes("to_regclass('public.businesses')")) {
        return { rows: [{ table_name: "businesses" }] };
      }

      if (sql.includes("to_regclass('public.schema_migrations')")) {
        return { rows: [{ table_name: "schema_migrations" }] };
      }

      if (sql.includes("SELECT version FROM public.schema_migrations")) {
        return { rows: [{ version: "001_accounts_and_spotlight" }] };
      }

      executedSql.push(sql);
      throw new Error(`Unexpected query: ${sql}`);
    },

    release() {
      releaseCalled = true;
    }
  };

  class FakePool {
    async connect() {
      return connection;
    }

    async end() {
      poolEndCalled = true;
    }
  }

  await assert.rejects(
    main({
      args: [
        "--apply",
        "--target", approvedTarget,
        "--confirm-target", approvedTarget
      ],
      env: { DATABASE_URL: approvedDatabaseUrl },
      fileSystem: {
        existsSync() {
          return true;
        },
        readFileSync(filePath) {
          return `SQL for ${path.basename(filePath)}`;
        }
      },
      PoolClass: FakePool,
      bootstrapHistory: async () => ({ created: false }),
      validateIntegrity: async () => {
        integrityCallCount += 1;
        throw new Error("Simulated initial integrity validation failure.");
      },
      logger: { log() {} }
    }),
    /Simulated initial integrity validation failure/
  );

  assert.equal(integrityCallCount, 1);
  assert.deepEqual(executedSql, []);
  assert.equal(releaseCalled, true);
  assert.equal(poolEndCalled, true);
});

test("stops and cleans up when post-migration integrity validation fails", async () => {
  let migrationStage = 0;
  let integrityCallCount = 0;
  let releaseCalled = false;
  let poolEndCalled = false;
  const executedSql = [];
  const integrityVersions = [];
  const logMessages = [];

  const connection = {
    async query(sql) {
      if (sql.includes("to_regclass('public.businesses')")) {
        return { rows: [{ table_name: "businesses" }] };
      }

      if (sql.includes("to_regclass('public.schema_migrations')")) {
        return { rows: [{ table_name: "schema_migrations" }] };
      }

      if (sql.includes("SELECT version FROM public.schema_migrations")) {
        const versions = migrationStage === 0
          ? ["001_accounts_and_spotlight"]
          : [
              "001_accounts_and_spotlight",
              "002_business_listing_moderation"
            ];

        return { rows: versions.map((version) => ({ version })) };
      }

      executedSql.push(sql);
      migrationStage += 1;
      return { rows: [] };
    },

    release() {
      releaseCalled = true;
    }
  };

  class FakePool {
    async connect() {
      return connection;
    }

    async end() {
      poolEndCalled = true;
    }
  }

  await assert.rejects(
    main({
      args: [
        "--apply",
        "--target", approvedTarget,
        "--confirm-target", approvedTarget
      ],
      env: { DATABASE_URL: approvedDatabaseUrl },
      fileSystem: {
        existsSync() {
          return true;
        },
        readFileSync(filePath) {
          return `SQL for ${path.basename(filePath)}`;
        }
      },
      PoolClass: FakePool,
      bootstrapHistory: async () => ({ created: false }),
      validateIntegrity: async (connectionArg, versions) => {
        integrityCallCount += 1;
        integrityVersions.push([...versions]);

        if (integrityCallCount === 2) {
          throw new Error("Simulated post-migration integrity failure.");
        }
      },
      logger: {
        log(message) {
          logMessages.push(message);
        }
      }
    }),
    /Simulated post-migration integrity failure/
  );

  assert.equal(integrityCallCount, 2);
  assert.deepEqual(integrityVersions, [
    ["001_accounts_and_spotlight"],
    [
      "001_accounts_and_spotlight",
      "002_business_listing_moderation"
    ]
  ]);
  assert.deepEqual(executedSql, [
    "SQL for 002_business_listing_moderation.sql"
  ]);
  assert.ok(
    !logMessages.includes(
      "Migration applied successfully: 002_business_listing_moderation"
    )
  );
  assert.ok(
    !logMessages.includes(
      "Applying migration: 003_admin_login_rate_limits"
    )
  );
  assert.equal(releaseCalled, true);
  assert.equal(poolEndCalled, true);
});
