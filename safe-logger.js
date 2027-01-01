"use strict";

const SAFE_EVENTS = Object.freeze({
  databaseReady: Object.freeze({
    level: "log",
    message: "Neon PostgreSQL businesses table is ready.",
  }),
  apiRequestFailed: Object.freeze({
    level: "error",
    message: "API request failed.",
  }),
  startupFailed: Object.freeze({
    level: "error",
    message: "Server startup failed.",
  }),
  adminLoginLimiterRollbackFailed: Object.freeze({
    level: "error",
    message: "Administrator login limiter rollback failed.",
  }),
  adminLoginLimiterReleaseFailed: Object.freeze({
    level: "error",
    message: "Administrator login limiter client release failed.",
  }),
  adminAuthorizationFailed: Object.freeze({
    level: "error",
    message: "Administrator authorization failed.",
  }),
  publicBusinessRetrievalFailed: Object.freeze({
    level: "error",
    message: "Public business retrieval failed.",
  }),
  businessRegistrationFailed: Object.freeze({
    level: "error",
    message: "Business registration failed.",
  }),
  pendingBusinessRetrievalFailed: Object.freeze({
    level: "error",
    message: "Pending business retrieval failed.",
  }),
  businessReviewDecisionFailed: Object.freeze({
    level: "error",
    message: "Business review decision failed.",
  }),
  adminLoginLimiterFailed: Object.freeze({
    level: "error",
    message: "Administrator login limiter operation failed.",
  }),
  sessionRegenerationFailed: Object.freeze({
    level: "error",
    message: "Administrator session regeneration failed.",
  }),
  sessionSaveFailed: Object.freeze({
    level: "error",
    message: "Administrator session save failed.",
  }),
  loginCounterResetFailed: Object.freeze({
    level: "error",
    message: "Administrator login counter reset failed.",
  }),
  adminLoginFailed: Object.freeze({
    level: "error",
    message: "Administrator login failed.",
  }),
  adminLogoutFailed: Object.freeze({
    level: "error",
    message: "Administrator logout failed.",
  }),
});

function logSafeEvent(logger, eventName) {
  if (!Object.hasOwn(SAFE_EVENTS, eventName)) {
    throw new TypeError("Unknown safe logging event.");
  }

  const event = SAFE_EVENTS[eventName];

  if (!event) {
    throw new TypeError("Unknown safe logging event.");
  }

  if (!logger || typeof logger[event.level] !== "function") {
    return false;
  }

  logger[event.level](event.message);
  return true;
}

function logSafePoolError(logger, error) {
  if (!logger || typeof logger.error !== "function") {
    return false;
  }

  const candidateCode = error && error.code;
  const code =
    typeof candidateCode === "string" &&
    /^[A-Za-z0-9_-]{1,32}$/.test(candidateCode)
      ? candidateCode
      : "unknown";

  logger.error(`PostgreSQL application pool error (code: ${code}).`);
  return true;
}

module.exports = {
  logSafeEvent,
  logSafePoolError,
};
