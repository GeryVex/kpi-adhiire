import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from '../server.ts';

const app = createApiApp();

export function normalizeVercelApiRequestUrl(rawUrl: string | undefined): string {
  const input = rawUrl || '/api';
  const parsed = new URL(input, 'http://localhost');
  const rewrittenRoute = parsed.searchParams.get('__route');
  if (rewrittenRoute !== null) {
    parsed.searchParams.delete('__route');
    const cleanRoute = rewrittenRoute.replace(/^\/+/, '');
    const qs = parsed.searchParams.toString();
    return cleanRoute ? `/api/${cleanRoute}${qs ? `?${qs}` : ''}` : `/api${qs ? `?${qs}` : ''}`;
  }
  if (parsed.pathname === '/api/index') {
    const qs = parsed.searchParams.toString();
    return `/api${qs ? `?${qs}` : ''}`;
  }
  return `${parsed.pathname}${parsed.search}`;
}

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  req.url = normalizeVercelApiRequestUrl(req.url);
  app(req, res);
}
