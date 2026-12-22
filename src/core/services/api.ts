// The one API client: it sends requests, handles tokens and refreshes the cache after writes
// The endpoint methods are added from apiMethods/
import { auth } from './firebase';
import type { User } from 'firebase/auth';
import { fetchWithRetry, type RetryOptions } from "./apiMethods/apiRetry";
import { resetForViewer } from "../query/invalidate";
import { offlineDetector } from './offlineDetector';
import { API_URL } from '../../config';
import { maybeGzipBody } from "./apiMethods/compressBody";
import { IDEMPOTENT_RETRIES, defaultRetries } from './apiMethods/retryPolicy';
import { scoresMethods } from './apiMethods/scores';
import { profileMethods } from './apiMethods/profile';
import { mapsMethods } from './apiMethods/maps';
import { socialMethods } from './apiMethods/social';

// A refused or failed request as request() throws it, with the server's body on the Error and
// `offline` set when no request was made
export interface ApiError extends Error {
  status?: number;
  code?: string;
  details?: unknown;
  validation?: unknown;
  offline?: boolean;
}

// An error response's body
interface ApiErrorBody {
  error?: string;
  message?: string;
  code?: string;
  details?: unknown;
  validation?: unknown;
}

type ApiHeaders = Record<string, string>;

// fetchRaw's init: fetch's, but with plain-object headers
export type RawInit = Omit<RequestInit, 'headers'> & { headers?: ApiHeaders };

// request()'s options: fetchWithRetry's, but with plain-object headers
type RequestOptions = Omit<RetryOptions, 'headers'> & { headers?: ApiHeaders };

// A query string's values, leaving out null and undefined
type QueryParams = Record<string, unknown>;

type ScoresMethods = typeof scoresMethods;
type ProfileMethods = typeof profileMethods;
type MapsMethods = typeof mapsMethods;
type SocialMethods = typeof socialMethods;

// The endpoint methods mixed in below
interface APIClient extends ScoresMethods, ProfileMethods, MapsMethods, SocialMethods {}

function assertOnline(): void {
  if (!offlineDetector.isOffline()) return;
  const error: ApiError = new Error('Cannot make request while offline');
  error.offline = true;
  throw error;
}

class APIClient {
  baseURL: string;
  tokenCache: string | null;
  tokenExpiry: number | null;
  tokenUid: string | null;
  // The viewer the query cache holds answers for, undefined before the first request
  cacheViewer?: string | null;

  constructor() {
    this.baseURL = API_URL;
    this.tokenCache = null;
    this.tokenExpiry = null;
    this.tokenUid = null;
  }

