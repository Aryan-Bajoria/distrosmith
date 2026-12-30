import { PRESETS, applyPreset } from '@distrosmith/catalog';
import { DEFAULT_CONFIG, loadConfig, type DistroConfig } from '@distrosmith/core';
import type { ProjectSummary } from '@distrosmith/server';
import { distroById, desktopById } from '@distrosmith/catalog';
import { createContext } from '@distrosmith/engine';
import { useEffect, useRef, useState } from 'react';
import { Logo } from '../preview/brands.tsx';
import { DesktopPreview } from '../preview/Desktop.tsx';
import { SCREEN, createScene } from '../preview/scene.ts';
import { api } from '../state/api.ts';
import { getEditor, useConfig, useEditor } from '../state/editor.ts';
import { Button, Dialog, Problem, TextInput, useAction } from '../ui/controls.tsx';
import { ago } from '../ui/format.ts';

const THUMBNAIL = 0.17;
const presets = PRESETS.map((preset) => {
  const config = applyPreset(preset);
  return { ...preset, config, scene: createScene(createContext(config), config.look.scheme !== 'light') };
});

const Thumbnail = ({ scene }: { scene: ReturnType<typeof createScene> }) => (
  <span
    className="thumbnail"
    aria-hidden
    inert
    style={{ width: SCREEN.width * THUMBNAIL, height: SCREEN.height * THUMBNAIL }}
  >
    <span
      className="screen"
      style={{ ...scene.style, width: SCREEN.width, height: SCREEN.height, transform: `scale(${THUMBNAIL})` }}
    >
      <DesktopPreview scene={scene} />
    </span>
  </span>
);

function OpenImage({ done }: { done: (config: DistroConfig) => Promise<void> }) {
  const [path, setPath] = useState('');
  const inspect = useAction(async () => {
    const image = await api.inspectImage(path.trim());
    if (image.config) return done(image.config);
    if (!image.system || !image.distro)
      throw new Error(
        'This image holds a system that Distrosmith does not know. Arch, Fedora, Mint, Ubuntu and Alpine images can be changed.',
      );
    if (image.distro === 'nixos')
      throw new Error('A NixOS image is made from a configuration. Start a NixOS project instead.');
    const { release } = image.system;
    const id = (release.ID ?? 'linux').replace(/[^a-z0-9_-]/g, '');
    await done({
      ...DEFAULT_CONFIG,
      identity: {
        ...DEFAULT_CONFIG.identity,
        name: `My ${release.NAME ?? 'Linux'}`.slice(0, 48),
        id: `my-${id}`.slice(0, 30),
        version: release.VERSION_ID ?? '1.0',
      },
      base: {
        ...DEFAULT_CONFIG.base,
        distro: image.distro,
        release: release.VERSION_ID ?? 'rolling',
        image: path.trim(),
        imageSystem: image.system.path,
      },
      software: { ...DEFAULT_CONFIG.software, apps: [] },
    });
  });
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        void inspect.run();
      }}
    >
      <h3>Change an existing ISO</h3>
      <div className="entry">
        <TextInput
          mono
          value={path}
          onChange={setPath}
          placeholder="/home/you/Downloads/system.iso"
          aria-label="Full path of the ISO file"
        />
        <Button type="submit" disabled={inspect.busy || !path.trim()}>
          {inspect.busy ? 'Reading' : 'Open'}
        </Button>
      </div>
      <Problem>{inspect.problem}</Problem>
    </form>
  );
}

