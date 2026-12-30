import { timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize } from 'node:path';

export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface Request {
  url: URL;
  parameters: string[];
  json: <T>() => Promise<T>;
  bytes: (limit?: number) => Promise<Buffer>;
  raw: IncomingMessage;
  response: ServerResponse;
}
export type Handler = (request: Request) => unknown;
export type Route = [method: 'GET' | 'POST' | 'PUT' | 'DELETE', pattern: RegExp, handler: Handler];

/** Returned by handlers that answer for themselves. */
export const HANDLED = Symbol('handled');
const JSON_LIMIT = 40 * 1024 * 1024;

export async function readBody(request: IncomingMessage, limit = JSON_LIMIT): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > limit) throw new RequestError(413, 'That file is too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.iso': 'application/x-iso9660-image',
};

export function sendFile(
  { raw, response }: Pick<Request, 'raw' | 'response'>,
  path: string,
  headers: Record<string, string> = {},
): typeof HANDLED {
  const { size } = statSync(path);
  const range = raw.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
  const start = range ? Number(range[1]) : 0;
  const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  response.writeHead(range ? 206 : 200, {
    'content-type': MIME[extname(path)] ?? 'application/octet-stream',
    'content-length': end - start + 1,
    'accept-ranges': 'bytes',
    ...(range ? { 'content-range': `bytes ${start}-${end}/${size}` } : {}),
    ...headers,
  });
  createReadStream(path, { start, end })
    .on('error', () => response.destroy())
    .pipe(response);
  return HANDLED;
}

export function sendAsset(
  request: Pick<Request, 'raw' | 'response'>,
  directory: string,
  pathname: string,
): boolean {
  const path = join(directory, normalize(`/${decodeURIComponent(pathname)}`));
  const target = existsSync(path) && statSync(path).isFile() ? path : join(directory, 'index.html');
  if (!existsSync(target)) return false;
  sendFile(request, target, {
    'cache-control': target.includes('/assets/') ? 'max-age=31536000, immutable' : 'no-cache',
    'content-security-policy':
      "default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
  });
  return true;
}

export interface EventStream {
  send: (event: string, data: unknown) => void;
}

export function openStream(
  { raw, response }: Pick<Request, 'raw' | 'response'>,
  connect: (stream: EventStream) => () => void,
): typeof HANDLED {
  response.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  });
  const disconnect = connect({
    send: (event, data) => response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
  });
  const heartbeat = setInterval(() => response.write(': still here\n\n'), 20_000);
  raw.once('close', () => {
    clearInterval(heartbeat);
    disconnect();
  });
  return HANDLED;
}

export const sameSecret = (given: string, expected: string): boolean =>
  given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
