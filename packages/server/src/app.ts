import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { basename, isAbsolute } from 'node:path';
import { detectHost, inspectImage, listUsbDrives, type VmFirmware, type VmTest } from '@distrosmith/builder';
import { ConfigError, loadConfig, type DistroConfig, type DistroId } from '@distrosmith/core';
import { createPlan } from '@distrosmith/distros';
import { resolve } from '@distrosmith/engine';
import {
  SourceError,
  ThemeLibrary,
  detectReleases,
  loadPackageIndex,
  resolveClosure,
  searchStore,
  type HttpOptions,
  type StoreId,
} from '@distrosmith/integrations';
import { BuildManager } from './builds.ts';
import {
  HANDLED,
  RequestError,
  openStream,
  readBody,
  sameSecret,
  sendAsset,
  sendFile,
  type Route,
} from './http.ts';
import type { Paths } from './paths.ts';
import { NotFound, ProjectStore } from './projects.ts';

export interface AppOptions {
  paths: Paths;
  assets?: string;
  token?: string;
}

const DISTRO_IDS: Record<string, DistroId> = {
  arch: 'arch',
  fedora: 'fedora',
  linuxmint: 'mint',
  ubuntu: 'ubuntu',
  nixos: 'nixos',
  alpine: 'alpine',
};
const COOKIE = 'distrosmith';

const UPLOAD_LIMIT = 400 * 1024 * 1024;

const machineRoutes = (paths: Paths, http: HttpOptions): Route[] => [
  ['GET', /^\/api\/host$/, () => detectHost(paths.cache)],
  ['GET', /^\/api\/releases$/, () => detectReleases({ ...http, maxAgeMinutes: 1440 })],
  ['GET', /^\/api\/usb$/, () => listUsbDrives()],
  [
    'POST',
    /^\/api\/images\/inspect$/,
    async ({ json }) => {
      const { path } = await json<{ path: string }>();
      if (!isAbsolute(path) || !path.endsWith('.iso'))
        throw new RequestError(400, 'Give the full path of an .iso file on this computer');
      const info = await inspectImage(path).catch(() => {
        throw new RequestError(400, 'That file could not be read as a disc image');
      });
      return {
        ...info,
        files: info.files.slice(0, 400),
        distro: DISTRO_IDS[info.system?.release.ID ?? ''],
      };
    },
  ],
];

const projectRoutes = (projects: ProjectStore): Route[] => [
  ['GET', /^\/api\/projects$/, () => projects.list()],
  ['POST', /^\/api\/projects$/, async ({ json }) => projects.create(await json<DistroConfig>())],
  ['GET', /^\/api\/projects\/([^/]+)$/, ({ parameters: [id] }) => projects.read(id!)],
  [
    'PUT',
    /^\/api\/projects\/([^/]+)$/,
    async ({ parameters: [id], json }) => {
      const { updated } = projects.write(id!, await json<DistroConfig>());
      return { updated };
    },
  ],
  [
    'DELETE',
    /^\/api\/projects\/([^/]+)$/,
    ({ parameters: [id] }) => {
      projects.remove(id!);
      return {};
    },
  ],
  ['POST', /^\/api\/projects\/([^/]+)\/restore$/, ({ parameters: [id] }) => projects.restore(id!)],
];

const packageRoutes = (http: HttpOptions): Route[] => [
  [
    'POST',
    /^\/api\/packages\/check$/,
    async ({ json }) => {
      const config = loadConfig(await json());
      const index = await loadPackageIndex(config, http);
      const wanted = resolve(config)
        .packages.filter(({ source }) => source === 'repo')
        .map(({ name }) => name);
      const { because, ...closure } = resolveClosure(index, wanted);
      return { ...closure, known: index.size, direct: wanted.length };
    },
  ],
  [
    'POST',
    /^\/api\/packages\/search$/,
    async ({ json }) => {
      const { config, text } = await json<{ config: unknown; text: string }>();
      return (await loadPackageIndex(loadConfig(config), http))
        .search(text)
        .map(({ name, version, description, installed }) => ({ name, version, description, installed }));
    },
  ],
];

