const JWT_SKEW_MESSAGE = "JWT issued at future";

/** Retries when local GoTrue's `iat` is slightly ahead of Postgres clock. */
export async function withJwtSkewRetry<T>(run: () => Promise<T>): Promise<T> {
  const deadline = Date.now() + 5_000;
  for (;;) {
    try {
      return await run();
    } catch (error: unknown) {
      const isSkew = error instanceof Error && error.message === JWT_SKEW_MESSAGE;
      if (!isSkew || Date.now() >= deadline) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}
