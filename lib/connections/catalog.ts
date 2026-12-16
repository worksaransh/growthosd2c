// What each platform needs to be connected, in words a person can follow, and what the app does with it. Pure and browser-safe: the Connections
// screen is drawn from it and the server checks every value again.

export const CONNECTION_SOURCES = ["shopify", "meta_ads", "google_ads", "payu", "prozo", "shiprocket", "delhivery", "gokwik", "ga4", "clarity"] as const;
export type ConnectionSource = (typeof CONNECTION_SOURCES)[number];

export const isConnectionSource = (value: unknown): value is ConnectionSource => typeof value === "string" && (CONNECTION_SOURCES as readonly string[]).includes(value);

export type KeyField = {
  key: string;
  label: string;
  /** Kept sealed and never shown again. A field that isn't secret is still stored sealed, but may be typed in plain. */
  secret: boolean;
  placeholder?: string;
  optional?: boolean;
  /** Said under the box, for a field that needs more than its label. */
  help?: string;
};

export type SourceSpec = {
  source: ConnectionSource;
  label: string;
  /** What the "account" box is called, and an example. */
  accountLabel: string;
  accountPlaceholder: string;
  keys: KeyField[];
  /** Where to find the key, one step at a time. */
  steps: string[];
  /** Whether the app can read this platform by itself yet. Keys for the others can be saved now and are used when it can. */
  syncs: boolean;
  /** What a sync reads. */
  reads: string[];
  /** Said on the card when something needs saying. */
  caution?: string;
  /** A rule across several boxes (this one or that pair), said in words; null when the keys are fine. */
  checkKeys?: (keys: Record<string, string>) => string | null;
};

