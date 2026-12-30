import { quote, type OsFile, type Toolchain } from '@distrosmith/core';
import {
  hasDesktop,
  type Context,
  type PackageGroup,
  type PackageRequest,
  type Resolution,
} from '@distrosmith/engine';
import type { LiveLayout } from '@distrosmith/iso';

/** What a distribution has to supply. Everything else is shared, in plan.ts. */
export interface Backend {
  toolchain(context: Context): Toolchain;
  packageCache: string;
  /** Shell functions installed as /usr/lib/distrosmith/distro.sh. */
  adapter: string;
  live(label: string): LiveLayout;
  /** Creates the smallest system that can run its own package manager. */
  bootstrap(context: Context): string;
  repositories(context: Context, resolution: Resolution): { files: OsFile[]; script: string };
  /** Makes the package manager run KEEP_NAME after every change. */
  keepName: OsFile;
  basePackages(context: Context): string[];
  livePackages: string[];
  liveFiles(context: Context): OsFile[];
  /** Installs packages from outside the distribution's repositories, other than Flatpaks. */
  community?(requests: PackageRequest[]): string;
  /** Services and settings that only this distribution needs. */
  services?: string[];
  finish?(context: Context): string;
  cleanup: string;
}

const OUTSIDE = new Set(['aur', 'flatpak']);

/** Packages the distribution's own tools can install once every repository is configured. */
export const nativePackages = ({ packages }: Resolution, group: PackageGroup): string[] =>
  packages
    .filter((request) => request.group === group && !OUTSIDE.has(request.source))
    .map(({ name }) => name);

export const fromSource = ({ packages }: Resolution, source: string): PackageRequest[] =>
  packages.filter((request) => request.source === source);

export const originsOf = (resolution: Resolution, source: string): string[] => [
  ...new Set(fromSource(resolution, source).map(({ origin }) => origin)),
];

/** Packages the installer and the live session use on every distribution. */
export const SHARED_TOOLS = 'dialog openssl parted dosfstools e2fsprogs';
export const graphicalInstaller = (context: Context): string =>
  hasDesktop(context) && context.config.installer.mode !== 'none' ? 'zenity' : '';

export const words = (...lists: string[]): string[] =>
  lists.flatMap((list) => list.split(' ')).filter(Boolean);

/** Writes a repository key given as a URL or as the key itself. */
export const storeKey = (key: string, path: string): string =>
  /^https?:/.test(key)
    ? `in_root curl -fsSL ${quote(key)} -o ${quote(path)}`
    : `printf '%s\\n' ${quote(key)} > "$ROOT"${quote(path)}`;

export const extraCertificate =
  'if [ -n "${EXTRA_CA:-}" ]; then export SSL_CERT_FILE="$EXTRA_CA" CURL_CA_BUNDLE="$EXTRA_CA"; fi';