const themeRoutes = (themes: ThemeLibrary, http: HttpOptions): Route[] => [
  [
    'GET',
    /^\/api\/themes\/search$/,
    ({ url: { searchParams } }) =>
      searchStore(
        {
          store: searchParams.get('store') as StoreId,
          kind: searchParams.get('kind') ?? 'gtk',
          text: searchParams.get('text') ?? '',
          page: Number(searchParams.get('page') ?? 0),
        },
        http,
      ),
  ],
  ['GET', /^\/api\/themes$/, () => themes.list()],
  [
    'POST',
    /^\/api\/themes\/import$/,
    async ({ json }) => themes.fromAddress((await json<{ url: string }>()).url),
  ],
  [
    'POST',
    /^\/api\/themes\/upload$/,
    async ({ url, raw }) =>
      themes.fromFile(basename(url.searchParams.get('name') ?? 'theme'), await readBody(raw, UPLOAD_LIMIT)),
  ],
];

const buildRoutes = (builds: BuildManager): Route[] => [
  ['GET', /^\/api\/builds$/, () => builds.list()],
  [
    'POST',
    /^\/api\/builds$/,
    async ({ json }) => {
      const { config, mode, fresh } = await json<{
        config: unknown;
        mode?: 'auto' | 'container' | 'native';
        fresh?: boolean;
      }>();
      return builds.start(createPlan(loadConfig(config)), { mode, fresh });
    },
  ],
  [
    'GET',
    /^\/api\/builds\/([^/]+)$/,
    ({ parameters: [id] }) => ({ state: builds.state(id!), task: builds.task(id!) }),
  ],
  [
    'DELETE',
    /^\/api\/builds\/([^/]+)$/,
    ({ parameters: [id] }) => {
      builds.remove(id!);
      return {};
    },
  ],
  [
    'GET',
    /^\/api\/builds\/([^/]+)\/events$/,
    (request) =>
      openStream(request, ({ send }) => {
        const id = request.parameters[0]!;
        const events = builds.events(id);
        const listeners = {
          state: (state: unknown) => send('state', state),
          log: (line: string) => send('log', line),
          task: (task: unknown) => send('task', task),
        };
        for (const line of builds.log(id)) send('log', line);
        send('state', builds.state(id));
        if (builds.task(id)) send('task', builds.task(id));
        events.on('state', listeners.state).on('log', listeners.log).on('task', listeners.task);
        return () => {
          events.off('state', listeners.state).off('log', listeners.log).off('task', listeners.task);
        };
      }),
  ],
  [
    'POST',
    /^\/api\/builds\/([^/]+)\/(pause|resume|cancel|retry)$/,
    ({ parameters: [id, action] }) => builds.control(id!, action as 'pause'),
  ],
  ['GET', /^\/api\/builds\/([^/]+)\/contents$/, ({ parameters: [id] }) => builds.contents(id!)],
  ['GET', /^\/api\/builds\/([^/]+)\/packages$/, ({ parameters: [id] }) => builds.packages(id!)],
  ['GET', /^\/api\/builds\/([^/]+)\/config$/, ({ parameters: [id] }) => builds.config(id!)],
  ['GET', /^\/api\/builds\/([^/]+)\/report$/, ({ parameters: [id] }) => ({ text: builds.writeReport(id!) })],
  [
    'GET',
    /^\/api\/builds\/([^/]+)\/files\/([^/]+)$/,
    (request) => {
      const [id, name] = request.parameters;
      return sendFile(request, builds.file(id!, name!), {
        'content-disposition': `attachment; filename="${name}"`,
      });
    },
  ],
  [
    'GET',
    /^\/api\/builds\/([^/]+)\/screenshot$/,
    (request) => sendFile(request, builds.screenshot(request.parameters[0]!)),
  ],
  [
    'POST',
    /^\/api\/builds\/([^/]+)\/test$/,
    async ({ parameters: [id], json }) => {
      const { test, firmware } = await json<{ test: VmTest; firmware: VmFirmware }>();
      return builds.testInVm(id!, test, firmware);
    },
  ],
  [
    'POST',
    /^\/api\/builds\/([^/]+)\/stop$/,
    ({ parameters: [id] }) => {
      builds.stopTask(id!);
      return {};
    },
  ],
  [
    'POST',
    /^\/api\/builds\/([^/]+)\/open$/,
    async ({ parameters: [id], json }) => {
      builds.openInWindow(id!, (await json<{ firmware: VmFirmware }>()).firmware);
      return {};
    },
  ],
  [
    'POST',
    /^\/api\/builds\/([^/]+)\/usb$/,
    async ({ parameters: [id], json }) => {
      const { device } = await json<{ device: string }>();
      if (!listUsbDrives().some(({ path }) => path === device))
        throw new RequestError(400, 'That drive is no longer connected');
      return builds.writeToUsb(id!, device);
    },
  ],
];