export const SPECS: Record<ConnectionSource, SourceSpec> = {
  shopify: {
    source: "shopify",
    label: "Shopify",
    accountLabel: "Shop address",
    accountPlaceholder: "your-store.myshopify.com",
    keys: [
      { key: "clientId", label: "Client ID", secret: false, optional: true, help: "From the app's Settings page in the Shopify Dev Dashboard." },
      { key: "clientSecret", label: "Client secret", secret: true, optional: true, help: "On the same page. The app swaps the two for a token that lasts 24 hours and renews it by itself." },
      { key: "accessToken", label: "Admin API access token", secret: true, optional: true, placeholder: "shpat_…", help: "Only if you already have one that starts with shpat_ (an older app). Leave empty when you use the Client ID and Client secret." },
    ],
    steps: [
      "Open the Shopify Dev Dashboard (dev.shopify.com/dashboard) and open your app (or create one for this store).",
      "On the app's version, choose read-only access scopes: read_orders, read_products, read_inventory, read_locations (and read_all_orders to reach orders older than 60 days, if Shopify offers it), then release the version.",
      "Install the app on this brand's store: open the app, then choose Install app at the top of the Installs card (or the ⋯ menu on its row in the Apps list), pick the store and approve.",
      "Open the app's Settings page and copy the Client ID and the Client secret.",
      "Enter them here with the Shop address, the store's own .myshopify.com address (not the website's domain). This works when the app and the store are in the same Shopify organization.",
    ],
    syncs: true,
    reads: ["Orders (new and changed ones)", "Product costs (Cost per item)", "Stock by location"],
    checkKeys: (keys) => {
      const { clientId, clientSecret, accessToken } = keys;
      if (accessToken) {
        if (accessToken.startsWith("shpss_")) return "That starts with shpss_, so it is the app's Client secret, not an access token. Put it in the Client secret box, together with the Client ID.";
        if (clientId || clientSecret) return "Use either the Client ID with the Client secret, or an access token, not both.";
        return null;
      }
      if (!clientId || !clientSecret) return "Enter the Client ID and the Client secret from your app's Settings page in the Shopify Dev Dashboard.";
      if (clientSecret.startsWith("shpat_")) return "That starts with shpat_, so it is an access token. Put it in the Admin API access token box and leave the Client ID and Client secret empty.";
      return null;
    },
  },
  meta_ads: {
    source: "meta_ads",
    label: "Meta Ads",
    accountLabel: "Ad account number",
    accountPlaceholder: "1234567890",
    keys: [{ key: "accessToken", label: "Access token", secret: true, placeholder: "EAAB…" }],
    steps: [
      "Create a Meta app: go to developers.facebook.com, My Apps, Create app. Choose the Other use case, then the Business type, name it (for example D2C Command Center) and pick the business that owns your ad account.",
      "In Business Settings (business.facebook.com/settings), open Users, System users, and add a system user (Employee access is fine) if you don't have one.",
      "Select the system user, click Assign assets, choose Ad accounts, tick your ad account and switch on View performance only. Save.",
      "Select the system user and click Generate token. Pick the app from step 1. If the button is grey, the app isn't part of the business yet (App settings, Basic, Business portfolio).",
      "Tick only ads_read, choose expiry Never if offered (otherwise 60 days, and repeat this later), Generate, and copy the token at once: Meta shows it once.",
      "Ad account number: Business Settings, Accounts, Ad accounts, the number under the account's name (digits only; act_ in front is fine). It is not the system user's ID.",
    ],
    syncs: true,
    reads: ["Campaign spend, impressions, clicks, purchases and purchase value, for every day"],
    caution: "Meta restates recent days for up to a month, so each sync re-reads the last few days.",
  },
  google_ads: {
    source: "google_ads",
    label: "Google Ads",
    accountLabel: "Customer ID",
    accountPlaceholder: "123-456-7890",
    keys: [
      { key: "clientId", label: "OAuth client ID", secret: false },
      { key: "clientSecret", label: "OAuth client secret", secret: true },
      { key: "refreshToken", label: "Refresh token", secret: true },
      { key: "developerToken", label: "Developer token", secret: true, optional: true, placeholder: "if Google asks for one" },
      { key: "loginCustomerId", label: "Manager account ID", secret: false, optional: true, placeholder: "if you use one" },
    ],
    steps: [
      "Access: Google moved Google Ads API access from the old API Center and developer tokens onto Google Cloud projects (September 2026). In Google Cloud Console enable the Google Ads API for your project and, if it asks, apply for Basic access there. Check Google's current notice, because this changed recently.",
      "OAuth client: in Google Cloud Console (console.cloud.google.com) create a project, enable the Google Ads API, set up the OAuth consent screen, then create an OAuth client ID of type Web application with the redirect address https://developers.google.com/oauthplayground. Copy the Client ID and Client secret.",
      "Refresh token: open developers.google.com/oauthplayground, click the gear, tick Use your own OAuth credentials and paste the Client ID and secret. Enter the scope https://www.googleapis.com/auth/adwords, press Authorize APIs, sign in with the login that can open the ad account, then press Exchange authorization code for tokens and copy the Refresh token.",
      "Customer ID: the 10-digit number at the top right of Google Ads, next to the account name. Each brand has its own. If the account sits under a manager account, also enter that account's 10-digit number as the Manager account ID.",
      "Paste them here, never into a chat. If you would rather not set this up, download the campaign report instead (Campaigns, Segment, Time, Day, then Download as CSV) and import it: the full steps are in docs/google-ads-setup.md.",
    ],
    syncs: true,
    reads: ["Campaign cost, clicks and conversions, for every day"],
    caution: "Read-only (campaign cost, clicks and conversions by day). Built from Google's documentation and not yet tried with a real account: use Test key first. Google retires old API versions, so if reads start failing with a version error, set GOOGLE_ADS_API_VERSION in .env.",
  },
  payu: {
    source: "payu",
    label: "PayU",
    accountLabel: "Merchant key",
    accountPlaceholder: "your merchant key",
    keys: [{ key: "salt", label: "Merchant salt", secret: true }],
    steps: [
      "PayU merchant dashboard, Developer, API Keys, View Details (it asks for your password or a code). It shows the Merchant key and the Salt.",
      "Each PayU merchant ID (MID) has its own key and salt, so each brand needs its own connection with its own MID's key.",
      "Paste the key into Merchant key and the salt into Merchant salt here, never into a chat. The salt only signs the request in the app; it is never sent to PayU.",
    ],
    syncs: true,
    reads: ["Payments: amount, status, mode and bank, by day"],
    caution: "Reads payments only, not tried yet on a real merchant: use Test key first. Settlements (fees, payouts) and refunds are still imported from PayU's reports as files.",
  },
  prozo: {
    source: "prozo",
    label: "Prozo",
    accountLabel: "Account or client ID",
    accountPlaceholder: "as Prozo gave it",
    keys: [{ key: "apiKey", label: "API key", secret: true }],
    steps: [
      "Prozo gives API credentials on request: ask your account manager for the key, the documentation and a sandbox, and whether stock is available through the API.",
      "Enter the account ID and the key they send.",
    ],
    syncs: false,
    reads: ["Shipments and their status", "Stock"],
    caution: "Saved keys are kept safely but Prozo isn't read automatically yet (we need their documentation first). Until then, import its reports as files.",
  },
  shiprocket: {
    source: "shiprocket",
    label: "Shiprocket",
    accountLabel: "API user's email",
    accountPlaceholder: "api-user@yourbrand.com",
    keys: [{ key: "password", label: "API user's password", secret: true }],
    steps: [
      "Shiprocket's API signs in with an email and password (it hands back a token that lasts about 10 days; the app signs in again on every read, so nothing is kept).",
      "Use a separate API user rather than your own login: in the Shiprocket panel open Settings, then API, and add an API user with its own email address and password. Shiprocket's API documentation is at apidocs.shiprocket.in.",
      "Enter that email as the API user's email and its password in the box. Each brand uses the Shiprocket account it ships from. Enter them here, never into a chat.",
    ],
    syncs: true,
    reads: ["Every order's parcels (AWB, courier, status, pickup, delivery and return dates, payment mode)", "Parcels in NDR with the reason and delivery address"],
    caution: "Built from Shiprocket's documentation and not yet tried with a real account. Shiprocket's order list doesn't carry freight or COD charges, so those stay empty: import its billing report for them. It re-reads the last 60 days each time, because a parcel's status keeps changing.",
  },
  delhivery: {
    source: "delhivery",
    label: "Delhivery",
    accountLabel: "A name for this account",
    accountPlaceholder: "brand-a-delhivery",
    keys: [{ key: "apiToken", label: "API token", secret: true }],
    steps: [
      "Delhivery gives its API token to the client's business or customer-success manager: ask them for the production API token (12 to 16 characters). They also give a separate test token; use the production one.",
      "The account name box is only your own label for this connection (no spaces), because Delhivery's tracking calls need nothing else.",
      "Delhivery can only be asked about one parcel at a time, so the app asks about the open parcels it already knows and the tracking numbers on the brand's Shopify orders. Parcels booked outside Shopify arrive by importing a Delhivery report.",
      "Paste the token here, never into a chat.",
    ],
    syncs: true,
    reads: ["Status, pickup, delivery and return dates, payment mode, COD amount and delivery city, state and pincode, for each tracked parcel"],
    caution: "Built from Delhivery's documentation and not yet tried with a real token. Delhivery's tracking doesn't carry freight charges or failed-attempt counts, so those stay empty until you import a report. Delhivery can also push each scan to the app, but that has to be set up with their team and isn't built yet.",
  },
  gokwik: {
    source: "gokwik",
    label: "GoKwik",
    accountLabel: "Merchant ID",
    accountPlaceholder: "as GoKwik gave it",
    keys: [
      { key: "appId", label: "App ID", secret: false },
      { key: "appSecret", label: "App secret", secret: true },
    ],
    steps: [
      "GoKwik gave us its Settlement Details API v2 document. It has to be switched on for each merchant: write to your GoKwik contact (support ticket) and ask them to enable the v2 settlements API for this merchant ID.",
      "App ID and App secret: GoKwik dashboard, Admin, Account, under Advanced Details. The secret shows as crosses there: ask GoKwik for it, or use the one they sent.",
      "Merchant ID is on the same page. Brand A and Brand B each have their own merchant ID, app ID and secret, so each brand gets its own connection.",
      "Paste them here, never into a chat. Then press Test key. If it says GoKwik refused, v2 is probably not switched on for that merchant yet.",
    ],
    syncs: true,
    reads: ["Payments, gateway fees and GST, refunds and payouts (settlements), by day, three days behind"],
    caution: "Reads settlements only (payments, fees, refunds, payouts), three days behind because GoKwik settles late. Orders, COD confirmation, RTO risk and abandoned carts are still imported from the dashboard reports: GoKwik has not given an API for them.",
  },
  ga4: {
    source: "ga4",
    label: "Google Analytics (GA4)",
    accountLabel: "Property ID",
    accountPlaceholder: "123456789",
    keys: [{ key: "serviceAccountJson", label: "Service account key (JSON)", secret: true, help: "Paste the whole contents of the JSON file Google gave you." }],
    steps: [
      "In Google Cloud Console (console.cloud.google.com) create or pick a project and enable the Google Analytics Data API.",
      "Go to IAM and Admin, then Service accounts, create one, then Keys, Add key, Create new key, JSON. A file downloads: keep it private.",
      "In Google Analytics open Admin, then Property access management, add the service account's email address with the Viewer role.",
      "Property ID: Admin, then Property details. It is a number (not the G-XXXX measurement ID).",
      "Paste the property ID and the JSON file's contents here, never into a chat.",
    ],
    syncs: true,
    reads: ["Sessions, users and engagement by day and channel", "Ecommerce purchases and revenue as Google Analytics counts them"],
    caution: "Google Analytics numbers are its own, not checked against Shopify orders. Read-only.",
  },
  clarity: {
    source: "clarity",
    label: "Microsoft Clarity",
    accountLabel: "Project ID",
    accountPlaceholder: "as shown in Clarity",
    keys: [{ key: "apiToken", label: "Data export API token", secret: true }],
    steps: [
      "Sign in at clarity.microsoft.com and open the brand's project.",
      "Open Settings, then Data export, then Generate new API token. Give it a name and copy it.",
      "Project ID: Settings, then Overview. Enter it with the token here, never into a chat.",
    ],
    syncs: true,
    reads: ["Sessions, scroll depth, dead and rage clicks, and quick-back clicks, by page or channel"],
    caution: "Clarity only gives the last 24 hours at a time and allows 10 requests a day, so the app reads it once a day and keeps the history. Checking the token uses one of the day's requests.",
  },
};

