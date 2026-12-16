export interface AuthenticatedFetchOptions {
  url: string;
  init?: RequestInit;
  fetchImpl: typeof fetch;
  getAccessToken: () => Promise<string | null>;
  refreshAccessToken: () => Promise<string | null>;
  signOut: () => Promise<unknown>;
  onUnauthorized?: () => void;
}

export function authenticatedFetch(options: AuthenticatedFetchOptions): Promise<Response>;
