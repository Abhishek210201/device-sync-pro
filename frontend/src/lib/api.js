import axios from "axios";

/** Error shape used across the app: always has status, code, message. */
export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function toApiError(error) {
  if (error instanceof ApiError) return error;
  if (!error.response) {
    return new ApiError(0, "NETWORK_ERROR", "Cannot reach the server. Check your connection.");
  }
  const body = error.response.data?.error;
  return new ApiError(
    error.response.status,
    body?.code ?? "HTTP_ERROR",
    body?.message ?? "Something went wrong. Please try again.",
    body?.details ?? null
  );
}

// The access token lives only in memory. It is never written to localStorage.
let accessToken = null;
const subscribers = new Set();

// The refresh token is kept in localStorage as a fallback for browsers that block cookies
// between sites. The server rotates it on every refresh and detects reuse.
export const refreshStore = {
  get: () => {
    try {
      return localStorage.getItem("dsp.refresh") || undefined;
    } catch {
      return undefined;
    }
  },
  set: (token) => {
    try {
      if (token) localStorage.setItem("dsp.refresh", token);
      else localStorage.removeItem("dsp.refresh");
    } catch {
      // Storage unavailable (private mode): the cookie path still works where allowed.
    }
  },
};

export const tokenStore = {
  get: () => accessToken,
  set(token) {
    accessToken = token;
    subscribers.forEach((fn) => fn(token));
  },
  subscribe(fn) {
    subscribers.add(fn);
    return () => subscribers.delete(fn);
  },
};

export const api = axios.create({
  // Empty in local dev (Vite proxies /api). Set to the Render URL when frontend and API are hosted apart.
  baseURL: `${import.meta.env.VITE_API_URL || ""}/api`,
  withCredentials: true,
  timeout: 60000,
});

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let inflightRefresh = null;

/**
 * Exchanges the httpOnly refresh cookie for a new access token.
 * Concurrent callers share one request. A REFRESH_RACE (two tabs at once) is retried.
 */
export function refreshSession() {
  if (!inflightRefresh) {
    inflightRefresh = (async () => {
      for (let attempt = 0; ; attempt += 1) {
        try {
          const { data } = await api.post("/auth/refresh", { refreshToken: refreshStore.get() });
          tokenStore.set(data.accessToken);
          refreshStore.set(data.refreshToken);
          return data;
        } catch (err) {
          const apiErr = toApiError(err);
          if (apiErr.code === "REFRESH_RACE" && attempt < 2) {
            await sleep(400);
            continue;
          }
          tokenStore.set(null);
          refreshStore.set(null);
          throw apiErr;
        }
      }
    })().finally(() => {
      inflightRefresh = null;
    });
  }
  return inflightRefresh;
}

// On a 401 from a normal call, refresh once and retry. If that fails, the session has ended.
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config;
    const unauthorized = error.response?.status === 401;
    const isAuthRoute = config?.url?.startsWith("/auth/");

    if (unauthorized && config && !config._retried && !isAuthRoute && accessToken) {
      config._retried = true;
      try {
        await refreshSession();
        return api.request(config);
      } catch {
        window.dispatchEvent(new Event("dsp:session-expired"));
      }
    }
    throw toApiError(error);
  }
);

/** Downloads a file through the authenticated API (plain links cannot send the token). */
export async function downloadFile(file) {
  const res = await api.get(`/files/${file.id}/download`, { responseType: "blob" });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.originalName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
