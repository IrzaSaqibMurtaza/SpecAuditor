import type { Request, Response } from 'express';
import type { IncomingMessage, ServerResponse } from 'http';
import { createApiApp } from '../server/app.js';

const app = createApiApp();

/**
 * Restores the original `/api/...` path when Vercel rewrites `/api/(.*)`
 * to `/api/index?__path=$1`, while preserving HTTP method, body, headers,
 * and all original query parameters.
 */
export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    const url = new URL(req.url, 'http://localhost');
    if (url.searchParams.has('__path')) {
      const rawPath = url.searchParams.get('__path') ?? '';
      url.searchParams.delete('__path');
      const normalizedPath = rawPath.replace(/^\/+/, '');
      const remainingQuery = url.searchParams.toString();
      req.url = `/api/${normalizedPath}${remainingQuery ? `?${remainingQuery}` : ''}`;
    }
  }

  return app(req as unknown as Request, res as unknown as Response);
}
