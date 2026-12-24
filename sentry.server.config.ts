import * as Sentry from "@sentry/cloudflare";
import handler from "@astrojs/cloudflare/entrypoints/server";

// Wrangler adds SENTRY_* to Env only when .dev.vars defines them, so CI does not have them.
// CF_VERSION_METADATA comes from wrangler.jsonc and keeps this type compatible with Env in both cases.
type SentryEnv = Pick<Env, "CF_VERSION_METADATA"> & {
  SENTRY_DSN?: string;
  SENTRY_ENVIRONMENT?: string;
  SENTRY_RELEASE?: string;
  SENTRY_TRACES_SAMPLE_RATE?: string;
};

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
