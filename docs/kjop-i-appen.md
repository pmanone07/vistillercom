# Kjøp i appen (App Store / Google Play via RevenueCat)

Denne guiden setter opp medlemskap som abonnement i iOS- og Android-appen, slik
Apple krever (avvisning etter retningslinje 2.1(b)). Nettsiden bruker fortsatt
Stripe, og eksisterende Stripe-medlemmer beholder tilgangen.

## Slik virker det

| Hvor | Betaling | Betalingsmur |
| --- | --- | --- |
| vistiller.com | Stripe | Av mens `PAYWALL_PAUSED = true` (lib/membership.ts) |
| iOS-appen | App Store (RevenueCat) | På når RevenueCat-nøklene for iOS er satt |
| Android-appen | Google Play (RevenueCat) | På når RevenueCat-nøklene for Android er satt |

- **Appen gjenkjennes** ved at den legger `ViStillerApp/ios` eller
  `ViStillerApp/android` til user agent (capacitor.config.ts). Eldre
  app-versjoner har ikke merket, og får verken betalingsmur eller kjøp.
- **Stripe vises aldri i appen.** Det gjelder både kortbetaling og lenker dit.
- **Kjøpet hører til organisasjonen.** Organisasjonens id er kunde-id
  («App User ID») i RevenueCat, så alle administratorene i organisasjonen får
  tilgang.
- **Én kilde om gangen.** En organisasjon har ett medlemskap. Det kan komme fra
  Stripe, App Store eller Google Play (`organizations.membership_source`). Et
  løpende medlemskap fra én kilde kan ikke overskrives av en annen, og du kan
  ikke kjøpe når organisasjonen allerede har aktivt medlemskap.
- **Serveren stoler aldri på appen.** Etter kjøp, «Gjenopprett kjøp» og hver
  webhook henter serveren kunden fra RevenueCat sitt REST-API med den hemmelige
  nøkkelen, og lagrer status og utløpsdato.
- **Hendelser som håndteres:** fornyelse, oppsigelse, utløp, betalingsproblem
  (fristperiode = `past_due`), refusjon (tilgangen stopper med en gang) og
  overføring til en annen organisasjon (via «Gjenopprett kjøp»).
- **Sletting av konto** sletter kunden i RevenueCat. Abonnementet hos
  Apple/Google kan bare kunden selv si opp, og det får de beskjed om i
  slettedialogen, på /slett-konto og i vilkårene.
- **Deltakere er ikke berørt.** Påmelding (/e, /b) er alltid gratis og uten
  konto.

## Rekkefølge

1. Kjør migreringen i Supabase (punkt 1).
2. Sett opp App Store Connect, Google Play og RevenueCat (punkt 2–4).
3. Legg inn miljøvariablene i Vercel og deploy på nytt (punkt 5).
4. Bygg nye apper og send dem inn (punkt 6).

Koden er pushet, men ligger i dvale til miljøvariablene er satt. Til da er alt
som før.

---

## 1. Supabase

1. Supabase → **SQL Editor** → **New query**.
2. Lim inn hele `supabase/migrations/20261201000000_store_subscriptions.sql`
   og trykk **Run**.

Migreringen legger bare til kolonner og funksjoner, og er trygg å kjøre flere
ganger. Eksisterende medlemskap blir regnet som Stripe.

## 2. App Store Connect

1. **Avtaler:** Business → **Agreements, Tax, and Banking**: avtalen
   **Paid Apps** må være aktiv, med bank- og skatteopplysninger.
2. **In-App Purchase på App ID-en:** developer.apple.com →
   Certificates, Identifiers & Profiles → Identifiers → `com.vistillercom.app`
   → kryss av **In-App Purchase** (står vanligvis på). Har du endret noe, lag
   App Store-profilen på nytt i Codemagic.
