import type { DistroConfig, ScriptPoint } from './config.ts';
import type { OsFile } from './files.ts';

/**
 * One step of a build. Its files are copied in first, then its script runs. Everything a stage
 * changes in its tree is kept as one layer, which is what makes caching and resuming possible.
 */
export interface Stage {
  id: string;
  title: string;
  /** `root` changes the system being built, `image` the contents of the ISO, `output` writes finished files. */
  tree: 'root' | 'image' | 'output';
  script: string;
  files: OsFile[];
  /** Share of a typical build's time, for overall progress. */
  weight: number;
  network?: boolean;
}

export interface Toolchain {
  /** Container image that has the distribution's own build tools. */
  image: string;
  /** Prepares the container once; the result is reused. */
  setup: string;
  /** Commands that must exist to build without a container. */
  commands: string[];
}

export interface BuildPlan {
  name: string;
  title: string;
  fileName: string;
  volume: string;
  config: DistroConfig;
  toolchain: Toolchain;
  /** Directory inside the system where the package manager keeps downloads. */
  packageCache: string;
  stages: Stage[];
  /** Imported theme archives, copied in by `importStage`. */
  imports: Array<{ id: string; target: string }>;
  importStage: string;
  /** An ISO on this computer that the build reads. */
  source?: string;
}

export const SCRIPT_POINTS: Record<ScriptPoint, string> = {
  'after-base': 'While building, after the base system',
  'after-packages': 'While building, after all packages',
  'before-image': 'While building, just before the image is packed',
  'first-boot': 'Once, the first time the system starts',
  'first-login': 'Once per user, at first login',
  'after-install': 'At the end of an installation',
};
