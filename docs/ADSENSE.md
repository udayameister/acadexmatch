# Google AdSense on AcadeXMatch

Advertising is **off** until a real publisher ID is entered and the administrator switches it on. Nothing is
loaded from Google before then, and `/ads.txt` returns 404.

The site is Next.js 15 (App Router) hosted on GoDaddy Node.js hosting, not Vercel or plain React. Settings are
read on the server for each request, so a change takes effect without rebuilding.

## How it works

| Piece | File |
|---|---|
| Rules (ID formats, page groups, pages that never show ads, ads.txt line) | `lib/adsense.ts` |
| Saved settings and the environment variable | `lib/server/adsense.ts` |
| Admin API | `app/api/admin/adsense/route.ts` |
| `/ads.txt` | `app/ads.txt/route.ts` |
| Script loader: once, approved pages only, non-personalised by default | `components/ads/AdsProvider.tsx` |
| One ad unit | `components/ads/AdSenseAd.tsx` |
| Visitor's ad choice and the footer "Ad preferences" link | `components/ads/AdPreferences.tsx` |
| Admin card (Admin → Services & prices → Advertising) | `components/AdSenseAdminCard.tsx` |
| Disclosures | `app/privacy/page.tsx` (section `#advertising`) |

- **Where ads can appear.** Admin groups: Blog and guides (on by default), Job listings and Events/Conferences
  (both off by default). Placements: one in-article unit at the end of a long blog article (more than about
  1,500 characters), and one display unit below the blog list (3+ posts), the job list, each vacancy page,
  the events and conferences lists, and each event page.
- **Never.** Sign-in, registration, password and email pages, account, messages, candidate and institution
  dashboards, the resume builder, AI tools, free tools, salary calculator, Premium/plans, invoices, offers,
  Post an event, the admin console and every `/api` route. This list is fixed in code and no setting can
  override it.
- **Script.** The official `adsbygoogle.js?client=ca-pub-…` tag is added once, asynchronously, the first time
  the visitor opens an approved page. If it is blocked or fails, the page works normally and shows no ads.
- **Units.** An `AdSenseAd` renders nothing unless advertising is on, the page is approved, and a valid ad
  unit ID is saved. It reserves space to limit layout shift and collapses if Google returns no ad. The code
  never refreshes ads, clicks them or creates impressions.
- **Personalisation.** Until a visitor chooses "Allow personalised ads", every request sets
  `requestNonPersonalizedAds = 1`, Google's documented ad-personalisation setting. Both choices are equally
  prominent. "Ad preferences" in the footer reopens the choice at any time.

## 1. Environment variable (optional)

| Variable | Value | Notes |
|---|---|---|
| `NEXT_PUBLIC_GOOGLE_ADSENSE_ID` | `ca-pub-` + your 16 digits | Optional. `GOOGLE_ADSENSE_ID` also works. When set, it overrides the ID typed in the admin console. |

The publisher ID is public by design (it appears in every page that shows ads), so it is not a secret. You can
also simply type it in Admin → Services & prices → Advertising, with no environment variable and no rebuild.
On GoDaddy, add environment variables on the app's Settings page. Do not use "Sync from Preview" for them.

## 2. Get your publisher ID and approval

1. Sign in at https://adsense.google.com with the Google account that should receive payments.
2. Add the site `acadexmatch.com`.
3. Copy the publisher ID from **Account → Settings → Account information** (`ca-pub-XXXXXXXXXXXXXXXX`).
4. Paste it in Admin → Services & prices → Advertising → **Save**. Leave ads **off**.
5. Open https://www.acadexmatch.com/ads.txt. It should show
   `google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0`.
6. In AdSense, connect the site with the **ads.txt snippet** method (the site already serves it) and request a
   review. AdSense may also offer the code-snippet method. The site loads the snippet only once ads are switched
   on, so ads.txt is the method that works while ads are off.
7. Approval is Google's decision and can take days or weeks. Do not switch ads on before AdSense shows the site
   as **Ready**.

## 3. Create ad units

In AdSense, go to **Ads → By ad unit**:

- **In-article ad**: name it "Blog in-article". Copy the number after `data-ad-slot="…"`.
- **Display ad**, responsive: name it "List display". Copy its `data-ad-slot`.

Paste both into the admin card and press Save. If a field is left empty, no unit is shown in that position.

## 4. Auto ads (optional)

Manual units alone are a good start. If you also want Auto ads:

1. In AdSense, go to **Ads → By site → acadexmatch.com → edit**, switch on Auto ads, and choose formats. Keep the
   ad load low.
2. Under **Page exclusions**, add the private and interactive areas as an extra safeguard: `/login`, `/register`,
   `/account`, `/candidate`, `/institute`, `/admin`, `/premium`, `/invoice`, `/tools`, `/events/post`.
3. In the admin card, tick **"Auto ads are on in my AdSense account"**.

The site still loads the AdSense script only on the page groups you ticked. If a visitor moves from an approved
page to one that is not approved, the page reloads without the script, so Auto ads cannot follow them there.

To switch Auto ads off, turn them off in AdSense and untick the box.

## 5. Privacy and consent

- **EEA, UK and Switzerland.** Google requires a Google-certified consent management platform (CMP) for these
  visitors. In AdSense, go to **Privacy & messaging → European regulations**, create the message (Google's own
  certified CMP), add your privacy policy URL (`https://www.acadexmatch.com/privacy`) and publish it. The message
  is served by the same AdSense tag. The site's own ad-choice bar does not replace it.
- **India and other regions.** The site's bar asks for permission before ads are personalised, and the privacy
  policy explains advertising cookies, personalised and non-personalised ads, and how to opt out
  (adssettings.google.com, aboutads.info). If you also enable Google's US state regulations message in Privacy &
  messaging, it will be shown to visitors in those states.
- Review the Privacy Policy wording with your adviser if you need legal certainty.

## 6. Switch on

Admin → Services & prices → Advertising → tick the page groups → **Switch ads on**. To stop all ads at once,
press **Switch ads off**. ads.txt stays published, which is harmless.

## 7. Monitoring

- **AdSense → Reports.** Page views, impressions, page RPM, estimated earnings. Use "By page" and "By site"
  breakdowns for revenue by page.
- **Google Analytics 4** (`GA_MEASUREMENT_ID`, unchanged). In Admin → Product links → AdSense, link the AdSense
  account to see revenue next to traffic.
- **Search Console.** Organic search traffic and indexing.
- The admin Growth tab shows site visits. Ad revenue is not shown on any public page.

## 8. Testing

`npx tsx tests/adsense.ts` checks:

- ID validation, the ads.txt line and the page rules.
- Ads are off by default and stay off without a real ID.
- The environment variable takes precedence.
- `/ads.txt` returns 404 without an ID.

`npm run test:app` runs it with the other tests.
