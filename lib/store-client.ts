// Kjøp i iOS-/Android-appen via RevenueCat. Brukes bare i nettleseren.
//
// Appen er et skall rundt vistiller.com, så denne koden kjører som vanlig
// nettside, og snakker med RevenueCat-tillegget i appen via Capacitor.
// Tillegget lastes bare inn i appen, aldri på nettsiden.

import { useSyncExternalStore } from "react";
import { Capacitor } from "@capacitor/core";
import type { PurchasesPackage, PurchasesPlugin } from "@revenuecat/purchases-capacitor";
import type { NativePlatform } from "@/lib/platform";
import { STORE_ENTITLEMENT, STORE_MANAGE_URLS, storePublicKeys } from "@/lib/store-config";

/** Kjører vi i appen, og har appen RevenueCat-tillegget (eldre versjoner mangler det)? */
export function nativeStoreStatus(): { platform: NativePlatform | null; pluginAvailable: boolean } {
  if (!Capacitor.isNativePlatform()) return { platform: null, pluginAvailable: false };
  const platform = Capacitor.getPlatform() === "android" ? "android" : "ios";
  return { platform, pluginAvailable: Capacitor.isPluginAvailable("Purchases") };
}

type StoreStatus = ReturnType<typeof nativeStoreStatus>;
let clientStatus: StoreStatus | null = null;
const subscribe = () => () => {};

/**
 * nativeStoreStatus() som hook: på serveren (og første tegning) null, deretter
 * svaret fra appen. Hindrer at serveren og nettleseren tegner forskjellig.
 */
export function useNativeStoreStatus(): StoreStatus | null {
  return useSyncExternalStore(
    subscribe,
    () => (clientStatus ??= nativeStoreStatus()),
    () => null,
  );
}

let purchases: Promise<PurchasesPlugin> | null = null;
let currentUser: string | null = null;
let queue: Promise<unknown> = Promise.resolve();

async function load(platform: NativePlatform, orgId: string) {
  purchases ??= (async () => {
    const apiKey = storePublicKeys[platform];
    if (!apiKey) throw new Error("RevenueCat-nøkkelen mangler");
    const { Purchases } = await import("@revenuecat/purchases-capacitor");
    await Purchases.configure({ apiKey, appUserID: orgId });
    currentUser = orgId;
    return Purchases;
  })().catch((err) => {
    purchases = null;
    throw err;
  });
  const plugin = await purchases;
  // Organisasjonens id er kunde-id i RevenueCat, så kjøpet hører til organisasjonen.
  if (currentUser !== orgId) {
    await plugin.logIn({ appUserID: orgId });
    currentUser = orgId;
  }
  return plugin;
}

/** Kjører `fn` for én organisasjon om gangen (flere organisasjoner kan vises samtidig). */
export function withStore<T>(platform: NativePlatform, orgId: string, fn: (p: PurchasesPlugin) => Promise<T>): Promise<T> {
  const run = queue.then(async () => fn(await load(platform, orgId)));
  queue = run.catch(() => undefined);
  return run;
}

/** Avviser hvis `promise` ikke er ferdig innen `ms` (App Store kan bli hengende). */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/** Årspakken i RevenueCat-tilbudet («offering») som er satt som Current. */
export async function getAnnualPackage(platform: NativePlatform, orgId: string): Promise<PurchasesPackage | null> {
  const offerings = await withTimeout(
    withStore(platform, orgId, (p) => p.getOfferings()),
    20_000,
  );
  const current = offerings.current;
  return current?.annual ?? current?.availablePackages[0] ?? null;
}

export async function purchase(platform: NativePlatform, orgId: string, aPackage: PurchasesPackage) {
  const result = await withStore(platform, orgId, (p) => p.purchasePackage({ aPackage }));
  return Boolean(result.customerInfo.entitlements.active[STORE_ENTITLEMENT]);
}

export async function restore(platform: NativePlatform, orgId: string) {
  const { customerInfo } = await withStore(platform, orgId, (p) => p.restorePurchases());
  return Boolean(customerInfo.entitlements.active[STORE_ENTITLEMENT]);
}

/** Lenken til abonnementet i App Store / Google Play. */
export async function manageUrl(platform: NativePlatform, orgId: string) {
  try {
    const { customerInfo } = await withStore(platform, orgId, (p) => p.getCustomerInfo());
    return customerInfo.managementURL ?? STORE_MANAGE_URLS[platform];
  } catch {
    return STORE_MANAGE_URLS[platform];
  }
}

/** Avbrøt brukeren selv kjøpet (ikke en feil)? */
export function userCancelled(err: unknown) {
  const e = err as { code?: string | number; userCancelled?: boolean; data?: { userCancelled?: boolean } } | null;
  return e?.code === "1" || e?.code === 1 || e?.userCancelled === true || e?.data?.userCancelled === true;
}