  requireUser(): User {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error('No authenticated user');
    }
    return currentUser;
  }

  async getAuthToken(): Promise<string> {
    const user = this.requireUser();

    // A token is only good for its user, and signing in on another tab changes auth.currentUser here
    if (this.tokenCache && this.tokenExpiry && Date.now() < this.tokenExpiry
        && this.tokenUid === user.uid) {
      return this.tokenCache;
    }

    const token = await user.getIdToken(true);
    this.tokenCache = token;
    this.tokenUid = user.uid;
    // Firebase tokens expire after 1 hour, so cache them for 50 minutes
    this.tokenExpiry = Date.now() + (50 * 60 * 1000);

    return token;
  }

  clearTokenCache(): void {
    this.tokenCache = null;
    this.tokenExpiry = null;
    this.tokenUid = null;
  }

  async getAuthHeaders(): Promise<ApiHeaders> {
    const user = auth.currentUser;
    // Some answers are per viewer, so drop every query when the viewer changes
    const viewer = user?.uid || null;
    if (viewer !== this.cacheViewer) {
      if (this.cacheViewer !== undefined) {
        // Once this request is under way, so the queries refetch as the new viewer
        setTimeout(resetForViewer, 0);
      }
      this.cacheViewer = viewer;
    }
    if (!user) {
      return {
        'Content-Type': 'application/json'
      };
    }

    const token = await this.getAuthToken();
    return {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    };
  }

  // A plain request that only adds the base URL, the token and the offline check
  // No retries, compression or error parsing, for callers that handle the response themselves
  async fetchRaw(endpoint: string, init: RawInit = {}, { auth = true }: { auth?: boolean } = {}): Promise<Response> {
    assertOnline();
    const headers: ApiHeaders = { ...(init.headers || {}) };
    if (auth) {
      const authHeaders = await this.getAuthHeaders();
      if (authHeaders.Authorization) headers.Authorization = authHeaders.Authorization;
    }
    if (init.body !== undefined && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    return fetch(`${this.baseURL}${endpoint}`, { ...init, headers });
  }

  async request<T = unknown>(endpoint: string, options: RequestOptions = {}): Promise<T> {
    assertOnline();
    const headers = await this.getAuthHeaders();
    const { body, headers: mergedHeaders } = await maybeGzipBody(
      options.body,
      { ...headers, ...options.headers }
    );

    const fullUrl = `${this.baseURL}${endpoint}`;

    const response = await fetchWithRetry(fullUrl, {
      ...options,
      body,
      headers: mergedHeaders,
      // ?? and not ||, so an explicit `retries: 0` stays 0
      retries: options.retries ?? defaultRetries(options.method, endpoint),
      timeout: options.timeout ?? 30000,
    });

    if (!response.ok) {
      let errorData: ApiErrorBody = { error: 'Request failed' };
      const contentType = response.headers.get('content-type');

      try {
        if (contentType && contentType.includes('application/json')) {
          errorData = await response.json() as ApiErrorBody;
        } else {
          const text = await response.text();
          errorData = { error: text.substring(0, 200) || `HTTP ${response.status}` };
        }
      } catch {
        // The error body can't be parsed, so keep the generic message
      }

      const errorMessage = errorData.error || '';
      const isTokenExpired = errorMessage.includes('token has expired') ||
                             errorMessage.includes('Token has expired') ||
                             errorMessage.includes('id-token-expired') ||
                             errorMessage.includes('auth/id-token-expired');

      const error: ApiError = new Error(
        isTokenExpired
          ? 'Token has expired. Please refresh the page and try again.'
          : errorData.error || errorData.message || `HTTP ${response.status}`
      );
      error.status = response.status;
      error.code = errorData.code;
      error.details = errorData.details;
      error.validation = errorData.validation;
      throw error;
    }

    return await response.json() as T;
  }

  async get<T = unknown>(endpoint: string, params: QueryParams = {}): Promise<T> {
    assertOnline();
    const filteredParams = Object.entries(params).reduce((acc, [key, value]) => {
      if (value !== undefined && value !== null) {
        acc[key] = value;
      }
      return acc;
    }, {} as QueryParams);

    // URLSearchParams turns each value into a string
    const queryString = new URLSearchParams(filteredParams as Record<string, string>).toString();
    const url = queryString ? `${endpoint}?${queryString}` : endpoint;

    const headers = await this.getAuthHeaders();

    // Never cached here (the query cache does that), and safe to repeat, so it gets retries
    const response = await fetchWithRetry(`${this.baseURL}${url}`, {
      method: 'GET',
      retries: IDEMPOTENT_RETRIES,
      headers: { ...headers, 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' },
      cache: 'no-store',
    });

    if (!response.ok) {
      const error: ApiError = new Error(`HTTP error! status: ${response.status}`);
      error.status = response.status;
      throw error;
    }

    return response.json() as Promise<T>;
  }

  // `options` passes through to request(), so a caller can set `retries`
  async post<T = unknown>(endpoint: string, data: unknown = {}, options: RequestOptions = {}): Promise<T> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'POST',
      body: JSON.stringify(data)
    });
  }

  async put<T = unknown>(endpoint: string, data: unknown = {}, options: RequestOptions = {}): Promise<T> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: JSON.stringify(data)
    });
  }

  async delete<T = unknown>(endpoint: string, options: RequestOptions = {}): Promise<T> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'DELETE'
    });
  }

  // A GET with a shorter timeout that logs a failure and answers null
  async rawGet<T = unknown>(path: string): Promise<T | null> {
    try {
      const response = await fetchWithRetry(`${this.baseURL}${path}`, {
        headers: await this.getAuthHeaders(),
        timeout: 10000,
        retries: 2
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      return await response.json() as T;
    } catch (error) {
      console.error(error);
      return null;
    }
  }
}

// Non-enumerable, the same as class body methods
for (const methods of [scoresMethods, profileMethods, mapsMethods, socialMethods]) {
  for (const [name, value] of Object.entries(methods)) {
    Object.defineProperty(APIClient.prototype, name, { value, writable: true, configurable: true, enumerable: false });
  }
}

export type { APIClient };

const api = new APIClient();

export default api;