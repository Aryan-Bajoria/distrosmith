import type { BuildState, HostInfo, ImageInfo, UsbDrive, VmFirmware, VmTest } from '@distrosmith/builder';
import type { DistroConfig, DistroId, ImportedTheme } from '@distrosmith/core';
import type { Closure, Detection, ImportResult, StoreItem } from '@distrosmith/integrations';
import type { Project, ProjectSummary, TaskState } from '@distrosmith/server';

export type PackageCheck = Omit<Closure, 'because'> & { known: number; direct: number };
export interface PackageHit {
  name: string;
  version: string;
  description: string;
  installed: number;
}
export type InspectedImage = ImageInfo & { distro?: DistroId };

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const binary = body instanceof Blob;
  const response = await fetch(`/api${path}`, {
    method,
    body: body === undefined ? undefined : binary ? body : JSON.stringify(body),
    headers: body === undefined || binary ? {} : { 'content-type': 'application/json' },
  });
  const answer = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(answer.error ?? 'Distrosmith did not answer');
  return answer;
}

const get = <T>(path: string) => request<T>('GET', path);
const post = <T>(path: string, body: unknown = {}) => request<T>('POST', path, body);

export const api = {
  host: () => get<HostInfo>('/host'),
  releases: () => get<Detection[]>('/releases'),
  projects: {
    list: () => get<ProjectSummary[]>('/projects'),
    read: (id: string) => get<Project>(`/projects/${id}`),
    create: (config: DistroConfig) => post<Project>('/projects', config),
    write: (id: string, config: DistroConfig) =>
      request<{ updated: number }>('PUT', `/projects/${id}`, config),
    remove: (id: string) => request<object>('DELETE', `/projects/${id}`),
    restore: (id: string) => post<Project>(`/projects/${id}/restore`),
  },
  packages: {
    check: (config: DistroConfig) => post<PackageCheck>('/packages/check', config),
    search: (config: DistroConfig, text: string) => post<PackageHit[]>('/packages/search', { config, text }),
  },
  themes: {
    list: () => get<ImportedTheme[]>('/themes'),
    search: (query: Record<string, string>) =>
      get<StoreItem[]>(`/themes/search?${new URLSearchParams(query)}`),
    fromAddress: (url: string) => post<ImportResult[]>('/themes/import', { url }),
    fromFile: (file: File) =>
      post<ImportResult[]>(`/themes/upload?name=${encodeURIComponent(file.name)}`, file),
  },
  builds: {
    list: () => get<BuildState[]>('/builds'),
    start: (config: DistroConfig, fresh: boolean) => post<BuildState>('/builds', { config, fresh }),
    control: (id: string, action: 'pause' | 'resume' | 'cancel' | 'retry') =>
      post<BuildState>(`/builds/${id}/${action}`),
    remove: (id: string) => request<object>('DELETE', `/builds/${id}`),
    contents: (id: string) => get<Array<{ path: string; size: number }>>(`/builds/${id}/contents`),
    packages: (id: string) => get<string[]>(`/builds/${id}/packages`),
    config: (id: string) => get<DistroConfig>(`/builds/${id}/config`),
    test: (id: string, test: VmTest, firmware: VmFirmware) =>
      post<TaskState>(`/builds/${id}/test`, { test, firmware }),
    stop: (id: string) => post<object>(`/builds/${id}/stop`),
    open: (id: string, firmware: VmFirmware) => post<object>(`/builds/${id}/open`, { firmware }),
    writeToUsb: (id: string, device: string) => post<TaskState>(`/builds/${id}/usb`, { device }),
    fileAddress: (id: string, name: string) => `/api/builds/${id}/files/${encodeURIComponent(name)}`,
    screenshotAddress: (id: string, version: number) => `/api/builds/${id}/screenshot?${version}`,
    events: (id: string) => new EventSource(`/api/builds/${id}/events`),
  },
  usb: () => get<UsbDrive[]>('/usb'),
  inspectImage: (path: string) => post<InspectedImage>('/images/inspect', { path }),
};