3. **Abonnementet:** App Store Connect → appen → **Monetization →
   Subscriptions**.
   - Lag en **Subscription Group**, for eksempel «ViStiller-medlemskap».
   - Lag et abonnement:
     - Reference Name: `Årsmedlemskap`
     - **Product ID: `com.vistillercom.app.annual`**
     - Duration: **1 Year**
   - Velg pris (for eksempel nærmeste trinn til 499 kr) og land.
   - **Localization** for norsk (bokmål) og engelsk: visningsnavn og kort
     beskrivelse.
   - **Review Information:** last opp et skjermbilde av betalingssiden i appen
     (Innstillinger → Medlemskap).
   - Status skal bli **Ready to Submit**.
4. **Nøkkel for RevenueCat:** Users and Access → **Integrations →
   In-App Purchase** → **Generate In-App Purchase Key**. Last ned `.p8`-filen
   (kan bare lastes ned én gang) og noter **Key ID** og **Issuer ID**. Den
   legges inn i RevenueCat (punkt 4), ikke i Vercel.
5. **Varsler fra App Store:** App Information → **App Store Server
   Notifications**. Lim inn URL-en som RevenueCat viser (punkt 4.2) for både
   **Production** og **Sandbox**, og velg Version 2.
6. **Lenker i App Store-oppføringen (retningslinje 3.1.2):** legg inn
   personvernerklæringen (`https://vistiller.com/personvern`) under
   App Privacy → Privacy Policy URL. Legg lenken til vilkårene
   (`https://vistiller.com/vilkar`) i App Description, eller i feltet
   **License Agreement** (EULA) under App Information.
7. **Personvern:** App Privacy → legg til **Purchases → Purchase History**,
   brukt til **App Functionality**, ikke koblet til sporing.
8. **Versjonen du sender inn:** på versjonssiden, under **In-App Purchases and
   Subscriptions**, legg til `com.vistillercom.app.annual`. Det første
   abonnementet må sendes inn sammen med en app-versjon.
9. **App Review Information:**
   - Kryss av **Sign-in required** og oppgi en demokonto. Lag en **helt ny**
     ViStiller-konto med en organisasjon uten medlemskap. Ikke bruk en konto
     du selv har testet kjøp med, for da kan medlemskapet allerede være
     aktivt, og Apple ser ikke betalingssiden.
   - Skriv i **Notes**, for eksempel: «Log in with the demo account. The app
     opens the membership page (Settings → Membership), where the annual
     subscription can be bought with a sandbox Apple ID. "Restore purchases"
     and "Manage subscription" are on the same page. Participants sign up for
     free without an account.»
10. **Test selv før innsending:** Users and Access → **Sandbox → Test
   Accounts** → lag en sandkasse-tester. TestFlight-bygg bruker sandkassen
   automatisk. I sandkassen fornyes abonnementer mye raskere enn i
   virkeligheten; se Apples dokumentasjon for nøyaktige tider.
11. Send inn på nytt, og svar på avvisningen i **Resolution Center**: kjøp i
    appen er nå laget med Apples In-App Purchase, og produktet er sendt inn
    sammen med versjonen.

## 3. Google Play Console

1. **Betalingsprofil:** Settings → **Payments profile** må være satt opp
   (salgskonto).
2. **Last opp en ny versjon først.** Abonnementer kan bare lages etter at en
   versjon med kjøp i appen er lastet opp (se punkt 6). Bruk gjerne et
   testspor (Internal testing).
3. **Abonnementet:** Monetize with Play → **Products → Subscriptions** →
   **Create subscription**.
   - Product ID: `com.vistillercom.app.annual`
   - Base plan: ID `annual`, **Auto-renewing**, billing period **1 year**,
     pris (for eksempel 499 kr). **Activate**.
