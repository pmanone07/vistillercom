// Felles oppsett for kjøp i appene (RevenueCat). Trygt å bruke i nettleseren:
// de offentlige SDK-nøklene er laget for å ligge i appen.

/** Tilgangen («entitlement») i RevenueCat som gir medlemskap. */
export const STORE_ENTITLEMENT = "premium";

/** Årsabonnementet i App Store Connect. */
export const APPLE_PRODUCT_ID = "com.vistillercom.app.annual";

/** Offentlige SDK-nøkler fra RevenueCat (Project settings → API keys). */
export const storePublicKeys = {
  ios: process.env.NEXT_PUBLIC_REVENUECAT_APPLE_KEY ?? "",
  android: process.env.NEXT_PUBLIC_REVENUECAT_GOOGLE_KEY ?? "",
};

/** Der kunden sier opp eller endrer abonnementet, hvis RevenueCat ikke gir en egen lenke. */
export const STORE_MANAGE_URLS = {
  ios: "https://apps.apple.com/account/subscriptions",
  android: "https://play.google.com/store/account/subscriptions?package=com.vistillercom.app",
};

/**
 * Er kjøp i appene slått på (minst én RevenueCat-nøkkel satt)? Styrer om
 * vilkår, personvern og slett-konto beskriver kjøp i appen og RevenueCat.
 */
export const appPurchasesEnabled = Boolean(storePublicKeys.ios || storePublicKeys.android);
