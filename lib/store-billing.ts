import "server-only";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient, isAdminConfigured } from "@/lib/billing";
import { storePublicKeys } from "@/lib/store-config";
import { storeStateFrom, type RcSubscriber } from "@/lib/store-state";

// Medlemskap kjøpt i App Store / Google Play, via RevenueCat.
//
// Organisasjonens id er kunde-id (app user id) i RevenueCat. Serveren stoler
// aldri på det appen eller en webhook sier: den henter alltid kunden fra
// RevenueCat sitt REST-API med den hemmelige nøkkelen, og lagrer det.

// Hemmelige nøkler. Leses bare her, på serveren.
const secretKey = process.env.REVENUECAT_SECRET_KEY ?? "";
const webhookAuth = process.env.REVENUECAT_WEBHOOK_AUTH ?? "";

const API = "https://api.revenuecat.com/v1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Kjøp i appene er satt opp (RevenueCat-nøkler og Supabase sin servernøkkel). */
export const isStoreBillingEnabled = Boolean(
  secretKey && isAdminConfigured && (storePublicKeys.ios || storePublicKeys.android),
);
/** Kjøp i appen er satt opp for denne plattformen (nøkkelen for iOS eller Android finnes). */
export function storeBillingEnabledFor(platform: "ios" | "android" | null) {
  return Boolean(platform && secretKey && isAdminConfigured && storePublicKeys[platform]);
}

export const isStoreWebhookConfigured = Boolean(isStoreBillingEnabled && webhookAuth);

export const isOrgId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

/** Sammenligner Authorization-headeren fra RevenueCat med REVENUECAT_WEBHOOK_AUTH, i konstant tid. */
export function webhookAuthorized(header: string | null) {
  if (!webhookAuth || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(webhookAuth);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function rc(path: string, init?: RequestInit) {
  return fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${secretKey}`, "Content-Type": "application/json", ...init?.headers },
    cache: "no-store",
  });
}

async function fetchSubscriber(orgId: string): Promise<RcSubscriber> {
  const res = await rc(`/subscribers/${encodeURIComponent(orgId)}`);
  if (!res.ok) throw new Error(`RevenueCat ${res.status}`);
  const body = (await res.json()) as { subscriber: RcSubscriber };
  return body.subscriber;
}

export type SyncResult = "updated" | "skipped" | "none" | "missing";

/**
 * Henter organisasjonens kjøp fra RevenueCat og lagrer det.
 *  - "updated": lagret
 *  - "skipped": organisasjonen har et løpende Stripe-medlemskap, som beholdes
 *  - "none":    ingen kjøp i App Store / Google Play
 *  - "missing": organisasjonen finnes ikke (slettet)
 */
export async function syncStoreMembership(orgId: string): Promise<SyncResult> {
  if (!isStoreBillingEnabled) throw new Error("RevenueCat er ikke satt opp");
  const admin = createAdminClient();
  const { data: org, error } = await admin
    .from("organizations")
    .select("id, membership_source, access_until")
    .eq("id", orgId)
    .maybeSingle();
  if (error?.code === "42703") {
    throw new Error("Migreringen 20261201000000_store_subscriptions.sql er ikke kjørt i Supabase");
  }
  if (error) throw new Error(`organizations: ${error.message}`);
  if (!org) return "missing";

  const state = storeStateFrom(await fetchSubscriber(orgId), Date.now());
  if (!state) {
    // Kjøpet er flyttet til en annen organisasjon (Gjenopprett kjøp) eller fjernet: stopp tilgangen.
    if (org.membership_source !== "app_store" && org.membership_source !== "play_store") return "none";
    const until = org.access_until && new Date(org.access_until).getTime() < Date.now() ? org.access_until : new Date().toISOString();
    const { error: rpcError } = await admin.rpc("set_org_store_membership", {
      p_org_id: orgId,
      p_source: org.membership_source,
      p_status: "canceled",
      p_access_until: until,
      p_cancel_at_period_end: true,
      p_product_id: null,
      p_environment: null,
    });
    if (rpcError) throw new Error(`set_org_store_membership: ${rpcError.message}`);
    return "updated";
  }

  const { data, error: rpcError } = await admin.rpc("set_org_store_membership", {
    p_org_id: orgId,
    p_source: state.source,
    p_status: state.status,
    p_access_until: state.accessUntil,
    p_cancel_at_period_end: state.cancelAtPeriodEnd,
    p_product_id: state.productId,
    p_environment: state.environment,
  });
  if (rpcError) throw new Error(`set_org_store_membership: ${rpcError.message}`);
  return data === "skipped" ? "skipped" : "updated";
}

/**
 * Sletter organisasjonens kunde i RevenueCat (ved sletting av kontoen).
 * Abonnementet hos Apple/Google stoppes IKKE av dette – det må kunden selv si opp der.
 */
export async function deleteStoreCustomer(orgId: string) {
  if (!secretKey) return;
  const res = await rc(`/subscribers/${encodeURIComponent(orgId)}`, { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error(`RevenueCat ${res.status}`);
}
