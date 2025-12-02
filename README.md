# Nuvodo

Nuvodo is a voice‑first to‑do manager that captures your spoken intent, reconciles it with the latest version of your list, and keeps you on schedule with optional email reminders. The React front end runs on Vite and talks to Netlify Functions for auth, storage, DeepSeek reconciliation, and reminder delivery.

## Features
- Voice capture powered by the browser Speech Recognition API.
- DeepSeek (or any OpenAI‑compatible endpoint) turns transcripts into add/update/delete operations.
- Secure email/password accounts with confirmation, password reset, and session management.
- Persistent to‑dos, configuration, and reminder metadata stored in Netlify Blobs.
- Scheduled reminder dispatcher that sends messages through the Gmail API.

## Tech Stack
- React 18 + Vite 5 + TailwindCSS for the client UI.
- Netlify Functions with Netlify Blobs for serverless storage.
- DeepSeek API (default) for LLM reconciliation.
- Gmail API for outbound reminder emails.

## Getting Started

1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Run the development server**
   ```bash
   npm run dev
   ```
   The app expects the Netlify dev server (`netlify dev`) if you need the serverless functions locally.

3. **(Optional) Start Netlify Functions locally**
   ```bash
   netlify dev
   ```
   Make sure all required environment variables are available (see below).

## Environment Variables

Set these variables in `.env` for local Netlify dev and in your Netlify project for production:

| Variable | Purpose |
| --- | --- |
| `APP_BASE_URL` | Public URL of the deployed app (Netlify injects `URL` automatically, but override locally). |
| `DEEPSEEK_API_KEY` | Default API key for DeepSeek (users can override per account). |
| `GMAIL_CLIENT_ID` | OAuth client for Gmail API sends. |
| `GMAIL_CLIENT_SECRET` | OAuth client secret. |
| `GMAIL_REFRESH_TOKEN` | Refresh token for the Gmail account that sends reminders. Generate with `npm run get-refresh-token`. |
| `GMAIL_SENDER` | Email address that appears in reminder emails. |
| `NETLIFY_TOKEN` | Needed only if you use `scripts/deploy_netlify.sh`. |
| `GH_USER`, `GH_EMAIL`, `REPO_NAME`, `GH_PAT` | Optional git/GitHub values consumed by `scripts/deploy_netlify.sh`. |

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Vite dev server (front end only). |
| `netlify dev` | Run the front end plus Netlify Functions locally. |
| `npm run build` | Production build. |
| `npm run preview` | Preview the production build locally. |
| `npm run get-refresh-token` | CLI helper to generate a Gmail OAuth refresh token. |

## Serverless functions
- `netlify/functions/auth-*` – account registration, login, logout, session checks, password management.
- `netlify/functions/user-config` & `user-items` – persist task lists and per-user DeepSeek config.
- `netlify/functions/deepseek-proxy` – reconciles transcripts with current tasks via DeepSeek.
- `netlify/functions/reminders` – schedule, list, and delete reminder jobs stored in `nuvodo-reminders`.
- `netlify/functions/reminder-dispatcher` – scheduled Netlify function (every 15 minutes) that emails due reminders.

## Deployment

The repository includes `scripts/deploy_netlify.sh`, which can:
1. Ensure git remotes are configured.
2. Link or create a Netlify site with the desired slug (`nuvodo` by default).
3. Push critical environment variables to Netlify.

Alternatively, deploy manually through the Netlify UI:
1. Create a new site from this repo.
2. Set the build command (`npm run build`), publish directory (`dist`), and the environment variables listed above.
3. Schedule `reminder-dispatcher` through Netlify’s scheduled functions (already declared in `netlify.toml`).

## Legal
- Updated privacy policy: `public/privacy.html`
- Updated terms of use: `public/terms.html`

Contact support@nuvodo.app or open an issue at [github.com/dkryuchkov/nuvodo](https://github.com/dkryuchkov/nuvodo) for questions.
