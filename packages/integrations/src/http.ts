import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { setTimeout } from 'node:timers/promises';
import { EnvHttpProxyAgent, interceptors, request as requestThroughAgent, type Dispatcher } from 'undici';

export class SourceError extends Error {}
export class NotFoundError extends SourceError {}
class BusyError extends SourceError {}
export type Fetch = typeof fetch;

export interface HttpOptions {
  cache?: string;
  maxAgeMinutes?: number;
  maxBytes?: number;
  fetch?: Fetch;
}

let agent: Dispatcher | undefined;
/**
 * Node's own fetch ignores HTTPS_PROXY. It also unpacks what a server calls compressed, which package lists
 * already are.
 */
const fetchFromNetwork = (async (url: string, { headers, signal }: RequestInit) => {
  agent ??= new EnvHttpProxyAgent().compose(interceptors.redirect({ maxRedirections: 5 }));
  const { statusCode, body } = await requestThroughAgent(url, {
    headers: headers as Record<string, string>,
    signal,
    dispatcher: agent,
  });
  return new Response(Readable.toWeb(body) as BodyInit, { status: statusCode });
}) as Fetch;

const HEADERS = { 'user-agent': 'distrosmith' };
const MEGABYTE = 1024 * 1024;

async function readLimited(response: Response, host: string, maxBytes: number): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > maxBytes)
      throw new SourceError(`The file from ${host} is larger than ${Math.round(maxBytes / MEGABYTE)} MB`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function fetchOnce(url: string, request: Fetch, maxBytes: number): Promise<Buffer> {
  const { host, pathname } = new URL(url);
  const response = await request(url, { headers: HEADERS, signal: AbortSignal.timeout(180_000) });
  if (response.ok) return readLimited(response, host, maxBytes);
  if (response.status === 404) throw new NotFoundError(`Nothing was found at ${host}${pathname}`);
  throw new (response.status < 500 ? SourceError : BusyError)(
    `${host} answered with error ${response.status}`,
  );
}

const isPassing = (error: unknown): boolean =>
  error instanceof BusyError || !(error instanceof SourceError || (error as Error).name === 'TimeoutError');

const RETRY_DELAYS = [1000, 4000];
/** Asks again when a server is briefly unavailable or drops the connection. */
async function persist<T>(attempt: () => Promise<T>): Promise<T> {
  for (const delay of RETRY_DELAYS)
    try {
      return await attempt();
    } catch (error) {
      if (!isPassing(error)) throw error;
      await setTimeout(delay);
    }
  return attempt();
}

/** Downloads a file, keeping a copy that also serves when the network is away. */
export async function download(
  url: string,
  {
    cache,
    maxAgeMinutes = 360,
    maxBytes = 400 * MEGABYTE,
    fetch: request = fetchFromNetwork,
  }: HttpOptions = {},
): Promise<Buffer> {
  const { protocol, host } = new URL(url);
  if (protocol !== 'https:' && protocol !== 'http:')
    throw new SourceError('Only web addresses can be downloaded');
  const stored = cache && join(cache, createHash('sha256').update(url).digest('hex').slice(0, 24));
  const age = stored ? ageInMinutes(stored) : Infinity;
  if (stored && age < maxAgeMinutes) return readFileSync(stored);
  const hasOldCopy = age < Infinity;
  const attempt = () => fetchOnce(url, request, maxBytes);
  try {
    const content = await (hasOldCopy ? attempt() : persist(attempt));
    if (stored) {
      mkdirSync(cache, { recursive: true });
      writeFileSync(stored, content);
    }
    return content;
  } catch (error) {
    if (stored && hasOldCopy) return readFileSync(stored);
    throw error instanceof SourceError
      ? error
      : new SourceError(`${host} could not be reached`, { cause: error });
  }
}

const ageInMinutes = (path: string): number => {
  try {
    return (Date.now() - statSync(path).mtimeMs) / 60_000;
  } catch {
    return Infinity;
  }
};

export const downloadText = async (url: string, options?: HttpOptions): Promise<string> =>
  (await download(url, options)).toString('utf8');
export const downloadJson = async <T>(url: string, options?: HttpOptions): Promise<T> => {
  const text = await downloadText(url, options);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new SourceError(`${new URL(url).host} sent something that is not valid data`);
  }
};
