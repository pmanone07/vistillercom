"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ExternalLink, Loader2, RotateCcw, TriangleAlert } from "lucide-react";
import type { PurchasesPackage } from "@revenuecat/purchases-capacitor";
import { Button } from "@/components/ui/button";
import { useLang, useT } from "@/components/i18n-provider";
import { PATHS } from "@/lib/i18n";
import type { NativePlatform } from "@/lib/platform";
import {
  getAnnualPackage,
  manageUrl,
  purchase,
  restore,
  useNativeStoreStatus,
  userCancelled,
} from "@/lib/store-client";
import { prepareStorePurchase, syncStorePurchase } from "./actions";

/** Appen mangler RevenueCat-tillegget (eldre versjon) eller kjøp er ikke satt opp. */
export function StoreUnavailable({ reason }: { reason: "update" | "unavailable" }) {
  const t = useT().store;
  return (
    <p className="flex gap-2 rounded-2xl bg-amber-50 p-4 text-sm text-amber-950 ring-1 ring-amber-200">
      <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
      {reason === "update" ? t.updateApp : t.unavailable}
    </p>
  );
}

/** Lenker til vilkår og personvern – Apple og Google krever dem på betalingssiden. */
function LegalLinks() {
  const lang = useLang();
  const t = useT().store;
  return (
    <p className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
      <Link href={PATHS[lang].terms} className="underline underline-offset-2">
        {t.terms}
      </Link>
      <Link href={PATHS[lang].privacy} className="underline underline-offset-2">
        {t.privacy}
      </Link>
    </p>
  );
}

/** Kjøp av årsmedlemskap i App Store / Google Play, med pris fra butikken. */
export function StorePaywall({ organizationId, platform }: { organizationId: string; platform: NativePlatform }) {
  const router = useRouter();
  const t = useT().store;
  const included = useT().pricing.included;
  const store = t.storeName(platform);
  const native = useNativeStoreStatus();
  const [pkg, setPkg] = useState<PurchasesPackage | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [detail, setDetail] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pending, startTransition] = useTransition();
  const pluginAvailable = native?.pluginAvailable ?? false;

  useEffect(() => {
    if (!pluginAvailable) return;
    let alive = true;
    getAnnualPackage(platform, organizationId)
      .then((found) => {
        if (!alive) return;
        setPkg(found);
        setState(found ? "ready" : "unavailable");
        setDetail(found ? null : "no-package");
      })
      .catch((err) => {
        console.error("[vistiller] offerings", err);
        if (!alive) return;
        setState("unavailable");
        // Kort feilkode fra RevenueCat/App Store, så det er mulig å feilsøke fra skjermbilde.
        const e = err as { code?: string | number; message?: string } | null;
        setDetail([e?.code, e?.message].filter(Boolean).join(" – ").slice(0, 200) || "unknown");
      });
    return () => {
      alive = false;
    };
  }, [platform, organizationId, pluginAvailable, attempt]);

  function retry() {
    setState("loading");
    setDetail(null);
    setAttempt((n) => n + 1);
  }

  async function confirm(kind: "purchase" | "restore") {
    const result = await syncStorePurchase(organizationId);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    if (result.data.skipped) toast.warning(t.skipped(store));
    else if (result.data.active) toast.success(kind === "purchase" ? t.purchased : t.restored);
    else if (kind === "restore") toast.info(t.restoreNone(store));
    else toast.info(t.syncPending);
    router.refresh();
  }

  function buy() {
    if (!pkg) return;
    startTransition(async () => {
      const ready = await prepareStorePurchase(organizationId);
      if (!ready.ok) {
        toast.error(ready.error);
        router.refresh();
        return;
      }
      try {
        await purchase(platform, organizationId, pkg);
      } catch (err) {
        if (!userCancelled(err)) toast.error(t.errPurchase);
        return;
      }
      await confirm("purchase");
    });
  }

  function restorePurchases() {
    startTransition(async () => {
      try {
        await restore(platform, organizationId);
      } catch (err) {
        console.error("[vistiller] restore", err);
        toast.error(t.unavailable);
        return;
      }
      await confirm("restore");
    });
  }

  // native === null: første tegning, før vi vet om tillegget finnes.
  if (native && !pluginAvailable) return <StoreUnavailable reason="update" />;
  if (state === "unavailable") {
    return (
      <div className="space-y-3">
        <StoreUnavailable reason="unavailable" />
        {detail && <p className="text-xs break-words text-muted-foreground">{detail}</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={retry} className="h-11">
            <RotateCcw /> {t.retry}
          </Button>
          <Button variant="ghost" onClick={restorePurchases} disabled={pending} className="h-11">
            {pending && <Loader2 className="animate-spin" />}
            {t.restore}
          </Button>
        </div>
        <LegalLinks />
      </div>
    );
  }

  const product = pkg?.product;
  return (
    <section className="rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6" aria-labelledby="store-title">
      <h2 id="store-title" className="text-lg font-bold">
        {t.product}
      </h2>
      <p className="mt-3 flex min-h-10 flex-wrap items-baseline gap-x-2">
        {product ? (
          <>
            <span className="text-4xl font-extrabold tracking-tight tabular-nums">{product.priceString}</span>
            <span className="text-base font-medium text-muted-foreground">{t.perYear}</span>
          </>
        ) : (
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden /> {t.loading}
          </span>
        )}
      </p>
      <p className="mt-1 text-sm font-medium">{t.duration}</p>
      <p className="mt-1 text-xs text-muted-foreground">{t.localPrice}</p>

      <ul className="mt-4 space-y-2 text-sm">
        {included.map((line) => (
          <li key={line} className="flex gap-2">
            <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <span>{line}</span>
          </li>
        ))}
      </ul>

      <div className="mt-5 space-y-2">
        <Button onClick={buy} disabled={!product || pending} className="h-12 w-full text-base">
          {pending && <Loader2 className="animate-spin" />}
          {product ? t.buy(product.priceString) : t.loading}
        </Button>
        <Button variant="outline" onClick={restorePurchases} disabled={pending} className="h-11 w-full">
          <RotateCcw /> {t.restore}
        </Button>
      </div>

      <div className="mt-5 space-y-2 border-t pt-4 text-xs text-muted-foreground">
        <p>{t.renewal(platform)}</p>
        <p>{t.oneOrg}</p>
        <LegalLinks />
      </div>
    </section>
  );
}

