"use strict";

const { validateAppliedHistory } = require("./migration-history");

const MIGRATION_001 = "001_accounts_and_spotlight";
const MIGRATION_002 = "002_business_listing_moderation";
const MIGRATION_003 = "003_admin_login_rate_limits";

const TABLES_001 = Object.freeze({
  users: {
    id: ["bigint", "NO", "nextval('users_id_seq'::regclass)"],
    email: ["text", "NO", null],
    password_hash: ["text", "NO", null],
    role: ["text", "NO", "'business_owner'::text"],
    email_verified_at: ["timestamp with time zone", "YES", null],
    is_active: ["boolean", "NO", "true"],
    created_at: ["timestamp with time zone", "NO", "CURRENT_TIMESTAMP"],
    updated_at: ["timestamp with time zone", "NO", "CURRENT_TIMESTAMP"]
  },
  business_claims: {
    id: ["bigint", "NO", "nextval('business_claims_id_seq'::regclass)"],
    business_id: ["bigint", "NO", null],
    user_id: ["bigint", "NO", null],
    verification_method: ["text", "YES", null],
    verification_notes: ["text", "YES", null],
    status: ["text", "NO", "'pending'::text"],
    reviewed_by: ["bigint", "YES", null],
    reviewed_at: ["timestamp with time zone", "YES", null],
    created_at: ["timestamp with time zone", "NO", "CURRENT_TIMESTAMP"]
  },
  business_memberships: {
    id: ["bigint", "NO", "nextval('business_memberships_id_seq'::regclass)"],
    business_id: ["bigint", "NO", null],
    user_id: ["bigint", "NO", null],
    membership_role: ["text", "NO", "'owner'::text"],
    verified_at: ["timestamp with time zone", "NO", "CURRENT_TIMESTAMP"],
    created_at: ["timestamp with time zone", "NO", "CURRENT_TIMESTAMP"]
  },
  spotlight_ads: {
    id: ["bigint", "NO", "nextval('spotlight_ads_id_seq'::regclass)"],
    business_id: ["bigint", "NO", null],
    submitted_by: ["bigint", "NO", null],
    title: ["text", "NO", null],
    description: ["text", "NO", null],
    offer_price: ["numeric", "YES", null],
    original_price: ["numeric", "YES", null],
    currency: ["character", "YES", null],
    country: ["text", "NO", null],
    city: ["text", "NO", null],
    terms: ["text", "YES", null],
    contact_phone: ["text", "YES", null],
    contact_email: ["text", "YES", null],
    website: ["text", "YES", null],
    status: ["text", "NO", "'pending_review'::text"],
    starts_at: ["timestamp with time zone", "YES", null],
    ends_at: ["timestamp with time zone", "YES", null],
    reviewed_by: ["bigint", "YES", null],
    reviewed_at: ["timestamp with time zone", "YES", null],
    review_notes: ["text", "YES", null],
    created_at: ["timestamp with time zone", "NO", "CURRENT_TIMESTAMP"],
    updated_at: ["timestamp with time zone", "NO", "CURRENT_TIMESTAMP"]
  },
  spotlight_ad_images: {
    id: ["bigint", "NO", "nextval('spotlight_ad_images_id_seq'::regclass)"],
    ad_id: ["bigint", "NO", null],
    image_url: ["text", "NO", null],
    alt_text: ["text", "YES", null],
    display_order: ["integer", "NO", "0"],
    created_at: ["timestamp with time zone", "NO", "CURRENT_TIMESTAMP"]
  },
  spotlight_ad_events: {
    id: ["bigint", "NO", "nextval('spotlight_ad_events_id_seq'::regclass)"],
    ad_id: ["bigint", "NO", null],
    event_type: ["text", "NO", null],
    created_at: ["timestamp with time zone", "NO", "CURRENT_TIMESTAMP"]
  }
});

const MIGRATION_002_COLUMNS = Object.freeze({
  listing_status: ["text", "NO", "'pending_review'::text"],
  reviewed_by: ["bigint", "YES", null],
  reviewed_at: ["timestamp with time zone", "YES", null],
  review_notes: ["text", "YES", null],
  business_email_public: ["boolean", "NO", "false"],
  business_phone_public: ["boolean", "NO", "false"],
  business_email_consent_at: ["timestamp with time zone", "YES", null],
  business_phone_consent_at: ["timestamp with time zone", "YES", null]
});