4. **Tjenestekonto for RevenueCat** (RevenueCat har en egen guide:
   «Creating Play Service Credentials»):
   - Google Cloud Console: aktiver **Google Play Android Developer API** og
     **Google Play Developer Reporting API**.
   - Lag en **tjenestekonto** og last ned en JSON-nøkkel.
   - Play Console → **Users and permissions** → inviter tjenestekontoens
     e-post med tilgangene **View app information**, **View financial data**
     og **Manage orders and subscriptions**.
   - Det kan ta opptil et døgn før Google godtar nøkkelen.
5. **Sanntidsvarsler:** RevenueCat lager et Pub/Sub-emne (punkt 4.3). Lim det
   inn i Play Console → Monetize with Play → **Monetization setup →
   Real-time developer notifications**.
6. **Testere:** Settings → **License testing** → legg til Gmail-kontoene som
   skal teste. De blir ikke trukket.
7. **Datasikkerhet:** App content → **Data safety** → legg til
   **Financial info → Purchase history**, brukt til App functionality.

## 4. RevenueCat

1. **Prosjekt:** lag prosjektet «ViStiller» på app.revenuecat.com.
2. **iOS-app:** Apps & providers → **App Store**.
   - Bundle ID: `com.vistillercom.app`
   - Last opp In-App Purchase Key (`.p8`) med Key ID og Issuer ID (punkt 2.4).
   - Kopier **Apple Server Notification URL** inn i App Store Connect
     (punkt 2.5).
3. **Android-app:** Apps & providers → **Play Store**.
   - Package: `com.vistillercom.app`
   - Last opp tjenestekontoens JSON-nøkkel (punkt 3.4).
   - Slå på **Google developer notifications** og kopier emnet til Play
     Console (punkt 3.5).
4. **Produkter:** Product catalog → **Products** → importer
   `com.vistillercom.app.annual` (iOS) og
   `com.vistillercom.app.annual:annual` (Android, abonnement:basisplan).
5. **Entitlement:** Product catalog → **Entitlements** → lag
   **`premium`** (nøyaktig dette navnet) og knytt begge produktene til den.
6. **Offering:** Product catalog → **Offerings**.
   - Bruk `default`, og sett den som **Current**.
   - Legg til pakken **Annual** (`$rc_annual`) med iOS- og Android-produktet.
   - Appen viser prisen fra denne pakken, i kundens valuta.
7. **API-nøkler:** Project settings → **API keys**.
   - **Public app-specific key** for App Store (`appl_…`) og for Play Store
     (`goog_…`). Disse er offentlige og ligger i appen.
   - **Secret API key:** lag en ny, og velg versjon **V1**. Appen bruker
     REST API v1. Denne er hemmelig.
8. **Webhook:** Integrations → **Webhooks** → **Add new webhook**.
   - URL: `https://vistiller.com/api/revenuecat/webhook`
   - **Authorization header value:** en lang tilfeldig verdi, for eksempel
     `Bearer ` fulgt av 40 tilfeldige tegn. Samme verdi går i
     `REVENUECAT_WEBHOOK_AUTH`.
   - Environment: **Both Production and Sandbox**, slik at Apples
     gjennomgang og TestFlight virker.
   - Events: **All events**.
   - Trykk **Send test event** etter punkt 5. Svaret skal være 200.
9. **Overføring:** Project settings → **Restore Behavior**: behold
   **Transfer to new App User ID** (standard). Da flytter «Gjenopprett kjøp»
   et kjøp til organisasjonen du står i, og webhooken oppdaterer begge
   organisasjonene.

## 5. Miljøvariabler i Vercel

Project → Settings → **Environment Variables** (Production):

| Navn | Verdi | Hemmelig? |
| --- | --- | --- |
| `NEXT_PUBLIC_REVENUECAT_APPLE_KEY` | Public key for App Store (`appl_…`) | Nei |
| `NEXT_PUBLIC_REVENUECAT_GOOGLE_KEY` | Public key for Play Store (`goog_…`) | Nei |
| `REVENUECAT_SECRET_KEY` | Secret API key, V1 (`sk_…`) | **Ja** – merk som Sensitive |
| `REVENUECAT_WEBHOOK_AUTH` | Nøyaktig samme verdi som i webhooken | **Ja** – merk som Sensitive |

