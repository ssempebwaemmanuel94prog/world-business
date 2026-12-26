"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  validateAppUrl,
  isSameOriginRequest
} = require("../scripts/admin-origin");

const APP_URL = "https://world-business.onrender.com";

test("validateAppUrl accepts the approved HTTPS application URL", () => {
  assert.equal(validateAppUrl(APP_URL), APP_URL);
});

test("validateAppUrl rejects missing and malformed URLs", () => {
  for (const value of [undefined, null, "", " ", "not-a-url"]) {
    assert.throws(() => validateAppUrl(value), /APP_URL/);
  }
});

test("validateAppUrl rejects insecure HTTP", () => {
  assert.throws(
    () => validateAppUrl("http://world-business.onrender.com"),
    /APP_URL/
  );
});

test("validateAppUrl rejects credentials", () => {
  assert.throws(
    () => validateAppUrl("https://user:password@example.com"),
    /APP_URL/
  );
});

test("validateAppUrl rejects paths, queries, fragments, and empty markers", () => {
  for (const value of [
    "https://example.com/admin",
    "https://example.com?next=/admin",
    "https://example.com#admin",
    "https://example.com?",
    "https://example.com#"
  ]) {
    assert.throws(() => validateAppUrl(value), /APP_URL/);
  }
});

test("isSameOriginRequest accepts the exact configured origin", () => {
  assert.equal(
    isSameOriginRequest({ headers: { origin: APP_URL } }, APP_URL),
    true
  );
});

test("isSameOriginRequest rejects missing and invalid Origin headers", () => {
  for (const origin of [undefined, null, "", "null", "not-a-url"]) {
    assert.equal(
      isSameOriginRequest({ headers: { origin } }, APP_URL),
      false
    );
  }
});

test("isSameOriginRequest rejects a different origin", () => {
  assert.equal(
    isSameOriginRequest(
      { headers: { origin: "https://attacker.example" } },
      APP_URL
    ),
    false
  );
});

test("isSameOriginRequest rejects HTTP and origin values with paths or queries", () => {
  for (const origin of [
    "http://world-business.onrender.com",
    "https://world-business.onrender.com/admin",
    "https://world-business.onrender.com?next=admin",
    "https://user@world-business.onrender.com"
  ]) {
    assert.equal(
      isSameOriginRequest({ headers: { origin } }, APP_URL),
      false
    );
  }
});

test("isSameOriginRequest rejects an invalid configured application URL", () => {
  assert.equal(
    isSameOriginRequest(
      { headers: { origin: APP_URL } },
      "http://world-business.onrender.com"
    ),
    false
  );
});

test("isSameOriginRequest safely rejects a missing request", () => {
  assert.equal(isSameOriginRequest(undefined, APP_URL), false);
});