/** «Administrer abonnement» for et medlemskap kjøpt i App Store / Google Play. */
export function StoreManage({
  organizationId,
  platform,
  source,
}: {
  organizationId: string;
  /** Plattformen appen kjører på, eller null på nettsiden. */
  platform: NativePlatform | null;
  source: "app_store" | "play_store";
}) {
  const t = useT().store;
  const [pending, startTransition] = useTransition();
  const native = useNativeStoreStatus();
  const sourcePlatform: NativePlatform = source === "app_store" ? "ios" : "android";
  const store = t.storeName(sourcePlatform);

  // Bare i appen fra samme butikk kan vi åpne abonnementet direkte.
  if (platform !== sourcePlatform || !native?.pluginAvailable) {
    return <p className="text-sm text-muted-foreground">{t.managedInStore(store)}</p>;
  }

  function open() {
    startTransition(async () => {
      window.location.assign(await manageUrl(sourcePlatform, organizationId));
    });
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={open} disabled={pending} className="h-11">
          {pending ? <Loader2 className="animate-spin" /> : <ExternalLink />}
          {t.manage}
        </Button>
        <RestoreButton organizationId={organizationId} platform={sourcePlatform} />
      </div>
      <p className="text-xs text-muted-foreground">{t.manageHint(store)}</p>
      <LegalLinks />
    </div>
  );
}

function RestoreButton({ organizationId, platform }: { organizationId: string; platform: NativePlatform }) {
  const router = useRouter();
  const t = useT().store;
  const [pending, startTransition] = useTransition();
  function run() {
    startTransition(async () => {
      try {
        await restore(platform, organizationId);
      } catch {
        toast.error(t.unavailable);
        return;
      }
      const result = await syncStorePurchase(organizationId);
      if (!result.ok) toast.error(result.error);
      else toast.success(result.data.active ? t.restored : t.restoreNone(t.storeName(platform)));
      router.refresh();
    });
  }
  return (
    <Button variant="ghost" onClick={run} disabled={pending} className="h-11">
      {pending ? <Loader2 className="animate-spin" /> : <RotateCcw />}
      {t.restore}
    </Button>
  );
}
