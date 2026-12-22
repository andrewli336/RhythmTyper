// fetch with a timeout, retrying with exponential backoff on 5xx and network errors

// fetch's options, plus the retry policy
export interface RetryOptions extends RequestInit {
  retries?: number;
  backoff?: number;
  timeout?: number;
}

// A 5xx, along with what the server said
type ServerError = Error & { status?: number; body?: string };

async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if ((error as Error).name === 'AbortError') {
      throw new Error(`Request timeout after ${timeoutMs}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

// What the server said in a failed response, read here since api.request never sees a 5xx's body
async function readErrorDetail(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if ((response.headers.get('content-type') || '').includes('application/json')) {
      try {
        const data = JSON.parse(text);
        return String(data?.error || data?.message || text).substring(0, 200);
      } catch {
        // It wasn't JSON after all, so use the text itself
      }
    }
    return text.substring(0, 200);
  } catch {
    return '';
  }
}

export async function fetchWithRetry(url: string, options: RetryOptions = {}): Promise<Response> {
  const { retries = 3, backoff = 1000, timeout = 30000, ...fetchOptions } = options;

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetchWithTimeout(url, fetchOptions, timeout);
      // The body gets read here because this throw is the only place we see a 5xx
      if (response.status >= 500) {
        const detail = await readErrorDetail(response);
        const error: ServerError = new Error(
          detail ? `Server error: ${response.status} - ${detail}` : `Server error: ${response.status}`
        );
        error.status = response.status;
        error.body = detail;
        throw error;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt === retries) break;
      const delay = backoff * Math.pow(2, attempt) + Math.random() * 1000;
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}
