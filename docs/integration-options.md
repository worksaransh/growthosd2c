# Connecting other tools: MCP and third-party options

Written 2026-11-18. The question: can the app be connected to Google Ads and the other platforms through an MCP connector, or through another tool, instead of each platform's own API?

## What an MCP connector is, and the catch

An MCP connector lets **Claude** (the assistant in this window) read or change data in another service. It does **not** let your running app do that. The app, and its background worker that syncs every hour, are separate programs with no connection to Claude's connectors. So:

- **What MCP can do:** in a session like this one, I can read Google Ads or Razorpay through a connector, turn the result into a file in the app's own import format, and you import it. That works, and it needs no Google API access from you if the connector holds its own login. But it only happens when we are working together, so it is **not automatic**.
- **What MCP can't do:** keep the dashboard current while nobody is chatting with me.

For anything that must arrive by itself, the app needs its own credentials for the platform (the cards on Settings, Connections), or a middle tool that holds the connection and hands the app a plain feed.

## What is connected in this session today

- **Shopify** (connected): I can read orders, products and customers. The app has its own Shopify connection for the automatic read.
- **A Meta ads connector:** its tools are listed in this session. It is not the app's route to Meta: the app reads Meta with its own token (Settings, Connections, Meta Ads).
- No Google Ads, GoKwik, Prozo or PayU connector is connected.

## What exists for each platform you use

I searched the connector directory. "Connector" below means a ready-made MCP connector; none of them is connected to you yet, and none gives the app automatic data by itself.

| Platform | Ready-made connector? | Other route | Verdict |
|---|---|---|---|
| **Google Ads** | Yes, several third-party ones: Adspirer (Google Ads and Bing, also Meta and others), Supermetrics (Google Ads, Meta, GA4 and more), Abency, AdWhispr. They are run by other companies, and each needs its own sign-in and usually a paid plan | Google's own API, with access on a Google Cloud project | For me to read it in a session, a connector can work. For automatic daily data, use Google's API ([google-ads-setup.md](./google-ads-setup.md)), or Supermetrics' scheduled export to a Google Sheet or file the app imports |
| **Meta Ads** | Yes (Adspirer, Supermetrics, Motion for creative analytics) | The app's own Meta connection, built and waiting for the token | Use the app's own connection |
| **Shopify** | Yes, connected | The app's own connection, built | Already done, the app reads it by itself |
| **GoKwik** | None found | GoKwik's own API (documentation from your account manager) | Wait for GoKwik's documentation |
| **Prozo** | None found | Prozo's API or scheduled report emails | Ask Prozo for API access; until then, upload the reports |
| **PayU** | None found | PayU's API key and salt, or the dashboard's report downloads | Upload the reports until the key is given |
| **Razorpay** (if you add it) | Yes, official | Razorpay's API | Possible later |
| **Polar Analytics, Supermetrics** | Yes | They are competitors or middlemen (Polar is a rival product) | Not needed |

## The middle-tool option (Supermetrics and similar)

Tools such as Supermetrics connect to Google Ads and Meta themselves, and can send a scheduled export to Google Sheets or a file every day. The app can import such a file in the same way as a downloaded report. This avoids setting up Google Ads API access, **but**:

- It is a separate paid subscription, which charges per connected source.
- The columns have to match what the app's importers read (campaign, day, cost, clicks, conversions). That is something to set up once and check.
- Your ad figures pass through a third company. If that matters to you, it is a reason to prefer the platform's own API.

## Recommendation

1. **Today, every few days:** download Google's campaign report and import it ([Way 1](./google-ads-setup.md#way-1-download-the-campaign-report-and-import-it-about-5-minutes)).
2. **Today, start Google's developer-token application** ([Way 2](./google-ads-setup.md#way-2-connect-it-so-it-arrives-by-itself)). It is free and it is the route that stays automatic.
3. **Meta:** finish the token step in [your-steps.md](./your-steps.md); the app's own connection then does it.
4. **GoKwik, Prozo, PayU:** ask each for API access and documentation; there is no shortcut through a connector.
5. **If waiting for Google is a problem:** a Supermetrics trial that exports Google Ads to a Sheet is the fastest stand-in. Say so and I will check what its export columns need to be, and build the import from a Sheet.

## What I can do for you through connectors, in a session

- Read your Shopify store directly (connected now), for checks like the Brand A source check.
- If you connect a Google Ads connector, read campaign performance and write it into a file the app imports.
- Neither runs by itself between sessions.
