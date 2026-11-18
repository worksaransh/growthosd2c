# Google Ads: account setup, step by step

Updated 2026-11-18. Menu names in Google Ads and Google Cloud change now and then. If a name differs a little, look for the closest one. **Never type or paste a developer token, client secret or refresh token into a chat. Only into the app's own screen (Settings, Connections) or Google's own page.**

There are two ways to bring Google Ads into the app. **Do Way 1 today** (it works now, no waiting). **Start Way 2 today as well**, because Google's approval is slow, and it is what makes the numbers arrive by themselves later.

| | Way 1: download the report | Way 2: automatic (API) |
|---|---|---|
| Works today | Yes | No: the app can't read Google Ads by itself yet. The card keeps your keys safely until it can |
| Effort each time | About 2 minutes, every few days | One-time setup, then nothing |
| Waiting for Google | None | Developer token approval, from hours to several days |

You need, in either case: a Google Ads account for the brand, and a Google login that can open it.

---

## Way 1. Download the campaign report and import it (about 5 minutes)

**Why:** the app reads ad spend, clicks and conversions from the campaign report, one row per campaign per day. Without the day breakdown the app can't tell which day the spend was on, and refuses the file.

1. Sign in at **ads.google.com** and open the right account (the name and the 10-digit number are at the top right).
2. In the left menu click **Campaigns**.
3. Top right, click the **date picker** and choose the dates you want, for example *Custom*, from your first day of ads to yesterday. A report covering a long stretch is fine.
4. Click **Segment** (the icon above the table), then **Time**, then **Day**. The table now has a row for each campaign on each day. **This step is required.**
5. Click **Columns**, then **Modify columns**. Make sure these are ticked: **Campaign**, **Cost**, **Impressions**, **Clicks**, **Conversions**, **Conv. value**. If you see **Campaign ID** (under *Attributes*) and **Currency code**, tick them too: the ID keeps two campaigns with the same name apart. Click **Apply**.
6. Click the **Download** icon (a downward arrow, above the table) and choose **.csv**. Keep the file as Google gives it: the title lines at the top are fine, the app skips them.
7. In the app open **Data, then Import Center**. Choose **Google Ads**, then **Campaign performance**, and drop the file in.
8. The app shows a preview. **What you should see:** the number of rows, the first and last day, and no red problems. Press **Confirm**.
9. Open **Marketing, Google Ads**. **What you should see:** spend, clicks and the campaigns, for the dates in your file.

**If it says the rows have no day:** you skipped step 4. Download again with *Segment, Time, Day*.
**If it says a number was shortened:** the file was opened and saved in Excel. Download it again and import the original download.
**Importing the same dates again is safe:** the app recognises days it already has and never counts them twice, and Import History can undo any import exactly.

Do this again every few days, or before you look at profit. The Overview's **Data health** panel tells you how old the Google Ads data is.

---

## Way 2. Connect it so it arrives by itself

Four things are needed: a **developer token**, a **Google Cloud project with an OAuth client**, a **refresh token**, and your **customer ID**. Start with step 1, because that is the one that waits for Google.

### Step 1. Get a developer token (start now, it can take days)

**Why:** Google only lets approved programs read an account. The token is what says "this program is approved".

1. You need a Google Ads **manager account** (also called an MCC). If you only have normal accounts, create a manager account at **ads.google.com/home/tools/manager-accounts**, then link your brand's account to it: in the manager account, **Accounts, then Sub-account settings, then Link existing account**, and approve the request from the brand account.
2. Signed in to the **manager account**, click **Admin** (the gear), then **API Center**.
3. Fill in the short form (your company's name, website and contact email) and accept the terms. Google shows a **developer token**. Right after sign-up its level is **Test**, which can only read test accounts.
4. In the same API Center page click **Apply for Basic access** and answer the questions. Say the truth: *it is an internal reporting tool that reads campaign cost and conversion figures for our own brands, read only.* **Basic access** is the level that reads real accounts (up to 15,000 requests a day, far more than needed).
5. Google may ask you to verify your Google Cloud project's brand (step 2 below) as part of the review. A recent change reportedly shortens the review to hours when the project is brand-verified. Treat that as likely, not certain.
6. Wait for the email. **What you should see:** API Center shows **Basic access**.

### Step 2. Create the Google Cloud project and OAuth client (about 10 minutes)

**Why:** this lets you sign in once so the app can read the account without your password, and lets you stop it any time.

1. Go to **console.cloud.google.com** and sign in with the Google login that can open the Google Ads account.
2. At the top click the project list, then **New project**. Name it, for example, *D2C Command Center*. Create it and make sure it is selected.
3. Open **APIs and services, then Library**, search for **Google Ads API** and click **Enable**.
4. Open **APIs and services, then OAuth consent screen** (it may be called **Google Auth Platform**). Choose **External**, fill in the app name, your email, and save. Under **Audience** or **Test users**, add the Google login you will use. If it offers **Publish app**, publish it, or the sign-in permission expires after 7 days.
5. Open **Credentials, then Create credentials, then OAuth client ID**. Application type: **Web application**. Under *Authorized redirect URIs* add `https://developers.google.com/oauthplayground`. Click **Create**.
6. Google shows a **Client ID** and a **Client secret**. Keep this window open for step 3, or download the JSON and keep it private.

### Step 3. Get the refresh token (about 5 minutes)

**Why:** the refresh token is the long-lasting permission the app uses. You create it by signing in once.

1. Open **developers.google.com/oauthplayground**.
2. Click the **gear** at the top right, tick **Use your own OAuth credentials**, and paste the **Client ID** and **Client secret** from step 2. Close the gear.
3. In the left box *Input your own scopes*, type exactly `https://www.googleapis.com/auth/adwords` and click **Authorize APIs**.
4. Sign in with the Google login that can open the Google Ads account, and allow access.
5. Back in the Playground click **Exchange authorization code for tokens**. A **Refresh token** appears. Copy it somewhere private. You will paste it into the app, never into a chat.

### Step 4. Find the customer ID (1 minute)

1. In Google Ads, the **10-digit number** at the top right, next to the account name (like 123-456-7890), is the **Customer ID** of that brand's account.
2. If the brand's account sits under a manager account, also note the manager account's 10-digit number: it is the **Manager account ID** (the app asks for it only if you use one).
3. Parker and Crayola each have their own Google Ads account, so each has its own customer ID, and each gets its own connection.

### Step 5. Put it into the app

1. Open **Settings, then Connections** and pick the brand (top left switcher).
2. On the **Google Ads** card enter: Customer ID, Developer token, OAuth client ID, OAuth client secret, Refresh token, and the Manager account ID if you use one. Save.
3. **What you should see today:** "keys saved". The card says Google Ads isn't read automatically yet. That is true: the keys wait safely (sealed, never shown again) until the automatic read is built. Nothing is lost by saving them early.
4. Tell me when the token is at Basic access, and I will build the automatic read and test it on your real account.

---

## Which way should I use?

Use Way 1 every few days from today, so the dashboard is never without Google Ads. Do Way 2's step 1 today, and the rest when you have ten minutes. Once I have built the automatic read, you stop doing Way 1.

## Sources

Google's pages on the developer token ([developers.google.com/google-ads/api/docs/first-call/dev-token](https://developers.google.com/google-ads/api/docs/first-call/dev-token)) and on access levels ([developers.google.com/google-ads/api/docs/access-levels](https://developers.google.com/google-ads/api/docs/access-levels)). The review-time claim comes from a news report, not Google, so it may differ.
