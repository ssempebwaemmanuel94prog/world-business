"use strict";

const APPROVED_TARGET = Object.freeze({
  name: "worldlink-migration-test",
  hostname: "ep-twilight-thunder-b828q78q-pooler.c-14.us-east-1.aws.neon.tech",
  database: "neondb"
});

function validateMigrationTarget(options = {}) {
  const { databaseUrl, targetName, confirmTarget } = options;

  if (confirmTarget !== true) {
    return { ok: false, reason: "confirmation_required" };
  }

  if (typeof databaseUrl !== "string" || databaseUrl.trim() === "") {
    return { ok: false, reason: "database_url_missing" };
  }

  if (typeof targetName !== "string" || targetName.trim() === "") {
    return { ok: false, reason: "target_name_missing" };
  }

  if (targetName !== APPROVED_TARGET.name) {
    return { ok: false, reason: "target_not_approved" };
  }

  let url;

  try {
    url = new URL(databaseUrl);
  } catch {
    return { ok: false, reason: "database_url_invalid" };
  }

  if (databaseUrl.includes("#")) {
    return { ok: false, reason: "database_url_fragment_not_approved" };
  }

  if (!["postgres:", "postgresql:"].includes(url.protocol)) {
    return { ok: false, reason: "database_protocol_not_approved" };
  }

  if (url.username === "") {
    return { ok: false, reason: "database_username_missing" };
  }

  if (url.password === "") {
    return { ok: false, reason: "database_password_missing" };
  }

  if (url.hostname.toLowerCase() !== APPROVED_TARGET.hostname) {
    return { ok: false, reason: "database_host_not_approved" };
  }

  if (url.port !== "") {
    return { ok: false, reason: "database_port_not_approved" };
  }

  if (url.pathname.replace(/^\/+|\/+$/g, "") !== APPROVED_TARGET.database) {
    return { ok: false, reason: "database_name_not_approved" };
  }

  const allowedParameters = new Set([
    "sslmode",
    "channel_binding"
  ]);
  const seenParameters = new Set();

  for (const [parameter] of url.searchParams) {
    const normalizedParameter = parameter.toLowerCase();

    if (!allowedParameters.has(normalizedParameter)) {
      return {
        ok: false,
        reason: "database_parameter_not_approved"
      };
    }

    if (seenParameters.has(normalizedParameter)) {
      return {
        ok: false,
        reason: "database_security_parameter_duplicated"
      };
    }

    seenParameters.add(normalizedParameter);
  }

  const sslMode = url.searchParams.get("sslmode");
  const channelBinding = url.searchParams.get("channel_binding");

  if (channelBinding !== null && channelBinding !== "require") {
    return {
      ok: false,
      reason: "database_channel_binding_not_required"
    };
  }

  if (sslMode === "require") {
    if (channelBinding !== "require") {
      return { ok: false, reason: "database_channel_binding_not_required" };
    }

    // The installed pg-connection-string version treats "require"
    // as "verify-full". Normalize before passing the URL to the pool
    // so future parser versions receive the explicit secure mode.
    url.searchParams.set("sslmode", "verify-full");
  } else if (sslMode !== "verify-full") {
    return { ok: false, reason: "database_ssl_not_verified" };
  }

  return {
    ok: true,
    targetName: APPROVED_TARGET.name,
    databaseUrl: url.toString()
  };
}

module.exports = { validateMigrationTarget };