const CHECKS_001 = [
  ["users", "users_role_check", "role", "CHECK (role IN ('business_owner', 'admin'))"],
  ["business_claims", "business_claims_status_check", "status", "CHECK (status IN ('pending', 'approved', 'rejected'))"],
  ["business_memberships", "business_memberships_membership_role_check", "membership_role", "CHECK (membership_role IN ('owner', 'manager'))"],
  ["spotlight_ads", "spotlight_ads_status_check", "status", "CHECK (status IN ('pending_review', 'changes_requested', 'rejected', 'approved', 'scheduled', 'active', 'expired', 'removed'))"],
  ["spotlight_ads", null, "offer_price", "CHECK (offer_price IS NULL OR offer_price >= 0)"],
  ["spotlight_ads", null, "original_price", "CHECK (original_price IS NULL OR original_price >= 0)"],
  ["spotlight_ads", null, ["offer_price", "original_price"], "CHECK (offer_price IS NULL OR original_price IS NULL OR offer_price <= original_price)"],
  ["spotlight_ads", null, ["ends_at", "starts_at"], "CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)"],
  ["spotlight_ad_images", "spotlight_ad_images_display_order_check", "display_order", "CHECK (display_order >= 0)"],
  ["spotlight_ad_events", "spotlight_ad_events_event_type_check", "event_type", "CHECK (event_type IN ('view', 'offer_click', 'contact_click'))"]
];
const FOREIGN_KEYS_001 = [
  ["business_claims", "business_claims_business_id_fkey", "business_id", "businesses", "a"],
  ["business_claims", "business_claims_user_id_fkey", "user_id", "users", "a"],
  ["business_claims", "business_claims_reviewed_by_fkey", "reviewed_by", "users", "a"],
  ["business_memberships", "business_memberships_business_id_fkey", "business_id", "businesses", "a"],
  ["business_memberships", "business_memberships_user_id_fkey", "user_id", "users", "a"],
  ["spotlight_ads", "spotlight_ads_business_id_fkey", "business_id", "businesses", "a"],
  ["spotlight_ads", "spotlight_ads_submitted_by_fkey", "submitted_by", "users", "a"],
  ["spotlight_ads", "spotlight_ads_reviewed_by_fkey", "reviewed_by", "users", "a"],
  ["spotlight_ad_images", "spotlight_ad_images_ad_id_fkey", "ad_id", "spotlight_ads", "c"],
  ["spotlight_ad_events", "spotlight_ad_events_ad_id_fkey", "ad_id", "spotlight_ads", "c"]
];

const INDEXES_001 = [
  ["idx_business_claims_user_status", "business_claims", "user_id, status"],
  ["idx_business_claims_business_status", "business_claims", "business_id, status"],
  ["idx_business_memberships_user", "business_memberships", "user_id"],
  ["idx_spotlight_ads_business_created", "spotlight_ads", "business_id, created_at"],
  ["idx_spotlight_ads_publication", "spotlight_ads", "status, starts_at, ends_at"],
  ["idx_spotlight_ad_images_order", "spotlight_ad_images", "ad_id, display_order"],
  ["idx_spotlight_ad_events_ad_type", "spotlight_ad_events", "ad_id, event_type, created_at"]
];

const CHECKS_002 = [
  [
    "businesses_listing_status_check",
    ["listing_status"],
    "CHECK (listing_status IN ('pending_review', 'approved', 'rejected'))"
  ],
  [
    "businesses_review_metadata_check",
    ["listing_status", "reviewed_by", "reviewed_at"],
    "CHECK ((listing_status = 'pending_review' AND reviewed_by IS NULL AND reviewed_at IS NULL) OR (listing_status IN ('approved', 'rejected') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))"
  ],
  [
    "businesses_email_consent_check",
    ["business_email_public", "business_email", "business_email_consent_at"],
    "CHECK (NOT business_email_public OR (business_email IS NOT NULL AND business_email_consent_at IS NOT NULL))"
  ],
  [
    "businesses_phone_consent_check",
    ["business_phone_public", "business_phone", "business_phone_consent_at"],
    "CHECK (NOT business_phone_public OR (business_phone IS NOT NULL AND business_phone_consent_at IS NOT NULL))"
  ]
];