/** How often a connection may be read, in minutes. Shopify and Meta both allow far more; an hour is plenty for a dashboard. */
export const INTERVAL_CHOICES = [15, 30, 60, 180, 360, 720, 1440] as const;
export const DEFAULT_INTERVAL_MINUTES: Record<ConnectionSource, number> = { shopify: 30, meta_ads: 60, google_ads: 60, payu: 360, prozo: 60, shiprocket: 180, delhivery: 180, gokwik: 60, ga4: 360, clarity: 1440 };

export const intervalLabel = (minutes: number): string =>
  minutes < 60 ? `every ${minutes} minutes` : minutes === 60 ? "every hour" : minutes < 1440 ? `every ${minutes / 60} hours` : "once a day";

export type CleanAccount = { ok: true; value: string } | { ok: false; error: string };

/** The account box, tidied and checked per platform. The shop address in particular is where the key is sent, so it must be a Shopify address. */
export function cleanAccount(source: ConnectionSource, input: string, options: { allowLocal?: boolean } = {}): CleanAccount {
  const raw = input.trim();
  if (raw === "") return { ok: false, error: `Enter the ${SPECS[source].accountLabel.toLowerCase()}.` };
  switch (source) {
    case "shopify": {
      const host = raw.toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
      if (options.allowLocal && /^(127\.0\.0\.1|localhost):\d{2,5}$/.test(host)) return { ok: true, value: host };
      const full = host.includes(".") ? host : `${host}.myshopify.com`;
      if (!/^[a-z0-9][a-z0-9-]{0,60}\.myshopify\.com$/.test(full)) {
        return { ok: false, error: "Use the store's own address, like your-store.myshopify.com. A website domain such as example.com can't be used for the connection." };
      }
      return { ok: true, value: full };
    }
    case "meta_ads": {
      const digits = raw.replace(/^act_/i, "").replace(/[\s-]/g, "");
      return /^\d{5,20}$/.test(digits) ? { ok: true, value: digits } : { ok: false, error: "The ad account number is digits only (for example 1234567890)." };
    }
    case "google_ads": {
      const digits = raw.replace(/[\s-]/g, "");
      return /^\d{10}$/.test(digits) ? { ok: true, value: digits } : { ok: false, error: "The customer ID is 10 digits (like 123-456-7890)." };
    }
    default:
      return raw.length <= 120 && !/\s/.test(raw) ? { ok: true, value: raw } : { ok: false, error: `Enter the ${SPECS[source].accountLabel.toLowerCase()} without spaces.` };
  }
}

/** The keys typed in, checked against what the platform needs. Optional ones may be empty; everything is trimmed. */
export function cleanKeys(source: ConnectionSource, input: Record<string, unknown>): { ok: true; value: Record<string, string> } | { ok: false; error: string } {
  const value: Record<string, string> = {};
  for (const field of SPECS[source].keys) {
    const raw = typeof input[field.key] === "string" ? (input[field.key] as string).trim() : "";
    if (raw === "") {
      if (field.optional) continue;
      return { ok: false, error: `Enter the ${field.label.toLowerCase()}.` };
    }
    if (raw.length > 4096) return { ok: false, error: `The ${field.label.toLowerCase()} is too long.` };
    value[field.key] = raw;
  }
  const problem = SPECS[source].checkKeys?.(value);
  if (problem) return { ok: false, error: problem };
  return { ok: true, value };
}
