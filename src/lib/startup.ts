// Only for idempotent startup reads. A stalled SDK session lock can precede the
// actual fetch, so bound the complete operation as well as aborting the transport.
export async function startupRead<T>(
  read: (signal: AbortSignal) => PromiseLike<{ data: T | null; error: unknown; status: number }>,
  parent?: AbortSignal,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    if (parent?.aborted) throw new Error("Cancelled");
    parent?.addEventListener("abort", cancel, { once: true });
    const timeout = setTimeout(cancel, 6000);
    try {
      const result = await Promise.race([
        new Promise<never>((_, reject) =>
          controller.signal.addEventListener("abort", () => reject(new Error("Timeout")), {
            once: true,
          }),
        ),
        read(controller.signal),
      ]);
      if (!result.error && result.data != null) return result.data;
      if (![0, 408, 502, 503, 504].includes(result.status)) throw new Error("Access check failed");
    } catch (error) {
      if (!controller.signal.aborted && !(error instanceof TypeError)) throw error;
    } finally {
      clearTimeout(timeout);
      parent?.removeEventListener("abort", cancel);
    }
    if (parent?.aborted || attempt > 0) throw new Error("Access check unavailable");
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
}
