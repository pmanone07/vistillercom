// Tester hvordan kjøp fra RevenueCat (App Store / Google Play) blir til
// medlemskapsfelt. Kjør med: npm run test:store
import assert from "node:assert/strict";
import { storeStateFrom } from "../../lib/store-state.ts";

const NOW = Date.parse("2026-12-01T12:00:00Z");
const PRODUCT = "com.vistillercom.app.annual";
const iso = (ms) => new Date(ms).toISOString();
const DAY = 24 * 60 * 60 * 1000;

function subscriber({ expires, store = "app_store", sandbox = false, ...sub } = {}) {
  return {
    entitlements: { premium: { expires_date: iso(expires), product_identifier: PRODUCT } },
    subscriptions: { [PRODUCT]: { expires_date: iso(expires), store, is_sandbox: sandbox, ...sub } },
  };
}

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

test("aktivt kjøp i App Store", () => {
  assert.deepEqual(storeStateFrom(subscriber({ expires: NOW + 300 * DAY }), NOW), {
    source: "app_store",
    status: "active",
    accessUntil: iso(NOW + 300 * DAY),
    cancelAtPeriodEnd: false,
    productId: PRODUCT,
    environment: "PRODUCTION",
  });
});

test("sandkasse (Apple sin gjennomgang / TestFlight) gir tilgang som vanlig", () => {
  const state = storeStateFrom(subscriber({ expires: NOW + DAY, sandbox: true }), NOW);
  assert.equal(state.status, "active");
  assert.equal(state.environment, "SANDBOX");
});

test("oppsagt: tilgang ut perioden, fornyes ikke", () => {
  const state = storeStateFrom(subscriber({ expires: NOW + 30 * DAY, unsubscribe_detected_at: iso(NOW - DAY) }), NOW);
  assert.equal(state.status, "active");
  assert.equal(state.cancelAtPeriodEnd, true);
});

test("betalingsproblem i fristperioden: past_due med tilgang", () => {
  const state = storeStateFrom(
    subscriber({ expires: NOW - DAY, billing_issues_detected_at: iso(NOW - DAY), grace_period_expires_date: iso(NOW + 6 * DAY) }),
    NOW,
  );
  assert.equal(state.status, "past_due");
  assert.equal(state.accessUntil, iso(NOW + 6 * DAY));
});

test("utløpt: ingen tilgang", () => {
  const state = storeStateFrom(subscriber({ expires: NOW - DAY, unsubscribe_detected_at: iso(NOW - 40 * DAY) }), NOW);
  assert.equal(state.status, "canceled");
  assert.equal(state.accessUntil, iso(NOW - DAY));
});

test("refundert: tilgangen stopper da refusjonen ble gitt", () => {
  const state = storeStateFrom(subscriber({ expires: NOW + 200 * DAY, refunded_at: iso(NOW - 60_000) }), NOW);
  assert.equal(state.status, "canceled");
  assert.equal(state.accessUntil, iso(NOW - 60_000));
});

test("Google Play", () => {
  assert.equal(storeStateFrom(subscriber({ expires: NOW + DAY, store: "play_store" }), NOW).source, "play_store");
});

test("ingen premium, eller kjøpt et annet sted (f.eks. promotional): ingenting å lagre", () => {
  assert.equal(storeStateFrom({ entitlements: {}, subscriptions: {} }, NOW), null);
  assert.equal(storeStateFrom(subscriber({ expires: NOW + DAY, store: "promotional" }), NOW), null);
});

console.log(`\nAlle ${passed} tester for kjøp i appene besto.`);
