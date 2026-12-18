import test from "node:test";
import assert from "node:assert/strict";
import {
  getMainPortalOrigin,
  getMainPortalUrl,
  isAdminDemoEnabled,
  isOperatorHostname,
  normalizeHostname,
} from "./operator-host.ts";

test("normalizeHostname strips ports, whitespace, and forwarded lists", () => {
  assert.equal(normalizeHostname("Operator.Selat.Site:443"), "operator.selat.site");
  assert.equal(
    normalizeHostname("operator.localhost:3000, proxy.internal"),
    "operator.localhost"
  );
  assert.equal(normalizeHostname(null), "");
});

test("isOperatorHostname detects production and local operator subdomains", () => {
  assert.equal(isOperatorHostname("operator.selat.site"), true);
  assert.equal(isOperatorHostname("OPERATOR.SELAT.SITE:443"), true);
  assert.equal(isOperatorHostname("operator.localhost:3000"), true);

  assert.equal(isOperatorHostname("selat.site"), false);
  assert.equal(isOperatorHostname("www.selat.site"), false);
  assert.equal(isOperatorHostname("localhost:3000"), false);
  assert.equal(isOperatorHostname("myoperator.selat.site"), false);
});

test("getMainPortalOrigin derives main portal domain from operator host", () => {
  const prevPortal = process.env.NEXT_PUBLIC_PORTAL_URL;
  delete process.env.NEXT_PUBLIC_PORTAL_URL;
  try {
    assert.equal(getMainPortalOrigin("operator.selat.site"), "https://selat.site");
    assert.equal(
      getMainPortalOrigin("operator.localhost:3000"),
      "http://localhost:3000"
    );
    assert.equal(
      getMainPortalUrl("/kampus/ui", "operator.selat.site"),
      "https://selat.site/kampus/ui"
    );
    assert.equal(
      getMainPortalUrl("kampus/ui", "operator.localhost:3000"),
      "http://localhost:3000/kampus/ui"
    );
  } finally {
    if (prevPortal !== undefined) {
      process.env.NEXT_PUBLIC_PORTAL_URL = prevPortal;
    }
  }
});

test("isAdminDemoEnabled toggles via NEXT_PUBLIC_ENABLE_ADMIN_DEMO", () => {
  const prev = process.env.NEXT_PUBLIC_ENABLE_ADMIN_DEMO;
  try {
    delete process.env.NEXT_PUBLIC_ENABLE_ADMIN_DEMO;
    assert.equal(isAdminDemoEnabled(), true);

    process.env.NEXT_PUBLIC_ENABLE_ADMIN_DEMO = "true";
    assert.equal(isAdminDemoEnabled(), true);

    process.env.NEXT_PUBLIC_ENABLE_ADMIN_DEMO = "false";
    assert.equal(isAdminDemoEnabled(), false);

    process.env.NEXT_PUBLIC_ENABLE_ADMIN_DEMO = "0";
    assert.equal(isAdminDemoEnabled(), false);
  } finally {
    if (prev === undefined) {
      delete process.env.NEXT_PUBLIC_ENABLE_ADMIN_DEMO;
    } else {
      process.env.NEXT_PUBLIC_ENABLE_ADMIN_DEMO = prev;
    }
  }
});
