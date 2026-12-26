/** In-memory access token store (never persisted to localStorage). */
let accessToken: string | null = null;
const listeners = new Set<(t: string | null) => void>();

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
  listeners.forEach((l) => l(token));
}

export function subscribeAccessToken(listener: (t: string | null) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
