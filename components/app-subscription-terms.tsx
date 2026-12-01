import type { Lang } from "@/lib/i18n";
import { appPurchasesEnabled } from "@/lib/store-config";

const APPLE_EULA = "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/";

// Vilkårene for abonnement kjøpt i iOS-/Android-appen (App Store / Google Play).
// Vises under «Medlemskap og betaling» i brukervilkårene, på begge språk.
const TEXT = {
  nb: {
    title: "Abonnement i appen for iOS og Android",
    intro:
      "I ViStiller-appen for iOS og Android må organisasjonen ha et medlemskap for å opprette og administrere arrangementer. Medlemskapet kjøpes som et abonnement i App Store eller Google Play:",
    items: [
      "Årsabonnement (12 måneder) for én organisasjon. Prisen vises i appen før du kjøper, i din valuta og med gjeldende avgifter.",
      "Beløpet trekkes fra Apple- eller Google-kontoen din når du bekrefter kjøpet.",
      "Abonnementet fornyes automatisk hvert år til samme pris, til du sier det opp. Hos Apple må du si opp senest 24 timer før perioden slutter for å unngå neste trekk.",
      "Du sier opp og administrerer abonnementet i innstillingene for App Store eller Google Play, eller med «Administrer abonnement» under Medlemskap i appen. Tilgangen varer ut perioden du har betalt for.",
      "Refusjon behandles av Apple eller Google etter deres regler. Blir et kjøp refundert, stopper tilgangen.",
      "Medlemskapet gjelder organisasjonen du kjøper det for, og gir tilgang både i appen og på vistiller.com. «Gjenopprett kjøp» henter et tidligere kjøp på samme Apple- eller Google-konto.",
      "Har organisasjonen allerede et aktivt medlemskap, kan du ikke kjøpe et nytt.",
      "Sletter du kontoen, stopper ikke abonnementet hos Apple eller Google. Du må si det opp selv der.",
    ],
    eula: "For kjøp i App Store gjelder også Apples standard lisensavtale for apper",
  },
  en: {
    title: "Subscription in the app for iOS and Android",
    intro:
      "In the ViStiller app for iOS and Android, the organization needs a membership to create and manage events. The membership is bought as a subscription in the App Store or Google Play:",
    items: [
      "Annual subscription (12 months) for one organization. The price is shown in the app before you buy, in your currency and with applicable taxes.",
      "Payment is charged to your Apple or Google account when you confirm the purchase.",
      "The subscription renews automatically every year at the same price until you cancel it. With Apple, you must cancel at least 24 hours before the end of the period to avoid the next charge.",
      "You cancel and manage the subscription in your App Store or Google Play settings, or with “Manage subscription” under Membership in the app. Access lasts until the end of the period you have paid for.",
      "Refunds are handled by Apple or Google under their rules. If a purchase is refunded, access stops.",
      "The membership applies to the organization you buy it for, and gives access both in the app and on vistiller.com. “Restore purchases” brings back an earlier purchase on the same Apple or Google account.",
      "If the organization already has an active membership, you can't buy a new one.",
      "Deleting your account does not stop the subscription with Apple or Google. You must cancel it yourself there.",
    ],
    eula: "For purchases in the App Store, Apple's standard licence agreement for apps also applies",
  },
} as const;

export function AppSubscriptionTerms({ lang }: { lang: Lang }) {
  // Vises først når kjøp i appene er slått på (RevenueCat-nøklene er satt).
  if (!appPurchasesEnabled) return null;
  const t = TEXT[lang];
  return (
    <>
      <h3>{t.title}</h3>
      <p>{t.intro}</p>
      <ul>
        {t.items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <p>
        {t.eula}:{" "}
        <a href={APPLE_EULA} target="_blank" rel="noopener noreferrer">
          Apple Standard EULA
        </a>
        .
      </p>
    </>
  );
}
