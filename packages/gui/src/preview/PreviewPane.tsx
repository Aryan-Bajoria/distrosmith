import { Moon, Sun } from '@phosphor-icons/react';
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useDerived } from '../state/derived.ts';
import { getEditor, useEditor, type Surface } from '../state/editor.ts';
import { IconButton } from '../ui/controls.tsx';
import { Attention, Contents, Totals } from './Contents.tsx';
import { DesktopPreview } from './Desktop.tsx';
import { BootPreview, DiskPreview, LockPreview, LoginPreview, SplashPreview } from './Screens.tsx';
import { SCREEN, createScene, type Scene } from './scene.ts';

const SURFACES: Array<[Surface, string]> = [
  ['boot', 'Boot'],
  ['splash', 'Startup'],
  ['login', 'Login'],
  ['desktop', 'Desktop'],
  ['lock', 'Lock'],
  ['disk', 'Disk'],
  ['contents', 'Contents'],
];

const Screen = memo(
  ({
    scene,
    surface,
    focus,
    installed,
  }: {
    scene: Scene;
    surface: Surface;
    focus?: string;
    installed: number;
  }) => {
    switch (surface) {
      case 'boot':
        return <BootPreview scene={scene} />;
      case 'splash':
        return <SplashPreview scene={scene} />;
      case 'login':
        return <LoginPreview scene={scene} />;
      case 'lock':
        return <LockPreview scene={scene} />;
      case 'disk':
        return <DiskPreview scene={scene} installed={installed} />;
      default:
        return <DesktopPreview scene={scene} focus={focus} />;
    }
  },
);

/** Draws the screen at its real size and scales it to the space available. */
function useScale() {
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setScale(entry!.contentRect.width / SCREEN.width));
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, []);
  return { frame, scale };
}

function Monitor({ surface }: { surface: Surface }) {
  const { context, resolution } = useDerived();
  const focus = useEditor((state) => state.focus);
  const { scheme } = context.config.look;
  const [dark, setDark] = useState(scheme !== 'light');
  useEffect(() => setDark(scheme !== 'light'), [scheme]);
  const settled = useDeferredValue(context);
  const scene = useMemo(() => createScene(settled, dark), [settled, dark]);
  const { frame, scale } = useScale();
  return (
    <figure className="monitor">
      <div ref={frame} className="monitor-frame" aria-hidden>
        <div
          className="screen"
          style={{ ...scene.style, width: SCREEN.width, height: SCREEN.height, transform: `scale(${scale})` }}
        >
          <Screen {...{ scene, surface, focus }} installed={resolution.estimate.installed} />
        </div>
      </div>
      <figcaption>
        <span>Click any part to change it</span>
        <IconButton
          label={dark ? 'Show the light version' : 'Show the dark version'}
          onClick={() => setDark(!dark)}
        >
          {dark ? <Sun /> : <Moon />}
        </IconButton>
      </figcaption>
    </figure>
  );
}

export function PreviewPane() {
  const surface = useEditor((state) => state.surface);
  return (
    <aside className="preview" aria-label="Preview">
      <div
        className="surfaces"
        role="tablist"
        aria-label="Part of the system to preview"
        onKeyDown={(event) => {
          const move = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
          if (!move) return;
          const index = SURFACES.findIndex(([id]) => id === surface);
          getEditor().update({ surface: SURFACES[(index + move + SURFACES.length) % SURFACES.length]![0] });
          (
            event.currentTarget.children[(index + move + SURFACES.length) % SURFACES.length] as HTMLElement
          ).focus();
        }}
      >
        {SURFACES.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={id === surface}
            tabIndex={id === surface ? 0 : -1}
            onClick={() => getEditor().update({ surface: id })}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="surface-panel">
        {surface === 'contents' ? <Contents /> : <Monitor surface={surface} />}
      </div>
      <Totals />
      <Attention />
    </aside>
  );
}
