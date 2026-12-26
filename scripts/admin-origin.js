"use strict";

function validateAppUrl(appUrl) {
  if (
    typeof appUrl !== "string" ||
    appUrl.length === 0 ||
    appUrl !== appUrl.trim() ||
    appUrl.includes("?") ||
    appUrl.includes("#")
  ) {
    throw new Error("APP_URL is missing or invalid.");
  }

  let url;

  try {
    url = new URL(appUrl);
  } catch {
    throw new Error("APP_URL is missing or invalid.");
  }

  if (
    url.protocol !== "https:" ||
    !url.hostname ||
    url.username !== "" ||
    url.password !== "" ||
    url.pathname !== "/" ||
    url.search !== "" ||
    url.hash !== "" ||
    url.origin === "null"
  ) {
    throw new Error("APP_URL is missing or invalid.");
  }

  return url.origin;
}

function isSameOriginRequest(req, appUrl) {
  let expectedOrigin;

  try {
    expectedOrigin = validateAppUrl(appUrl);
  } catch {
    return false;
  }

  const suppliedOrigin = req?.headers?.origin;

  if (
    typeof suppliedOrigin !== "string" ||
    suppliedOrigin.length === 0
  ) {
    return false;
  }

  try {
    const parsedOrigin = new URL(suppliedOrigin);

    return (
      parsedOrigin.origin === suppliedOrigin &&
      parsedOrigin.origin === expectedOrigin &&
      parsedOrigin.protocol === "https:" &&
      parsedOrigin.username === "" &&
      parsedOrigin.password === "" &&
      parsedOrigin.pathname === "/" &&
      parsedOrigin.search === "" &&
      parsedOrigin.hash === ""
    );
  } catch {
    return false;
  }
}

module.exports = {
  validateAppUrl,
  isSameOriginRequest
};
