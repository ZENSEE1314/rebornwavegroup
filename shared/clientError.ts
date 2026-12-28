// Client-side network failures (Safari "Load failed", Chrome "Failed to fetch"):
// the request never got an HTTP answer, so there is no status to show. Capture
// enough context to tell a phone/Wi-Fi drop or a server restart apart from a
// real server error, without storing the request body.
export interface ClientErrorDetail {
  agent: string;
  errorName: string;
  online: boolean;
  visibility: string;
  durationMs: number;
  payloadBytes: number;
  occurredAt: string;
}

export function isNetworkLoadFailure(message: string): boolean {
  return /load failed|failed to fetch|networkerror|network request failed/i.test(message || "");
}

export function clientErrorMessage(message: string): string {
  return isNetworkLoadFailure(message)
    ? "Network failed — request got no answer (phone/Wi-Fi drop or server restarting)"
    : (message || "Network error").slice(0, 300);
}

export function formatClientErrorDetail(d: ClientErrorDetail): string {
  return JSON.stringify({
    ...d,
    agent: String(d.agent || "").slice(0, 200),
    errorName: String(d.errorName || "").slice(0, 60),
    visibility: String(d.visibility || "").slice(0, 20),
    durationMs: Math.max(0, Math.round(Number(d.durationMs) || 0)),
    payloadBytes: Math.max(0, Math.round(Number(d.payloadBytes) || 0)),
  }).slice(0, 800);
}
