# 10x Astro Starter

![](./public/template.png)

A modern, opinionated starter template for building fast, accessible web applications.

## Tech Stack

- [Astro](https://astro.build/) v7 - Modern web framework with server-first rendering
- [React](https://react.dev/) v19 - UI library for interactive components
- [TypeScript](https://www.typescriptlang.org/) v6 - Type-safe JavaScript
- [Tailwind CSS](https://tailwindcss.com/) v4 - Utility-first CSS framework
- [Supabase](https://supabase.com/) - Authentication and backend-as-a-service
- [Cloudflare Workers](https://workers.cloudflare.com/) - Edge deployment runtime

## Prerequisites

- Node.js v22.14.0 (as specified in `.nvmrc`)
- npm (comes with Node.js)

## Getting Started

1. Clone the repository:

```bash
git clone https://github.com/przeprogramowani/10x-astro-starter.git
cd 10x-astro-starter
```

2. Install dependencies:

```bash
npm install
```

3. Set up Supabase and configure environment variables — see [Supabase Configuration](#supabase-configuration) below.

4. Create a `.dev.vars` file for local Cloudflare dev secrets:

```bash
cp .env.example .dev.vars
```

5. Run the development server:

```bash
npm run dev
```

## Available Scripts

- `npm run dev` - Start development server (Cloudflare workerd runtime)
- `npm run build` - Build for production
- `npm run preview` - Preview production build
- `npm run lint` - Run ESLint with type-checked rules
- `npm run lint:fix` - Auto-fix ESLint issues
- `npm run format` - Run Prettier
- `npm run smoke` - Smoke test the auth flow against a running server (`BASE_URL`, defaults to `http://localhost:4321`)
- `npm test` - Data tests against local Supabase (`test/own-band-read.test.ts`, `test/rejected-band-write.test.ts`, `test/band-invite.test.ts`)
- `npm run test:http` - `test/band-http.test.ts` and `test/band-invite-http.test.ts` against a preview that is already running (`npm run preview`). `BASE_URL` defaults to `http://localhost:4321` -> `BASE_URL=http://localhost:4321 npm run test:http`

## Project Structure

```md
.
├── src/
│ ├── layouts/ # Astro layouts
│ ├── pages/ # Astro pages
│ │ └── api/ # API endpoints
│ ├── components/ # UI components (Astro & React)
│ └── assets/ # Static assets
├── public/ # Public assets
├── wrangler.jsonc # Cloudflare Workers config
```

## Supabase Configuration

This project uses [Supabase](https://supabase.com/) for authentication. Environment variables are declared via Astro's `astro:env` schema and are treated as **server-only secrets** — they are never exposed to the client.

### First-time setup (local, no cloud project needed)

Requires [Docker](https://www.docker.com/) and ~7 GB RAM.

1. Create your `.env` file:

```bash
cp .env.example .env
```

2. Initialize the local Supabase project (creates a `supabase/` config folder):

```bash
npx supabase init
```

3. Start the local stack (downloads Docker images on first run):

```bash
npx supabase start
```

4. Copy the credentials printed by the CLI into your `.env` and `.dev.vars`:

```
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_KEY=<anon key from CLI output>
```

5. To stop the stack when done:

```bash
npx supabase stop
```

The local Studio UI is available at `http://localhost:54323`.

Domain tables and RLS live in `supabase/migrations/`, and sign-in still uses Supabase Auth's built-in `auth.users` table.

### Using a cloud Supabase project instead

If you prefer to use a hosted Supabase project, add these variables to your `.env` and `.dev.vars` files:

| Variable       | Description                                                |
| -------------- | ---------------------------------------------------------- |
| `SUPABASE_URL` | Project URL from Supabase dashboard → Settings → API       |
| `SUPABASE_KEY` | `anon` public key from Supabase dashboard → Settings → API |

```
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_KEY=<anon-key>
```

### Email confirmation in local development

By default Supabase requires email confirmation before a user can sign in. To skip this during local development:

1. Open the Supabase dashboard for your project
2. Go to **Authentication → Email → Confirm email**
3. Toggle it **off**

Users can then sign in immediately after sign-up without clicking a confirmation link.

### Auth routes

| Route                 | Description                                                             |
| --------------------- | ----------------------------------------------------------------------- |
| `/auth/signin`        | Email/password sign-in form                                             |
| `/auth/signup`        | Email/password sign-up form                                             |
| `/auth/confirm-email` | Post-signup "check your inbox" page                                     |
| `/dashboard`          | Example protected page (redirects to `/auth/signin` if unauthenticated) |

Route protection is handled in `src/middleware.ts`. Add paths to the `PROTECTED_ROUTES` array there to require authentication.

## Deployment

This project deploys to [Cloudflare Workers](https://workers.cloudflare.com/).

1. Build the project:

```bash
npm run build
```

2. Deploy with Wrangler:

```bash
npx wrangler deploy
```

Set `SUPABASE_URL` and `SUPABASE_KEY` as secrets in your Cloudflare dashboard or via `npx wrangler secret put`.

### Sentry

JamSet reports errors and traces to the [jamset](https://kamil-karpinski.sentry.io/settings/projects/jamset/) project. Local dev reads `SENTRY_DSN` and `PUBLIC_SENTRY_DSN` from `.env` / `.dev.vars` (see `.env.example`).

**Build (client DSN)** — `PUBLIC_SENTRY_DSN` is baked into the client bundle at `npm run build`. Set it in the environment that runs the build (local `.env`, or a GitHub Actions secret if you build in CI before deploy).

**Cloudflare Workers (runtime)** — set worker secrets for server-side SDK init in `sentry.server.config.ts`:

```bash
npx wrangler secret put SENTRY_DSN
npx wrangler secret put SENTRY_ENVIRONMENT   # e.g. production
npx wrangler secret put SENTRY_TRACES_SAMPLE_RATE  # e.g. 0.2 (optional; default in code is 1.0)
```

**Source maps** — add a Sentry [auth token](https://sentry.io/settings/account/api/auth-tokens/) with `project:releases` and `org:read` as the GitHub secret `SENTRY_AUTH_TOKEN` (CI `build` jobs already pass it through). The `@sentry/astro` plugin uploads maps when that variable is set. For local uploads, use `.env.sentry-build-plugin` (gitignored).

**Release (source map matching)** — Sentry links stack traces to uploaded maps by *release* name. CI sets `SENTRY_RELEASE` to `${{ github.sha }}` during `npm run build`. After deploy, set the same value on the Worker so runtime events match that build:

```bash
export SENTRY_RELEASE="$(git rev-parse HEAD)"   # or the SHA you deployed
npx wrangler secret put SENTRY_RELEASE
```

Local check: `SENTRY_RELEASE="$(git rev-parse HEAD)" SENTRY_AUTH_TOKEN=… npm run build` → `npm run preview` with the same `SENTRY_RELEASE` in `.dev.vars` / worker secrets. Without a matching release, maps upload but events still show `dist/.../chunks/...`.

## Smoke test

`scripts/smoke.mjs` is a dependency-free Node script that walks the whole auth flow (sign-up, sign-in, protected page, sign-out) over HTTP. Run it against the dev server or the production preview after dependency upgrades:

```bash
npm run dev            # or: npm run build && npm run preview
BASE_URL=http://localhost:4321 npm run smoke
```

It needs a reachable Supabase instance (local or cloud) with email confirmation disabled.

> **Note:** this script exists primarily to guard the development of the starter itself — it is a fast sanity check that dependency upgrades did not break the build, the Cloudflare adapter or the Supabase auth flow. It is **not** a substitute for a real test suite. Once you build your own product on top of this starter, add proper tests (unit, integration, end-to-end) suited to your application.

## CI

GitHub Actions runs two jobs on every push and PR to `main`:

- **ci** — lint, `astro check` and build. Configure `SUPABASE_URL`, `SUPABASE_KEY`, and `SENTRY_AUTH_TOKEN` (optional, for source map upload) as repository secrets for the build step.
- **smoke** — starts a local Supabase via the Supabase CLI and runs the data tests (`npm test` without `test/agent-hooks.test.ts`, which checks the Cursor hooks and runs only locally). Then it builds, serves the production preview on the Cloudflare runtime, and runs `npm run smoke` and `npm run test:http` against it. No secrets required.

## License

MIT
