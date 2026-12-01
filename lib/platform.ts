// Gjenkjenner ViStiller-appene (iOS/Android). Appene legger «ViStillerApp/<plattform>»
// til nettleserens user agent (se capacitor.config.ts), så serveren vet når
// forespørselen kommer fra appen. Merket kan forfalskes, men det gir ingen
// fordel: i appen gjelder betalingsmuren, på nettsiden gjelder den ikke.

export const NATIVE_UA_MARKER = "ViStillerApp";

export type NativePlatform = "ios" | "android";

export function nativePlatformFromUserAgent(userAgent: string | null | undefined): NativePlatform | null {
  if (!userAgent?.includes(NATIVE_UA_MARKER)) return null;
  if (userAgent.includes(`${NATIVE_UA_MARKER}/android`)) return "android";
  if (userAgent.includes(`${NATIVE_UA_MARKER}/ios`)) return "ios";
  return /Android/i.test(userAgent) ? "android" : "ios";
}
