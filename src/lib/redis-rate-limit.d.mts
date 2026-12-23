export declare const LIMIT_SCRIPT: string;
export declare function checkRedisRateLimit(options: {
  url: string | undefined;
  token: string | undefined;
  identity: string;
  scope: string;
  limit: number;
  windowMs?: number;
  fetcher?: typeof fetch;
}): Promise<{ allowed: boolean; retryAfter: number; count: number }>;
