import { isOrgId, isStoreWebhookConfigured, syncStoreMembership, webhookAuthorized } from "@/lib/store-billing";

// RevenueCat kaller denne når noe skjer med et kjøp i App Store / Google Play:
// nytt kjøp, fornyelse, oppsigelse, utløp, betalingsproblem, refusjon,
// overføring. Authorization-headeren må være lik REVENUECAT_WEBHOOK_AUTH.
//
// Innholdet i hendelsen brukes bare til å finne hvilke organisasjoner det
// gjelder. Selve statusen hentes fra RevenueCat sitt API (syncStoreMembership),
// så en forfalsket eller gammel hendelse kan ikke gi tilgang. Sandkasse-kjøp
// (Apple sin gjennomgang og TestFlight) behandles på samme måte.

interface RevenueCatEvent {
  type?: string;
  app_user_id?: string;
  original_app_user_id?: string;
  aliases?: string[];
  transferred_from?: string[];
  transferred_to?: string[];
}

export async function POST(request: Request) {
  if (!isStoreWebhookConfigured) return new Response("Kjøp i appene er ikke satt opp", { status: 503 });
  if (!webhookAuthorized(request.headers.get("authorization"))) {
    return new Response("Ugyldig autorisasjon", { status: 401 });
  }

  let event: RevenueCatEvent;
  try {
    event = ((await request.json()) as { event?: RevenueCatEvent }).event ?? {};
  } catch {
    return new Response("Ugyldig JSON", { status: 400 });
  }
  if (event.type === "TEST") return Response.json({ received: true });

  // Alle organisasjoner hendelsen kan gjelde. Ved overføring (TRANSFER) både
  // den som mistet og den som fikk kjøpet.
  const orgIds = new Set(
    [
      event.app_user_id,
      event.original_app_user_id,
      ...(event.aliases ?? []),
      ...(event.transferred_from ?? []),
      ...(event.transferred_to ?? []),
    ].filter(isOrgId),
  );

  try {
    for (const orgId of orgIds) await syncStoreMembership(orgId);
  } catch (err) {
    // Annet enn 200 får RevenueCat til å prøve igjen senere.
    console.error("[vistiller] revenuecat webhook", event.type, err instanceof Error ? err.message : err);
    return new Response("Kunne ikke behandle hendelsen", { status: 500 });
  }
  return Response.json({ received: true });
}
