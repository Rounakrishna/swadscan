const defaultApiBase = "/api/v1";

const defaultWsBase =
  typeof window !== "undefined"
    ? `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}/ws`
    : "ws://localhost/ws";

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || defaultApiBase;

export const WS_BASE_URL =
  import.meta.env.VITE_WS_BASE_URL || defaultWsBase;

let inMemoryAccessToken: string | null = null;
let selectedRestaurantId: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function setAccessToken(token: string | null) {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setActiveRestaurantId(id: string | null) {
  selectedRestaurantId = id;
  if (id) {
    localStorage.setItem("dinepulse_restaurant_id", id);
  } else {
    localStorage.removeItem("dinepulse_restaurant_id");
  }
}

export function getStoredRestaurantId(): string | null {
  if (selectedRestaurantId) return selectedRestaurantId;
  return localStorage.getItem("dinepulse_restaurant_id");
}

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function extractErrorMessage(data: unknown, fallback: string): string {
  if (!data || typeof data !== "object") return fallback;
  const obj = data as Record<string, unknown>;
  if (obj.error && typeof obj.error === "object") {
    const err = obj.error as Record<string, unknown>;
    if (typeof err.message === "string") {
      if (err.details && typeof err.details === "object") {
        const firstVal = Object.values(err.details as Record<string, unknown>)[0];
        if (Array.isArray(firstVal) && firstVal.length > 0) {
          return String(firstVal[0]);
        }
        if (typeof firstVal === "string") return firstVal;
      }
      return err.message;
    }
  }
  if (typeof obj.detail === "string") return obj.detail;
  return fallback;
}

export async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/refresh/`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) {
        inMemoryAccessToken = null;
        return null;
      }
      const data = await res.json();
      inMemoryAccessToken = data.access || null;
      return inMemoryAccessToken;
    } catch {
      inMemoryAccessToken = null;
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

interface RequestOptions extends RequestInit {
  skipAuth?: boolean;
  skipTenantHeader?: boolean;
  rawResponse?: boolean;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const { skipAuth = false, skipTenantHeader = false, rawResponse = false, ...init } = options;

  const buildHeaders = (token: string | null): Headers => {
    const headers = new Headers(init.headers || {});
    if (!headers.has("Content-Type") && !(init.body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
    }
    if (!skipAuth && token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    const tenantId = getStoredRestaurantId();
    if (!skipAuth && !skipTenantHeader && tenantId) {
      headers.set("X-Restaurant-Id", tenantId);
    }
    return headers;
  };

  let res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    credentials: "include",
    headers: buildHeaders(inMemoryAccessToken),
  });

  if (res.status === 401 && !skipAuth && !path.startsWith("/auth/")) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      res = await fetch(`${API_BASE_URL}${path}`, {
        ...init,
        credentials: "include",
        headers: buildHeaders(newToken),
      });
    }
  }

  if (!res.ok) {
    let parsed: unknown = null;
    try {
      parsed = await res.json();
    } catch {
      parsed = null;
    }
    throw new ApiError(
      extractErrorMessage(parsed, `Request failed (${res.status})`),
      res.status,
      parsed
    );
  }

  if (rawResponse) {
    return (await res.text()) as unknown as T;
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function resolveMediaUrl(url?: string | null): string {
  const trimmed = (url || "").trim();
  if (!trimmed) return "";
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:")
  ) {
    return trimmed;
  }
  if (
    trimmed.startsWith("/") &&
    (API_BASE_URL.startsWith("http://") || API_BASE_URL.startsWith("https://"))
  ) {
    try {
      return `${new URL(API_BASE_URL).origin}${trimmed}`;
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}