const INDEX_002 = [
  "idx_businesses_listing_status",
  "businesses",
  "listing_status, created_at DESC"
];

const TABLES_003 = Object.freeze({
  admin_login_rate_limits: {
    id: ["bigint", "NO", "nextval('admin_login_rate_limits_id_seq'::regclass)"],
    identifier_type: ["text", "NO", null],
    identifier_hash: ["text", "NO", null],
    attempt_count: ["integer", "NO", null],
    window_started_at: ["timestamp with time zone", "NO", null],
    updated_at: ["timestamp with time zone", "NO", null],
    expires_at: ["timestamp with time zone", "NO", null]
  }
});

const CHECKS_003 = [
  ["admin_login_rate_limits", "admin_login_rate_limits_identifier_type_check", "identifier_type", "CHECK (identifier_type IN ('ip', 'email'))"],
  ["admin_login_rate_limits", "admin_login_rate_limits_identifier_hash_check", "identifier_hash", "CHECK (identifier_hash ~ '^[0-9a-f]{64}$')"],
  ["admin_login_rate_limits", "admin_login_rate_limits_attempt_count_check", "attempt_count", "CHECK (attempt_count >= 1 AND attempt_count <= 10)"],
  ["admin_login_rate_limits", "admin_login_rate_limits_expiry_check", ["expires_at", "window_started_at"], "CHECK (expires_at > window_started_at)"]
];

const UNIQUE_003 = [
  "admin_login_rate_limits",
  "admin_login_rate_limits_identifier_unique",
  ["identifier_type", "identifier_hash"]
];

function fail(message) {
  throw new Error(`Migration integrity check failed: ${message}`);
}

function stripOuterParentheses(expression) {
  let value = expression.trim();

  while (value.startsWith("(") && value.endsWith(")")) {
    let depth = 0;
    let inString = false
    let wrapped = true;

    for (let i = 0; i < value.length; i += 1) {
      const character = value[i];

      if (character === "'") {
        if (inString && value[i + 1] === "'") {
          i += 1;
          continue;
        }
        inString = !inString;
        continue;
      }

      if (inString) continue;
      if (character === "(") depth += 1;
      if (character === ")") depth -= 1;

      if (depth === 0 && i < value.length - 1) {
        wrapped = false;
        break;
      }
    }

    if (!wrapped || depth !== 0 || inString) break;
    value = value.slice(1, -1).trim();
  }

  return value;
}

function splitTopLevelBoolean(expression, operator) {
  const parts = [];
  let depth = 0;
  let inString = false;
  let start = 0;

  for (let i = 0; i < expression.length; i += 1) {
    const character = expression[i];

    if (character === "'") {
      if (inString && expression[i + 1] === "'") {
        i += 1;
        continue;
      }
      inString = !inString;
      continue;
    }

    if (inString) continue;
    if (character === "(") {
      depth += 1;
      continue;
    }
    if (character === ")") {
      depth -= 1;
      continue;
    }

    if (depth !== 0) continue;

    const candidate = expression.slice(i, i + operator.length);
    const before = expression[i - 1] || " ";
    const after = expression[i + operator.length] || " ";

    if (
      candidate === operator &&
      !/[a-z0-9_$]/i.test(before) &&
      !/[a-z0-9_$]/i.test(after)
    ) {
      parts.push(expression.slice(start, i));
      i += operator.length - 1;
      start = i + 1;
    }
  }

  if (parts.length === 0) return [expression];
  parts.push(expression.slice(start));
  return parts;
}

