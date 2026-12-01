// Kjøp i iOS-/Android-appen via RevenueCat. Brukes bare i nettleseren.
//
// Appen er et skall rundt vistiller.com, så denne koden kjører som vanlig
// nettside, og snakker med RevenueCat-tillegget i appen via Capacitor.
// Tillegget lastes bare inn i appen, aldri på nettsiden.

import { useSyncExternalStore } from "react";
import { Capacitor } from "@capacitor/core";
import type { PurchasesPackage, PurchasesPlugin } from "@revenuecat/purchases-capacitor";
import type { NativePlatform } from "@/lib/platform";
import { APPLE_PRODUCT_ID, STORE_ENTITLEMENT, STORE_MANAGE_URLS, storePublicKeys } from "@/lib/store-config";

// --- MIDLERTIDIG feilsøking: sender RevenueCat sine logger til /api/app-log ---
// (vises i Vercel → Logs, søk «vistiller-applog»). Fjernes når kjøp virker.
let logBuffer: string[] = [];
let logTimer: ReturnType<typeof setTimeout> | null = null;
function diag(line: string) {
  logBuffer.push(`${new Date().toISOString().slice(11, 23)} ${line}`);
  if (logBuffer.length > 300) logBuffer = logBuffer.slice(-300);
  logTimer ??= setTimeout(flushDiag, 2000);
}
function flushDiag() {
  logTimer = null;
  const lines = logBuffer.splice(0, 100);
  if (lines.length === 0) return;
  fetch("/api/app-log", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lines }),
    keepalive: true,
  }).catch(() => undefined);
  if (logBuffer.length > 0) logTimer = setTimeout(flushDiag, 2000);
}
const describe = (err: unknown) => {
  const e = err as { code?: unknown; message?: unknown; data?: unknown } | null;
  try {
    return JSON.stringify({ code: e?.code, message: e?.message, data: e?.data }).slice(0, 500);
  } catch {
    return String(err);
  }
};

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

// VIKTIG: Capacitor-tillegg er Proxy-objekter som svarer på alle egenskaper,
// også «then». Et tillegg må derfor ALDRI returneres fra en async-funksjon eller
// legges i et Promise: da tror JavaScript at det er et promise, kaller
// tillegg.then(...) i appen, og venter for alltid. Vi lagrer det i en vanlig
// variabel, og venter bare på `ready` (som er Promise<void>).
let plugin: PurchasesPlugin | null = null;
let ready: Promise<void> | null = null;
let currentUser: string | null = null;
let queue: Promise<unknown> = Promise.resolve();

async function load(platform: NativePlatform, orgId: string): Promise<void> {
  ready ??= (async () => {
    const apiKey = storePublicKeys[platform];
    if (!apiKey) throw new Error("RevenueCat-nøkkelen mangler");
    const { Purchases, LOG_LEVEL } = await import("@revenuecat/purchases-capacitor");
    try {
      await Purchases.setLogLevel({ level: LOG_LEVEL.DEBUG });
      // iOS-tillegget sender ett objekt ({ logLevel, message }), ikke to argumenter som typene sier.
      await Purchases.setLogHandler(((first: unknown, second?: unknown) => {
        if (first && typeof first === "object") {
          const log = first as { logLevel?: unknown; message?: unknown };
          diag(`RC ${String(log.logLevel ?? "")} ${typeof log.message === "string" ? log.message : JSON.stringify(first)}`);
        } else {
          diag(`RC ${String(first)} ${String(second)}`);
        }
      }) as Parameters<typeof Purchases.setLogHandler>[0]);
    } catch (err) {
      diag(`setLogHandler feilet ${describe(err)}`);
    }
    diag(`configure start platform=${platform} key=${apiKey.slice(0, 5)}… org=${orgId.slice(0, 8)}`);
    await Purchases.configure({ apiKey, appUserID: orgId });
    diag("configure ferdig");
    plugin = Purchases;
    currentUser = orgId;
  })().catch((err) => {
    ready = null;
    throw err;
  });
  await ready;
  // Organisasjonens id er kunde-id i RevenueCat, så kjøpet hører til organisasjonen.
  if (currentUser !== orgId) {
    await plugin!.logIn({ appUserID: orgId });
    currentUser = orgId;
  }
}

/** Kjører `fn` for én organisasjon om gangen (flere organisasjoner kan vises samtidig). */
export function withStore<T>(platform: NativePlatform, orgId: string, fn: (p: PurchasesPlugin) => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    await load(platform, orgId);
    return fn(plugin!);
  });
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
  diag("getOfferings start");
  // Sjekker også produktet direkte hos App Store, uavhengig av tilbudet.
  if (platform === "ios") {
    withTimeout(
      withStore(platform, orgId, (p) => p.getProducts({ productIdentifiers: [APPLE_PRODUCT_ID] })),
      20_000,
    ).then(
      ({ products }) => diag(`getProducts: ${products.length} produkt(er) ${products.map((x) => `${x.identifier}=${x.priceString}`).join(", ")}`),
      (err) => diag(`getProducts feilet ${describe(err)}`),
    );
  }
  const offerings = await withTimeout(
    withStore(platform, orgId, (p) => p.getOfferings()),
    20_000,
  ).catch((err) => {
    diag(`getOfferings feilet ${describe(err)}`);
    throw err;
  });
  diag(
    `getOfferings ferdig: current=${offerings.current?.identifier ?? "ingen"} pakker=${
      offerings.current?.availablePackages.map((p) => `${p.identifier}:${p.product.identifier}`).join(",") ?? "-"
    }`,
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
