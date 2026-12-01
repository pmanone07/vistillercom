import "server-only";
import { isWebPaywallEnabled } from "@/lib/billing";
import { getNativePlatform } from "@/lib/platform-server";
import { storeBillingEnabledFor } from "@/lib/store-billing";

/**
 * Kreves aktivt medlemskap for å opprette og administrere arrangementer i
 * denne forespørselen?
 *  - Nettsiden: når Stripe er satt opp og PAYWALL_PAUSED er false.
 *  - iOS-/Android-appen: når kjøp i appen (RevenueCat) er satt opp for den
 *    plattformen. Mangler f.eks. Google-nøkkelen, er Android-appen fortsatt åpen.
 * Deltakere (/e, /b) berøres aldri: påmelding er alltid gratis og uten konto.
 */
export async function paywallActive(): Promise<boolean> {
  if (isWebPaywallEnabled) return true;
  return storeBillingEnabledFor(await getNativePlatform());
}