function compactSqlExpression(expression) {
  let result = "";
  let inString = false;

  for (let i = 0; i < expression.length; i += 1) {
    const character = expression[i];

    if (character === "'") {
      result += character;

      if (inString && expression[i + 1] === "'") {
        result += expression[i + 1];
        i += 1;
        continue;
      }

      inString = !inString;
      continue;
    }

    if (inString || !/\s/.test(character)) {
      result += character;
    }
  }

  return result.replace(/"/g, "").replace(/`/g, "");
}

function normalizeBooleanExpression(expression) {
  const value = stripOuterParentheses(expression);

  const orParts = splitTopLevelBoolean(value, "or");
  if (orParts.length > 1) {
    return `or(${orParts.map(normalizeBooleanExpression).join(",")})`;
  }

  const andParts = splitTopLevelBoolean(value, "and");
  if (andParts.length > 1) {
    return `and(${andParts.map(normalizeBooleanExpression).join(",")})`;
  }

  return compactSqlExpression(value);
}

function protectSqlStringLiterals(expression) {
  const literals = [];
  let protectedExpression = "";
  let inString = false;
  let escapeString = false;
  let currentLiteral = "";

  for (let i = 0; i < expression.length; i += 1) {
    const character = expression[i];

    if (!inString) {
      if (character === "'") {
        escapeString = /(?:^|[^A-Za-z0-9_$])[eE]$/.test(
          expression.slice(0, i)
        );

        if (escapeString) {
          protectedExpression = protectedExpression.slice(0, -1);
          currentLiteral = `${expression[i - 1]}${character}`;
        } else {
          currentLiteral = character;
        }

        inString = true;
      } else {
        protectedExpression += character;
      }
      continue;
    }

    currentLiteral += character;

    if (
      escapeString &&
      character === "\\" &&
      i + 1 < expression.length
    ) {
      currentLiteral += expression[i + 1];
      i += 1;
      continue;
    }

    if (character === "'" && expression[i + 1] === "'") {
      currentLiteral += expression[i + 1];
      i += 1;
      continue;
    }

    if (character === "'") {
      const placeholder = `__sql_literal_${literals.length}__`;
      literals.push([placeholder, currentLiteral]);
      protectedExpression += placeholder;
      currentLiteral = "";
      inString = false;
      escapeString = false;
    }
  }

  if (inString) {
    throw new Error("Invalid unterminated SQL string literal in CHECK definition.");
  }

  return { protectedExpression, literals };
}

function normalizeCheckDefinition(value) {
  const { protectedExpression, literals } =
    protectSqlStringLiterals(String(value || ""));

  const expression = protectedExpression
    .toLowerCase()
    .replace(/^check\s*/i, "")
    .replace(/\((-?\d+(?:\.\d+)?)\)::(?:numeric|decimal|integer|bigint|smallint)\b/g, "$1")
    .replace(/::(?:text|character varying|numeric|decimal|integer|bigint|smallint)\b/g, "")
    .replace(/=\s*any\s*\(\s*array\s*\[([\s\S]*?)\]\s*\)/g, " in ($1)");

  let normalized = normalizeBooleanExpression(expression);

  for (const [placeholder, literal] of literals) {
    normalized = normalized.replace(placeholder, literal);
  }

  return normalized;
}

function normalizeColumns(columns) {
  return Array.isArray(columns) ? columns : [];
}

function sameArray(actual, expected) {
  return JSON.stringify(normalizeColumns(actual)) === JSON.stringify(expected);
}

function parseIndexColumnList(columnList) {
  const terms = [];
  let current = "";
  let inQuotedIdentifier = false;

  for (let i = 0; i < columnList.length; i += 1) {
    const character = columnList[i];

    if (character === '"') {
      current += character;

      if (inQuotedIdentifier && columnList[i + 1] === '"') {
        current += columnList[i + 1];
        i += 1;
      } else {
        inQuotedIdentifier = !inQuotedIdentifier;
      }

      continue;
    }

    if (character === "," && !inQuotedIdentifier) {
      terms.push(current.trim());
      current = "";
    } else {
      current += character;
    }
  }

  if (inQuotedIdentifier) return null;
  terms.push(current.trim());

  const parsed = [];

  for (const term of terms) {
    const match = term.match(
      /^(?:"((?:[^"]|"")+)"|([a-z_][a-z0-9_$]*))(?:\s+(ASC|DESC))?$/i
    );

    if (!match) return null;

    parsed.push({
      column: match[1] !== undefined
        ? match[1].replace(/""/g, '"')
        : match[2].toLowerCase(),
      direction: (match[3] || "ASC").toUpperCase()
    });
  }

  return parsed;
}

