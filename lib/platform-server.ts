import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { nativePlatformFromUserAgent, type NativePlatform } from "@/lib/platform";

/** Kommer forespørselen fra iOS- eller Android-appen? Leser user agent, så siden blir dynamisk. */
export const getNativePlatform = cache(async (): Promise<NativePlatform | null> => {
  return nativePlatformFromUserAgent((await headers()).get("user-agent"));
});
