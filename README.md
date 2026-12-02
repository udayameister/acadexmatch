# AcadeXMatch

The academic and faculty recruitment platform for India: https://www.acadexmatch.com

- **Stack:** Next.js 15 (App Router, TypeScript), with API routes in `app/api/**`. Data lives in MySQL, used as a
  key-value JSON store (`lib/server/db.ts`). Background jobs run in-process (`instrumentation-node.ts`).
- **Hosting:** GoDaddy Node.js hosting, deployed from this repository's `main` branch.

## Local development

```bash
npm install
cp .env.example .env.local        # if present; otherwise set the variables below
npm run dev                       # http://localhost:3000
```

Without `DB_HOST` the app stores data in `data/db.json`, which is for development only. With MySQL, set:

- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`
- `AUTH_SECRET`: at least 32 characters

Other services are optional and switch on when their variables are set:

- e-mail and SMS (see `docs/AUTH_AND_NOTIFICATIONS.md`)
- Razorpay
- Claude
- Google AdSense (see `docs/ADSENSE.md`)
- the self-hosted open models (see `docs/AI_MODELS.md`)

## Checks

```bash
npx tsc --noEmit -p .   # type check
npm run test:app        # application tests
npm run build           # production build
```

## Deployment

1. Push to `main` on GitHub.
2. In the GoDaddy panel for the app, run **Update Preview**, check the preview, then **Publish to Live**.

Secrets go in the hosting secrets, never in the repository. Do not commit `.env*` files or `data/db.json`.

## Guides

| Topic | File |
|---|---|
| Open AI models (BGE-M3 semantic matching, Qwen3-8B), model server | `docs/AI_MODELS.md`, `deploy/model-server/` |
| Google AdSense | `docs/ADSENSE.md` |
| Sign-in, e-mail and SMS | `docs/AUTH_AND_NOTIFICATIONS.md` |
| Vacancy fields | `docs/JOB_FIELDS.md` |
| Resume intelligence | `docs/RESUME_INTELLIGENCE.md` |
| Events and conferences | `docs/EVENT_ADVERTISEMENTS.md` |
| Job scraping | `docs/FACULTYTICK_SCRAPER.md` |
| SEO | `docs/SEO.md` |
