import * as Sentry from "@sentry/cloudflare";
import handler from "@astrojs/cloudflare/entrypoints/server";

// Do not reference the generated Env here: CI type-checks before `wrangler types` creates it, and
// SENTRY_* are in it only when .dev.vars defines them. CF_VERSION_METADATA (wrangler.jsonc) is the
// property this type always shares with Env; without one TypeScript rejects the all-optional type.
interface SentryEnv {
  CF_VERSION_METADATA?: unknown;
  SENTRY_DSN?: string;
  SENTRY_ENVIRONMENT?: string;
  SENTRY_RELEASE?: string;
  SENTRY_TRACES_SAMPLE_RATE?: string;
}

export default Sentry.withSentry(
  (env: SentryEnv) => ({
    dsn: env.SENTRY_DSN,
    environment: env.SENTRY_ENVIRONMENT ?? "development",
    // Must match the release used when source maps were uploaded at build time.
    ...(env.SENTRY_RELEASE ? { release: env.SENTRY_RELEASE } : {}),
    tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE ? Number(env.SENTRY_TRACES_SAMPLE_RATE) : 1.0,
  }),
  handler,
);