function normalizeIndexColumns(definition) {
  const sql = String(definition || "");
  let opening = -1;
  let closing = -1;
  let depth = 0;
  let inQuotedIdentifier = false;

  for (let i = 0; i < sql.length; i += 1) {
    const character = sql[i];

    if (character === '"') {
      if (inQuotedIdentifier && sql[i + 1] === '"') {
        i += 1;
      } else {
        inQuotedIdentifier = !inQuotedIdentifier;
      }

      continue;
    }

    if (inQuotedIdentifier) continue;

    if (character === "(") {
      if (depth === 0) opening = i;
      depth += 1;
    } else if (character === ")" && depth > 0) {
      depth -= 1;

      if (depth === 0) {
        closing = i;
        break;
      }
    }
  }

  if (
    inQuotedIdentifier ||
    opening < 0 ||
    closing < 0 ||
    sql.slice(closing + 1).trim() !== ""
  ) {
    return null;
  }

  const prefix = sql.slice(0, opening);
  const method = prefix.match(/\bUSING\s+([a-z_][a-z0-9_$]*)\s*$/i);

  if (method && method[1].toLowerCase() !== "btree") return null;

  return parseIndexColumnList(sql.slice(opening + 1, closing));
}

function validateIndex(indexRows, [name, table, expectedColumns]) {
  const index = indexRows.find((row) => row.index_name === name);

  if (!index || index.table_name !== table) {
    fail(`${table} index ${name} is missing or belongs to the wrong table.`);
  }

  const actualColumns = normalizeIndexColumns(index.index_definition);
  const expected = parseIndexColumnList(expectedColumns);

  if (!actualColumns || !expected || !sameArray(actualColumns, expected)) {
    fail(`${table} index ${name} has incorrect columns or ordering.`);
  }
}

function validateColumnRows(table, rows, expectedDefinitions) {
  const byName = new Map(rows.map((row) => [row.column_name, row]));

  for (const [column, expected] of Object.entries(expectedDefinitions)) {
    const actual = byName.get(column);

    if (!actual) {
      fail(`${table}.${column} column is missing.`);
    }

    if (
      actual.data_type !== expected[0] ||
      actual.is_nullable !== expected[1] ||
      actual.column_default !== expected[2]
    ) {
      fail(`${table}.${column} has an incorrect type, nullability, or default.`);
    }
  }
}

function validatePrimaryKeys(constraints, tables) {
  for (const table of tables) {
    const primaryKey = constraints.find(
      (row) =>
        row.table_name === table &&
        row.constraint_type === "p" &&
        row.constraint_name === `${table}_pkey`
    );

    if (!primaryKey || !sameArray(primaryKey.columns, ["id"])) {
      fail(`${table} primary key is missing or incorrect.`);
    }
  }
}

function validateUniqueConstraints(constraints) {
  const expected = [
    ["users", "users_email_key", ["email"]],
    [
      "business_memberships",
      "business_memberships_business_id_user_id_key",
      ["business_id", "user_id"]
    ]
  ];

  for (const [table, name, columns] of expected) {
    const constraint = constraints.find(
      (row) =>
        row.table_name === table &&
        row.constraint_name === name &&
        row.constraint_type === "u"
    );

    if (!constraint || !sameArray(constraint.columns, columns)) {
      fail(`${table} unique constraint ${name} is missing or incorrect.`);
    }
  }
}

function validateForeignKeys(constraints, definitions) {
  for (const [table, name, column, referencedTable, deleteAction] of definitions) {
    const constraint = constraints.find(
      (row) =>
        row.table_name === table &&
        row.constraint_name === name &&
        row.constraint_type === "f"
    );

    if (
      !constraint ||
      !sameArray(constraint.columns, [column]) ||
      constraint.referenced_table !== referencedTable ||
      !sameArray(constraint.referenced_columns, ["id"]) ||
      constraint.delete_action !== deleteAction
    ) {
      fail(`${table} foreign key ${column} has an incorrect reference or delete action.`);
    }
  }
}

