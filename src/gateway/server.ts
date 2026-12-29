/**
 * Loopback proxy for the Anthropic Messages API. One fixed upstream, API keys only (forwarded, never
 * stored or logged), responses streamed through untouched.
 */
import { randomBytes } from 'node:crypto';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import https from 'node:https';
import type { Store } from '../storage/store.ts';
import type { Backend } from './backend.ts';
import { addClearing, BETA } from './clearing.ts';
import { HistoryMismatch, transform } from './transform.ts';

export const UPSTREAM = 'https://api.anthropic.com';
const MAXIMUM_BODY = 40_000_000;

export interface GatewayOptions {
  project: string;
  store: Store;
  /** false: forward every request byte for byte */
  compress: boolean;
  /** ask the API to clear old tool results (beta) */
  clearOld?: boolean;
  backend?: Backend;
  port?: number;
  /** set by tests only; the command line cannot change it */
  upstream?: string;
  log?: (line: string) => void;
}

export interface Gateway {
  url: string;
  close(): Promise<void>;
}

function refuse(res: ServerResponse, status: number, message: string): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: `aion gateway: ${message}` } }));
}

async function readBody(req: IncomingMessage): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAXIMUM_BODY) return null;
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

export async function startGateway(options: GatewayOptions): Promise<Gateway> {
  const upstream = new URL(options.upstream ?? UPSTREAM);
  const prefix = `/${randomBytes(16).toString('hex')}`;
  const log = options.log ?? (() => {});
  let port = 0;

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    // a web page resolving its own name to 127.0.0.1 sends that name as Host
    if (req.headers.host !== `127.0.0.1:${port}`) return refuse(res, 403, 'unexpected Host');
    const target = req.url ?? '';
    if (!target.startsWith(`${prefix}/`)) return refuse(res, 404, 'not found');
    const forwardPath = target.slice(prefix.length);
    const pathname = forwardPath.split('?')[0];
    const messages = req.method === 'POST' && (pathname === '/v1/messages' || pathname === '/v1/messages/count_tokens');
    if (!messages && !(req.method === 'HEAD' && pathname === '/api/hello')) return refuse(res, 404, 'not found');
    if (messages && !req.headers['x-api-key']) {
      return refuse(res, 403, 'only API keys are supported; subscription sign-ins are not forwarded');
    }
    let body = await readBody(req);
    if (!body) return refuse(res, 413, 'request too large');
    let changed = 0;
    let cleared = false;
    if (messages && options.compress && !req.headers['content-encoding']) {
      try {
        const result = await transform(body.toString('utf8'), options.project, options.store, options.backend);
        if (result.changed) body = Buffer.from(result.body);
        changed = result.changed;
      } catch (error) {
        if (error instanceof HistoryMismatch) return refuse(res, 400, error.message);
        // failing to read the ledger could send a different history than before
        return refuse(res, 500, 'the local ledger could not be used; restart without compression in a new session');
      }
    }
    if (messages && options.clearOld && !req.headers['content-encoding']) {
      const next = addClearing(body.toString('utf8'));
      if (next) {
        body = Buffer.from(next);
        cleared = true;
      }
    }
    const headers: http.OutgoingHttpHeaders = { ...req.headers, host: upstream.host };
    if (cleared) {
      const betas = String(req.headers['anthropic-beta'] ?? '').split(',').map((b) => b.trim()).filter(Boolean);
      headers['anthropic-beta'] = [...new Set([...betas, BETA])].join(',');
    }
    for (const name of ['connection', 'keep-alive', 'proxy-authorization', 'transfer-encoding', 'content-length']) delete headers[name];
    if (req.method === 'POST') headers['content-length'] = body.length;

    const client = upstream.protocol === 'http:' ? http : https;
    const forward = client.request(
      { protocol: upstream.protocol, hostname: upstream.hostname, port: upstream.port, method: req.method, path: forwardPath, headers },
      (answer) => {
        log(`${req.method} ${pathname} ${answer.statusCode} rewritten=${changed}`);
        res.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(res);
        answer.on('error', () => res.destroy());
      },
    );
    forward.on('error', () => {
      if (res.headersSent) res.destroy();
      else refuse(res, 502, 'upstream could not be reached');
    });
    res.on('close', () => forward.destroy());
    forward.end(body);
  };

  const server = http.createServer((req, res) => {
    handle(req, res).catch(() => res.destroy());
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, '127.0.0.1', resolve);
  });
  port = (server.address() as { port: number }).port;
  return {
    url: `http://127.0.0.1:${port}${prefix}`,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
