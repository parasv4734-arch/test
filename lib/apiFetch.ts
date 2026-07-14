/**
 * apiFetch — safe wrapper around fetch() for the LEXDOCX backend.
 *
 * • Always resolves (never throws to caller) so Next.js dev overlay
 *   cannot intercept an unhandled promise rejection.
 * • Returns { data, error } — caller decides how to surface the error.
 */

const getApiBase = () => {
  if (typeof window !== "undefined") {
    let host = window.location.hostname || "127.0.0.1";
    if (host === "localhost") {
      host = "127.0.0.1";
    }
    return `http://${host}:8000`;
  }
  return "http://127.0.0.1:8000";
};

const API_BASE = getApiBase();

interface ApiFetchResult<T> {
  data: T | null;
  error: string | null;
  status: number | null;
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit & { token?: string } = {}
): Promise<ApiFetchResult<T>> {
  const { token, ...rest } = options;

  const headers: HeadersInit = {
    "Content-Type": "application/json",
    ...(rest.headers as Record<string, string>),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  try {
    const res = await fetch(`${API_BASE}${path}`, { ...rest, headers });
    if (res.status === 204) return { data: null, error: null, status: 204 };

    let data: any = null;
    try { data = await res.json(); } catch { /* empty body */ }

    if (!res.ok) {
      const msg = data?.detail ?? data?.message ?? `HTTP ${res.status}`;
      return { data: null, error: typeof msg === "string" ? msg : JSON.stringify(msg), status: res.status };
    }
    return { data, error: null, status: res.status };
  } catch (err: any) {
    // Network error (CORS, backend down, etc.)
    return {
      data: null,
      error: "Cannot reach the backend — make sure FastAPI is running on port 8000.",
      status: null,
    };
  }
}