Disse finnes fra før og må fortsatt være satt: Supabase sin servernøkkel
(`NEXT_SUPABASE_SECRET_KEY` eller `SUPABASE_SECRET_KEY`) og Stripe-nøklene.

**Deploy på nytt etterpå** (Deployments → Redeploy). `NEXT_PUBLIC_`-verdier
bygges inn i appen.

- Mangler Google-nøkkelen, er Android-appen fortsatt åpen uten betalingsmur.
  Det samme gjelder iOS uten Apple-nøkkelen.
- Hemmelige nøkler skal aldri ligge i `NEXT_PUBLIC_`-variabler, i koden eller
  i `.env.local` som committes.

## 6. Bygge appene

**iOS (Codemagic):**
- Push en tag, for eksempel `git tag ios-1.1 && git push origin ios-1.1`.
- Bygget henter RevenueCat-tillegget via Swift Package Manager og sender appen
  til TestFlight.

**Android (lokalt):**
1. Øk `versionCode` (og gjerne `versionName`) i `android/app/build.gradle`.
   Den står på 1, og Google Play krever et høyere tall for hver opplasting.
2. `npx cap sync android`
3. Åpne Android Studio med `npm run cap:android` → **Build → Generate Signed
   App Bundle**.
4. Last opp `.aab` i Play Console.

## Teste

1. Logg inn i TestFlight-appen med en ny konto, og lag en organisasjon.
2. Appen sender deg til **Medlemskap**. Der skal du se:
   - pris fra App Store og «per år»
   - at abonnementet varer 12 måneder og fornyes automatisk
   - vilkår for fornyelse og oppsigelse
   - lenkene «Vilkår for bruk» og «Personvernerklæring»
   - knappene «Abonner» og «Gjenopprett kjøp»
3. Kjøp med sandkasse-testeren. Medlemskapet blir aktivt, og
   «Administrer abonnement» åpner App Store.
4. I Supabase skal organisasjonen ha `membership_source = app_store`,
   `store_environment = SANDBOX` og en `access_until` frem i tid.
5. Si opp i sandkassen. Etter at perioden er over, sender webhooken
   `EXPIRATION`, og tilgangen stopper.
6. RevenueCat → Integrations → Webhooks viser hver hendelse og om
   vistiller.com svarte 200.

Lokale tester: `npm run test:db` (databasen) og `npm run test:store`
(oversettelsen fra RevenueCat til medlemskap).

## Når betalingsmuren på nettsiden slås på

`PAYWALL_PAUSED = false` i `lib/membership.ts` slår på Stripe-betalingen på
vistiller.com. Merk at forsiden, registreringen og vilkårene da viser
«499 kr» og kortbetaling via Stripe, også inne i appen (som viser
nettsiden). Før du gjør det, bør de tekstene skjules i appen. Be om det når
du er klar.

## Feilsøking

- **Webhooken svarer 401:** Authorization-verdien i RevenueCat og
  `REVENUECAT_WEBHOOK_AUTH` er ikke helt like.
- **Webhooken svarer 503:** miljøvariablene mangler, eller det er ikke deployet
  på nytt etter at de ble lagt inn.
- **Webhooken svarer 500:** se loggen i Vercel. «Migreringen … er ikke kjørt»
  betyr at punkt 1 gjenstår. RevenueCat prøver igjen i omtrent 80 minutter,
  og du kan trykke **Retry** på hendelsen.
- **Ingen pris i appen:** offeringen er ikke satt som Current, produktet er
  ikke importert, eller avtalen og abonnementet i App Store Connect er ikke
  ferdige.
- **«Oppdater appen»:** appen er bygget før RevenueCat-tillegget kom med.
  Bygg på nytt.