function validateCheckConstraints(constraints, definitions) {
  for (const [table, name, columns, expectedDefinition] of definitions) {
    const requiredColumns = Array.isArray(columns) ? columns : [columns];
    const expectedExpression = normalizeCheckDefinition(expectedDefinition);

    const constraint = constraints.find(
      (row) =>
        row.table_name === table &&
        row.constraint_type === "c" &&
        (name === null || row.constraint_name === name) &&
        requiredColumns.every((column) =>
          normalizeColumns(row.columns).includes(column)
        ) &&
        normalizeCheckDefinition(row.definition) === expectedExpression
    );

    if (!constraint) {
      fail(`${table}.${requiredColumns.join(",")} CHECK constraint ${name || "with the expected definition"} is missing or incorrect.`);
    }
  }
}
async function getColumns(connection, table) {
  const result = await connection.query(
    `SELECT column_name, data_type, is_nullable, column_default
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1
     ORDER BY ordinal_position`,
    [table]
  );

  return result.rows;
}

async function validateMigration001(connection, tableNames) {
  const requiredTables = Object.keys(TABLES_001);

  for (const table of requiredTables) {
    if (!tableNames.has(table)) {
      fail(`public.${table} table is missing.`);
    }

    const columns = await getColumns(connection, table);
    validateColumnRows(table, columns, TABLES_001[table]);
  }

  const constraintResult = await connection.query(
    `SELECT tbl.relname AS table_name,
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            COALESCE(
              array_agg(att.attname::text ORDER BY key_column.ordinality)
                FILTER (WHERE key_column.attnum IS NOT NULL),
              ARRAY[]::text[]
            ) AS columns,
            ref_tbl.relname AS referenced_table,
            COALESCE(
              array_agg(ref_att.attname::text ORDER BY key_column.ordinality)
                FILTER (WHERE ref_att.attname IS NOT NULL),
              ARRAY[]::text[]
            ) AS referenced_columns,
            con.confdeltype AS delete_action,
            pg_get_constraintdef(con.oid, true) AS definition
     FROM pg_constraint con
     JOIN pg_class tbl ON tbl.oid = con.conrelid
     JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
     LEFT JOIN LATERAL unnest(con.conkey) WITH ORDINALITY
       AS key_column(attnum, ordinality) ON TRUE
     LEFT JOIN pg_attribute att
       ON att.attrelid = tbl.oid AND att.attnum = key_column.attnum
     LEFT JOIN pg_class ref_tbl ON ref_tbl.oid = con.confrelid
     LEFT JOIN LATERAL unnest(con.confkey) WITH ORDINALITY
       AS ref_key(attnum, ordinality)
       ON ref_key.ordinality = key_column.ordinality
     LEFT JOIN pg_attribute ref_att
       ON ref_att.attrelid = ref_tbl.oid AND ref_att.attnum = ref_key.attnum
     WHERE ns.nspname = 'public'
     GROUP BY tbl.relname, con.oid, ref_tbl.relname`
  );

  const constraints = constraintResult.rows;

  validatePrimaryKeys(constraints, requiredTables);
  validateUniqueConstraints(constraints);
  validateForeignKeys(constraints, FOREIGN_KEYS_001);
  validateCheckConstraints(constraints, CHECKS_001);

  const indexResult = await connection.query(
    `SELECT indexname AS index_name,
            tablename AS table_name,
            indexdef AS index_definition
     FROM pg_indexes
     WHERE schemaname = 'public'`
  );

  for (const definition of INDEXES_001) {
    validateIndex(indexResult.rows, definition);
  }
}

