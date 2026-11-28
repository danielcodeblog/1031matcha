import type { IncomingMessage, ServerResponse } from 'http';
import { createApiApp } from '../src/server/createApiApp.js';

const app = createApiApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    const queryIndex = req.url.indexOf('?');
    if (queryIndex !== -1) {
      const params = new URLSearchParams(req.url.slice(queryIndex + 1));
      const rewrittenPath = params.get('__vercel_path');
      if (rewrittenPath !== null) {
        params.delete('__vercel_path');
        const qs = params.toString();
        req.url = `/api/${rewrittenPath.replace(/^\/+/, '')}${qs ? `?${qs}` : ''}`;
      }
    }
  }
  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
