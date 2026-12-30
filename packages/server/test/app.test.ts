import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CONFIG, setPath } from '@distrosmith/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, resolvePaths, type Project, type ProjectSummary } from '../src/index.ts';

const home = mkdtempSync(join(tmpdir(), 'distrosmith-server-'));
const { server, token } = createApp({
  paths: resolvePaths({ DISTROSMITH_DATA: join(home, 'data'), DISTROSMITH_CACHE: join(home, 'cache') }),
});
let address = '';
beforeAll(async () => {
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

const call = (
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = { authorization: `Bearer ${token}` },
) =>
  fetch(`${address}/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const json = async <T>(answer: Promise<Response>) => (await answer).json() as Promise<T>;

describe('access', () => {
  it('needs the token of this run', async () => {
    expect((await call('GET', '/projects', undefined, {})).status).toBe(401);
    expect((await call('GET', '/projects', undefined, { authorization: 'Bearer wrong' })).status).toBe(401);
  });
  it('refuses pages from other sites', async () =>
    expect(
      (
        await call('GET', '/projects', undefined, {
          authorization: `Bearer ${token}`,
          origin: 'https://evil.example',
        })
      ).status,
    ).toBe(403));
  it('stays inside its own folders', async () => {
    expect((await call('GET', '/projects/..%2F..%2Fetc')).status).toBe(404);
    expect((await call('GET', '/builds/..%2F..%2Fetc/config')).status).toBe(404);
  });
});

describe('projects', () => {
  it('saves, lists, removes and restores', async () => {
    const { id } = await json<Project>(call('POST', '/projects', DEFAULT_CONFIG));
    await call('PUT', `/projects/${id}`, setPath(DEFAULT_CONFIG, 'identity.name', 'Harbor'));
    expect(
      (await json<ProjectSummary[]>(call('GET', '/projects'))).find((project) => project.id === id)?.name,
    ).toBe('Harbor');
    await call('DELETE', `/projects/${id}`);
    expect((await call('GET', `/projects/${id}`)).status).toBe(404);
    expect((await json<Project>(call('POST', `/projects/${id}/restore`))).config.identity.name).toBe(
      'Harbor',
    );
  });
  it('rejects something that is not a configuration', async () =>
    expect((await call('POST', '/projects', 'nonsense')).status).toBe(422));
  it('only writes to a USB drive that is connected', async () =>
    expect((await call('POST', '/builds/none/usb', { device: '/dev/sda' })).ok).toBe(false));
});