async function validateMigration002(connection, tableNames) {
  if (!tableNames.has("businesses")) {
    fail("public.businesses table is missing for migration 002.");
  }

  const columns = await getColumns(connection, "businesses");
  validateColumnRows("businesses", columns, MIGRATION_002_COLUMNS);

  const constraintResult = await connection.query(
    `SELECT tbl.relname AS table_name,
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            COALESCE(
              array_agg(att.attname::text ORDER BY key_column.ordinality)
                FILTER (WHERE key_column.attnum IS NOT NULL),
              ARRAY[]::text[]
            ) AS columns,
            ref_tbl.relname AS referenced_table,
            COALESCE(
              array_agg(ref_att.attname::text ORDER BY key_column.ordinality)
                FILTER (WHERE ref_att.attname IS NOT NULL),
              ARRAY[]::text[]
            ) AS referenced_columns,
            con.confdeltype AS delete_action,
            pg_get_constraintdef(con.oid, true) AS definition
     FROM pg_constraint con
     JOIN pg_class tbl ON tbl.oid = con.conrelid
     JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
     LEFT JOIN LATERAL unnest(con.conkey) WITH ORDINALITY
       AS key_column(attnum, ordinality) ON TRUE
     LEFT JOIN pg_attribute att
       ON att.attrelid = tbl.oid AND att.attnum = key_column.attnum
     LEFT JOIN pg_class ref_tbl ON ref_tbl.oid = con.confrelid
     LEFT JOIN LATERAL unnest(con.confkey) WITH ORDINALITY
       AS ref_key(attnum, ordinality)
       ON ref_key.ordinality = key_column.ordinality
     LEFT JOIN pg_attribute ref_att
       ON ref_att.attrelid = ref_tbl.oid AND ref_att.attnum = ref_key.attnum
     WHERE ns.nspname = 'public' AND tbl.relname = 'businesses'
     GROUP BY tbl.relname, con.oid, ref_tbl.relname`
  );

  const constraints = constraintResult.rows;

  validateCheckConstraints(
    constraints,
    CHECKS_002.map(([name, columns, definition]) => [
      "businesses",
      name,
      columns[0],
      definition
    ])
  );

  const reviewForeignKey = constraints.find(
    (row) =>
      row.table_name === "businesses" &&
      row.constraint_name === "businesses_reviewed_by_fkey" &&
      row.constraint_type === "f"
  );

  if (
    !reviewForeignKey ||
    !sameArray(reviewForeignKey.columns, ["reviewed_by"]) ||
    reviewForeignKey.referenced_table !== "users" ||
    !sameArray(reviewForeignKey.referenced_columns, ["id"]) ||
    reviewForeignKey.delete_action !== "a"
  ) {
    fail("businesses.reviewed_by foreign key is missing or incorrect.");
  }

  const indexResult = await connection.query(
    `SELECT indexname AS index_name,
            tablename AS table_name,
            indexdef AS index_definition
     FROM pg_indexes
     WHERE schemaname = 'public'`
  );

  validateIndex(indexResult.rows, INDEX_002);
}

function validateMigration003Index(indexRows) {
  const name = "idx_admin_login_rate_limits_expires_at";
  const table = "admin_login_rate_limits";
  const index = indexRows.find((row) => row.index_name === name);

  if (!index || index.table_name !== table) {
    fail(`${table} index ${name} is missing or belongs to the wrong table.`);
  }

  if (
    index.is_unique !== false ||
    index.is_valid !== true ||
    index.is_ready !== true ||
    index.is_not_partial !== true ||
    index.has_no_included_columns !== true ||
    !sameArray(index.columns, ["expires_at"])
  ) {
    fail(
      `${table} index ${name} has incorrect columns or index properties.`
    );
  }
}

