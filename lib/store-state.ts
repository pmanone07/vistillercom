// Oversetter en kunde fra RevenueCat sitt REST-API (GET /v1/subscribers/{id})
// til medlemskapsfeltene. Ren funksjon uten avhengigheter, så den kan testes
// alene (supabase/tests/store-state.test.mjs).

const STORE_ENTITLEMENT = "premium"; // samme som i lib/store-config.ts

export interface RcEntitlement {
  expires_date: string | null;
  grace_period_expires_date?: string | null;
  product_identifier: string;
}
export interface RcSubscription {
  expires_date: string | null;
  grace_period_expires_date?: string | null;
  billing_issues_detected_at?: string | null;
  unsubscribe_detected_at?: string | null;
  refunded_at?: string | null;
  store: string;
  is_sandbox: boolean;
}
export interface RcSubscriber {
  entitlements: Record<string, RcEntitlement>;
  subscriptions: Record<string, RcSubscription>;
}

export interface StoreState {
  source: "app_store" | "play_store";
  status: "active" | "past_due" | "canceled";
  accessUntil: string;
  cancelAtPeriodEnd: boolean;
  productId: string;
  environment: "SANDBOX" | "PRODUCTION";
}

const time = (v: string | null | undefined) => (v ? new Date(v).getTime() : 0);

/**
 * Oversetter RevenueCat-kunden til samme felt som Stripe bruker
 * (active / past_due / canceled + access_until), så resten av appen er lik.
 * null = organisasjonen har aldri hatt premium i App Store / Google Play.
 */
export function storeStateFrom(subscriber: RcSubscriber, now: number): StoreState | null {
  const entitlement = subscriber.entitlements?.[STORE_ENTITLEMENT];
  if (!entitlement) return null;
  const sub = subscriber.subscriptions?.[entitlement.product_identifier];
  const store = sub?.store?.toLowerCase();
  if (store !== "app_store" && store !== "play_store") return null;

  // Refundert: tilgangen stopper da refusjonen ble gitt.
  const refundedAt = time(sub?.refunded_at);
  const expires = Math.max(
    time(entitlement.expires_date),
    time(entitlement.grace_period_expires_date),
    time(sub?.grace_period_expires_date),
  );
  const accessUntil = refundedAt ? Math.min(refundedAt, expires || refundedAt) : expires;
  const live = accessUntil > now;

  return {
    source: store,
    status: !live ? "canceled" : sub?.billing_issues_detected_at ? "past_due" : "active",
    accessUntil: new Date(accessUntil || now).toISOString(),
    cancelAtPeriodEnd: Boolean(sub?.unsubscribe_detected_at) || Boolean(refundedAt),
    productId: entitlement.product_identifier,
    environment: sub?.is_sandbox ? "SANDBOX" : "PRODUCTION",
  };
}

