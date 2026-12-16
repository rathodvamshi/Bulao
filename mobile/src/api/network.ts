export class RequestTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Request aborted after ${timeoutMs}ms timeout`);
    this.name = "TimeoutError";
  }
}

export class RequestAbortedError extends Error {
  constructor() {
    super("Request was cancelled");
    this.name = "AbortError";
  }
}

// AbortSignal.timeout is unavailable in some native React Native runtimes.
export async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal,
) {
  if (externalSignal?.aborted) {
    throw new RequestAbortedError();
  }

  const controller = new AbortController();
  let didTimeout = false;

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  const timer = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (didTimeout) {
      throw new RequestTimeoutError(timeoutMs);
    }
    if (externalSignal?.aborted || (error instanceof Error && error.name === "AbortError")) {
      throw new RequestAbortedError();
    }
    throw error;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}
