import { translate } from "@/lib/i18n";
import { QueryClient, QueryFunction } from "@tanstack/react-query";

import { rememberedTenantSlug } from "@/hooks/useTenantBrand";
import { reportNetwork } from "@/lib/offline-sales";
import { formatClientErrorDetail } from "@shared/clientError";

async function throwIfResNotOk(res: Response) {
  if (!res.ok) {
    const text = (await res.text()) || res.statusText;
    // Show the server's own (translated) message, never a raw HTML error page
    // (e.g. Cloudflare's 502 page while the server restarts).
    let msg = text;
    try { const j = JSON.parse(text); if (j && typeof j.message === "string") msg = j.message; } catch {
      if (/<\s*(!doctype|html|head|body|div)\b/i.test(text) || res.status >= 502) msg = translate("srv.err.busy");
    }
    throw new Error(`${res.status}: ${msg}`);
  }
}

// Tell the server which business this app instance is for (set by /t/<slug>).
// Domain-based tenants resolve server-side from the host, so this is only needed
// for the shared host + slug access; absent = the default (Reborn) company.
function tenantHeaders(): Record<string, string> {
  const h: Record<string, string> = {};
  const slug = rememberedTenantSlug(); // also picks up ?tenant=<slug> from a link
  if (slug) h["X-Tenant-Slug"] = slug;
  // The app language, so server messages come back translated.
  try { const lang = localStorage.getItem("language"); if (lang) h["X-Lang"] = lang; } catch {}
  return h;
}

export async function apiRequest(
  method: string,
  url: string,
  data?: unknown | undefined,
): Promise<Response> {
  const headers: Record<string, string> = {
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Pragma': 'no-cache',
    'Expires': '0',
    ...tenantHeaders(),
  };

  if (data) {
    headers['Content-Type'] = 'application/json';
  }
  
  let res: Response;
  const startedAt = Date.now();
  try {
    res = await fetch(url, {
      method,
      headers,
      body: data ? JSON.stringify(data) : undefined,
      credentials: "include",
    });
  } catch (e: any) {
    if (method !== "GET") reportClientError(method, url, e?.message || "Network error", formatClientErrorDetail({
        agent: navigator.userAgent, errorName: e?.name || "", online: navigator.onLine,
        visibility: document.visibilityState, durationMs: Date.now() - startedAt,
        payloadBytes: data ? JSON.stringify(data).length : 0, occurredAt: new Date(startedAt).toISOString(),
      }));
    reportNetwork(false);
    // Offline: say so in plain words (the page keeps what it was showing; a change needs the internet).
    throw new Error(translate("srv.err.offline"));
  }
  reportNetwork(!res.headers.get("x-sw-saved"));

  await throwIfResNotOk(res);
  return res;
}

// Error watch (Admin › Errors): a song request / booking / POS / order call that
// never reached the server is reported once the phone is back online.
const pendingClientErrors: Array<Record<string, string>> = [];
function flushClientErrors() {
  while (pendingClientErrors.length) {
    const body = pendingClientErrors.shift()!;
    fetch("/api/client-error", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "include" }).catch(() => {});
  }
}
const REPORT_AGAIN_AFTER_MS = 60_000;
const lastReported = new Map<string, number>();
function reportClientError(method: string, url: string, message: string, detail = "") {
  if (!/^\/api\/reborn\/(song|admin\/song|booking|my-bookings|admin\/bookings|pos|admin\/pos|shop|venue\/checkin)/.test(url)) return;
  const key = `${method} ${url.split("?")[0]} ${message}`;
  const last = lastReported.get(key) ?? 0;
  if (Date.now() - last < REPORT_AGAIN_AFTER_MS) return; // the same failing call is reported once a minute, not on every retry
  lastReported.set(key, Date.now());
  if (pendingClientErrors.length < 20) pendingClientErrors.push({ method, path: url, message, agent: navigator.userAgent, detail });
  if (navigator.onLine) setTimeout(flushClientErrors, 3000);
}
if (typeof window !== "undefined") window.addEventListener("online", () => setTimeout(flushClientErrors, 2000));

type UnauthorizedBehavior = "returnNull" | "throw";
export const getQueryFn: <T>(options: {
  on401: UnauthorizedBehavior;
}) => QueryFunction<T> =
  ({ on401: unauthorizedBehavior }) =>
  async ({ queryKey }) => {
    let res: Response;
    try {
      res = await fetch(queryKey[0] as string, {
        credentials: "include",
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0',
          ...tenantHeaders(),
        }
      });
    } catch {
      reportNetwork(false);
      throw new Error(translate("srv.err.offline"));
    }
    reportNetwork(!res.headers.get("x-sw-saved"));

    if (unauthorizedBehavior === "returnNull" && res.status === 401) {
      return null;
    }

    await throwIfResNotOk(res);
    return await res.json();
  };

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "throw" }),
      networkMode: "always", // run offline too: the POS reads its saved answers from the service worker
      refetchInterval: false, // Disable auto-refresh by default
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      staleTime: 0,
      retry: false,
    },
    mutations: {
      networkMode: "always",
      retry: false,
    },
  },
});