async function validateMigration003(connection, tableNames) {
  const table = "admin_login_rate_limits";

  if (!tableNames.has(table)) {
    fail(`public.${table} table is missing.`);
  }

  const columns = await getColumns(connection, table);
  validateColumnRows(table, columns, TABLES_003[table]);

  const constraintResult = await connection.query(
    `SELECT tbl.relname AS table_name,
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            COALESCE(
              array_agg(att.attname::text ORDER BY key_column.ordinality)
                FILTER (WHERE key_column.attnum IS NOT NULL),
              ARRAY[]::text[]
            ) AS columns,
            ref_tbl.relname AS referenced_table,
            COALESCE(
              array_agg(ref_att.attname::text ORDER BY key_column.ordinality)
                FILTER (WHERE ref_att.attname IS NOT NULL),
              ARRAY[]::text[]
            ) AS referenced_columns,
            con.confdeltype AS delete_action,
            pg_get_constraintdef(con.oid, true) AS definition
     FROM pg_constraint con
     JOIN pg_class tbl ON tbl.oid = con.conrelid
     JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
     LEFT JOIN LATERAL unnest(con.conkey) WITH ORDINALITY
       AS key_column(attnum, ordinality) ON TRUE
     LEFT JOIN pg_attribute att
       ON att.attrelid = tbl.oid AND att.attnum = key_column.attnum
     LEFT JOIN pg_class ref_tbl ON ref_tbl.oid = con.confrelid
     LEFT JOIN LATERAL unnest(con.confkey) WITH ORDINALITY
       AS ref_key(attnum, ordinality)
       ON ref_key.ordinality = key_column.ordinality
     LEFT JOIN pg_attribute ref_att
       ON ref_att.attrelid = ref_tbl.oid AND ref_att.attnum = ref_key.attnum
     WHERE ns.nspname = 'public' AND tbl.relname = $1
     GROUP BY tbl.relname, con.oid, ref_tbl.relname`,
    [table]
  );

  const constraints = constraintResult.rows;

  validatePrimaryKeys(constraints, [table]);
  validateCheckConstraints(constraints, CHECKS_003);

  const unique = constraints.find(
    (row) =>
      row.table_name === UNIQUE_003[0] &&
      row.constraint_name === UNIQUE_003[1] &&
      row.constraint_type === "u"
  );

  if (!unique || !sameArray(unique.columns, UNIQUE_003[2])) {
    fail(`${table} unique constraint ${UNIQUE_003[1]} is missing or incorrect.`);
  }

  const indexResult = await connection.query(
    `SELECT idx.relname AS index_name,
            tbl.relname AS table_name,
            i.indisunique AS is_unique,
            i.indisvalid AS is_valid,
            i.indisready AS is_ready,
            (i.indpred IS NULL) AS is_not_partial,
            (i.indnatts = i.indnkeyatts) AS has_no_included_columns,
            COALESCE(
              array_agg(att.attname::text ORDER BY key_column.ordinality)
                FILTER (
                  WHERE key_column.attnum > 0
                    AND att.attname IS NOT NULL
                ),
              ARRAY[]::text[]
            ) AS columns
     FROM pg_index i
     JOIN pg_class idx ON idx.oid = i.indexrelid
     JOIN pg_class tbl ON tbl.oid = i.indrelid
     JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
     LEFT JOIN LATERAL unnest(i.indkey) WITH ORDINALITY
       AS key_column(attnum, ordinality)
       ON key_column.ordinality <= i.indnkeyatts
     LEFT JOIN pg_attribute att
       ON att.attrelid = tbl.oid AND att.attnum = key_column.attnum
     WHERE ns.nspname = 'public'
       AND idx.relname = $1
       AND tbl.relname = $2
     GROUP BY idx.relname, tbl.relname, i.indexrelid,
              i.indisunique, i.indisvalid, i.indisready,
              (i.indpred IS NULL),
              (i.indnatts = i.indnkeyatts)`,
    ["idx_admin_login_rate_limits_expires_at", table]
  );

  validateMigration003Index(indexResult.rows);
}

async function validateMigrationIntegrity(connection, appliedVersions) {
  if (!connection || typeof connection.query !== "function") {
    throw new TypeError("A database connection with a query method is required.");
  }

  validateAppliedHistory(appliedVersions);

  if (appliedVersions.length === 0) {
    return true;
  }

  const tableResult = await connection.query(
    `SELECT tablename
     FROM pg_tables
     WHERE schemaname = 'public'
     ORDER BY tablename`
  );

  const tableNames = new Set(tableResult.rows.map((row) => row.tablename));

  if (appliedVersions.includes(MIGRATION_001)) {
    await validateMigration001(connection, tableNames);
  }

  if (appliedVersions.includes(MIGRATION_002)) {
    await validateMigration002(connection, tableNames);
  }

  if (appliedVersions.includes(MIGRATION_003)) {
    await validateMigration003(connection, tableNames);
  }
  return true;
}

module.exports = { validateMigrationIntegrity };