function createRoutes({ paths }: AppOptions): Route[] {
  const http: HttpOptions = { cache: paths.http };
  const themes = new ThemeLibrary(paths.themes, http);
  return [
    ...machineRoutes(paths, http),
    ...projectRoutes(new ProjectStore(paths.projects)),
    ...packageRoutes(http),
    ...themeRoutes(themes, http),
    ...buildRoutes(new BuildManager(paths, (id) => themes.pathOf(id))),
  ];
}

/** Mistakes in a request are the caller's; anything unexpected is ours. */
function statusOf(error: unknown): number {
  if (error instanceof RequestError) return error.status;
  if (error instanceof NotFound) return 404;
  if (error instanceof ConfigError) return 422;
  if (error instanceof SourceError) return 502;
  if (error instanceof SyntaxError || error instanceof URIError) return 400;
  return 500;
}

/** Only pages served from this computer may use the interface, and only with this run's token. */
const isLocal = ({ headers }: IncomingMessage): boolean => {
  const local = (address: string) => /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(address);
  return local(headers.host ?? '') && (!headers.origin || local(headers.origin.replace(/^https?:\/\//, '')));
};
const givenToken = (raw: IncomingMessage, url: URL): string =>
  raw.headers.authorization?.replace(/^Bearer /, '') ??
  url.searchParams.get('token') ??
  raw.headers.cookie?.match(new RegExp(`${COOKIE}=([\\w-]+)`))?.[1] ??
  '';

export function createApp(options: AppOptions): { server: Server; token: string } {
  const routes = createRoutes(options);
  const token = options.token ?? randomBytes(24).toString('base64url');

  const answer = async (raw: IncomingMessage, response: ServerResponse): Promise<void> => {
    const url = new URL(raw.url ?? '/', 'http://localhost');
    if (!isLocal(raw)) throw new RequestError(403, 'Only this computer can use Distrosmith');
    if (!url.pathname.startsWith('/api/')) {
      if (sameSecret(url.searchParams.get('token') ?? '', token))
        response.setHeader('set-cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/`);
      if (!options.assets || !sendAsset({ raw, response }, options.assets, url.pathname))
        throw new RequestError(404, 'The interface has not been built');
      return;
    }
    if (!sameSecret(givenToken(raw, url), token))
      throw new RequestError(401, 'Open Distrosmith again from the application');
    const route = routes.find(([method, pattern]) => method === raw.method && pattern.test(url.pathname));
    if (!route) throw new RequestError(404, 'There is nothing at this address');
    const parameters = url.pathname.match(route[1])!.slice(1).map(decodeURIComponent);
    const bytes = (limit?: number) => readBody(raw, limit);
    const result = await route[2]({
      url,
      parameters,
      raw,
      response,
      bytes,
      json: async <T>() => JSON.parse((await bytes()).toString('utf8')) as T,
    });
    if (result !== HANDLED)
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result ?? null));
  };

  const server = createServer((raw, response) => {
    answer(raw, response).catch((error: Error) => {
      if (response.headersSent) response.destroy();
      else
        response
          .writeHead(statusOf(error), { 'content-type': 'application/json' })
          .end(JSON.stringify({ error: error.message }));
    });
  });
  return { server, token };
}