export function NewDialog({ onClose }: { onClose: () => void }) {
  const online = useEditor((state) => state.online);
  const file = useRef<HTMLInputElement>(null);
  const create = useAction(async (config: DistroConfig) => {
    await getEditor().create(config);
    onClose();
  });
  const read = useAction(async (chosen: File) => {
    const text = await chosen.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('That file is not a Distrosmith project');
    }
    await getEditor().create(loadConfig(parsed));
    onClose();
  });
  return (
    <Dialog wide title="New distribution" onClose={onClose}>
      <div className="presets">
        {presets.map(({ id, name, summary, config, scene }) => (
          <button key={id} type="button" disabled={create.busy} onClick={() => void create.run(config)}>
            <Thumbnail scene={scene} />
            <b>{name}</b>
            <small>{summary}</small>
          </button>
        ))}
      </div>
      <div className="row">
        <Button onClick={() => void create.run(DEFAULT_CONFIG)}>Start from the defaults</Button>
        <Button onClick={() => file.current?.click()}>Open a project file</Button>
      </div>
      <input
        ref={file}
        type="file"
        accept=".json"
        hidden
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          if (chosen) void read.run(chosen);
          event.target.value = '';
        }}
      />
      <Problem>{create.problem || read.problem}</Problem>
      {online && (
        <OpenImage
          done={async (config) => {
            await getEditor().create(config);
            onClose();
          }}
        />
      )}
    </Dialog>
  );
}

/** Pages shown inside another page may not start downloads. */
const EMBEDDED = window.self !== window.top;

export function ProjectsDialog({ onClose, onNew }: { onClose: () => void; onNew: () => void }) {
  const [projects, setProjects] = useState<ProjectSummary[]>();
  const [removed, setRemoved] = useState<ProjectSummary>();
  const [copied, setCopied] = useState(false);
  const { projectId, saveProblem } = useEditor((state) => state);
  const config = useConfig();
  const refresh = async () => setProjects(await getEditor().list());
  useEffect(() => {
    void getEditor().flush().then(refresh);
  }, []);
  const act = useAction(async (work: () => Promise<unknown>) => {
    await work();
    await refresh();
  });
  const text = () => JSON.stringify(config, null, 2);
  const save = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text()], { type: 'application/json' }));
    link.download = `${config.identity.id}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  return (
    <Dialog title="Your distributions" onClose={onClose}>
      <ul className="rows projects">
        {projects?.map((project) => (
          <li key={project.id} aria-current={project.id === projectId || undefined}>
            <Logo id={project.distro} size={22} />
            <span>
              <b>{project.name}</b>
              <small>
                {distroById(project.distro as 'arch').name}, {desktopById(project.desktop)?.name}. Changed{' '}
                {ago(project.updated)}
              </small>
            </span>
            <span className="row">
              {project.id === projectId ? (
                <small>Open now</small>
              ) : (
                <Button
                  small
                  onClick={() =>
                    void act.run(async () => {
                      await getEditor().open(project.id);
                      onClose();
                    })
                  }
                >
                  Open
                </Button>
              )}
              <Button
                small
                onClick={() =>
                  void act.run(async () => {
                    await getEditor().remove(project.id);
                    setRemoved(project);
                  })
                }
              >
                Remove
              </Button>
            </span>
          </li>
        ))}
      </ul>
      {removed && (
        <p className="note" role="status">
          {removed.name} was removed.{' '}
          <Button
            small
            onClick={() =>
              void act.run(async () => {
                await getEditor().restore(removed.id);
                setRemoved(undefined);
              })
            }
          >
            Bring it back
          </Button>
        </p>
      )}
      <Problem>{act.problem || saveProblem}</Problem>
      <div className="row">
        <Button kind="primary" onClick={onNew}>
          New distribution
        </Button>
        <Button
          onClick={() =>
            void act.run(() =>
              getEditor().create({
                ...config,
                identity: { ...config.identity, name: `${config.identity.name} copy`.slice(0, 48) },
              }),
            )
          }
        >
          Copy the open one
        </Button>
        {!EMBEDDED && <Button onClick={save}>Save as a file</Button>}
        <Button onClick={() => void navigator.clipboard.writeText(text()).then(() => setCopied(true))}>
          {copied ? 'Copied' : 'Copy as text'}
        </Button>
      </div>
    </Dialog>
  );
}
