import { findComponent } from '@distrosmith/catalog';
import type { AppRule, Path } from '@distrosmith/core';
import { hasDesktop } from '@distrosmith/engine';
import {
  BatteryHigh,
  BellSimple,
  Browser,
  Cpu,
  CaretUp,
  FolderSimple,
  GameController,
  GearSix,
  GridNine,
  HardDrive,
  ImageSquare,
  List,
  MagnifyingGlass,
  Memory,
  Minus,
  MusicNote,
  MusicNotes,
  Notepad,
  PlayCircle,
  Power,
  SpeakerHigh,
  Square,
  SquaresFour,
  Storefront,
  Sun,
  TerminalWindow,
  Thermometer,
  WifiHigh,
  X,
  type Icon,
} from '@phosphor-icons/react';
import type { CSSProperties, ReactNode } from 'react';
import { getEditor } from '../state/editor.ts';
import { Wallpaper } from './canvas.tsx';
import type { Scene } from './scene.ts';

/** Marks part of the picture as belonging to an option; a click opens that option. */
export const spot = (path: Path, label: string) => ({
  'data-spot': label,
  onClick: (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    getEditor().reveal(path);
  },
});

const APP_ICONS: Record<string, [Icon, keyof Scene['palette']]> = {
  files: [FolderSimple, 'blue'],
  browser: [Browser, 'secondary'],
  terminal: [TerminalWindow, 'muted'],
  store: [Storefront, 'green'],
  settings: [GearSix, 'muted'],
};
const CATEGORY_ICONS: Array<[RegExp, Icon, keyof Scene['palette']]> = [
  [/game/i, GameController, 'magenta'],
  [/media|audio|video|music/i, PlayCircle, 'red'],
  [/graphic|photo|image/i, ImageSquare, 'cyan'],
  [/office|writ|note/i, Notepad, 'yellow'],
  [/web|internet|browser/i, Browser, 'secondary'],
];

function AppIcon({ id, scene, size }: { id: string; scene: Scene; size: number }) {
  const app = findComponent(id, 'app');
  const [, Glyph, colour] = CATEGORY_ICONS.find(([pattern]) => pattern.test(app?.category ?? '')) ?? [
    undefined,
    ...(APP_ICONS[id] ?? ([SquaresFour, 'accent'] as const)),
  ];
  const round = scene.config.look.iconTheme === 'numix-circle';
  return (
    <span
      className="app-icon"
      style={{
        width: size,
        height: size,
        background: scene.palette[colour],
        color: scene.palette.background,
        borderRadius: round ? '50%' : size * 0.24,
      }}
    >
      <Glyph size={size * 0.58} weight="fill" />
    </span>
  );
}

function WindowButtons({ scene }: { scene: Scene }) {
  const { buttonStyle } = scene.config.look;
  if (buttonStyle === 'none') return null;
  if (buttonStyle === 'dots')
    return (
      <span className="window-buttons dots">
        {(['yellow', 'green', 'red'] as const).map((colour) => (
          <i key={colour} style={{ background: scene.palette[colour] }} />
        ))}
      </span>
    );
  return (
    <span className="window-buttons">
      <Minus />
      <Square />
      <X />
    </span>
  );
}

interface WindowProps {
  scene: Scene;
  title: string;
  app: string;
  children: ReactNode;
  focused?: boolean;
  style?: CSSProperties;
  className?: string;
}
function Window({ scene, title, app, children, focused, style, className = '' }: WindowProps) {
  const { look } = scene.config;
  const rule: AppRule | undefined = look.appRules.find((entry) => entry.app && app.includes(entry.app));
  const tiled = scene.context.primary.preview === 'tiled';
  return (
    <section
      className={`window ${focused ? 'focused' : ''} ${className}`}
      style={{ ...style, ...(rule ? { opacity: rule.opacity, borderRadius: rule.radius } : {}) }}
      {...spot('look.radius', 'Windows')}
    >
      {!tiled && (
        <header className={look.buttonSide}>
          <span className="window-title">{title}</span>
          <WindowButtons scene={scene} />
        </header>
      )}
      <div className="window-body">{children}</div>
    </section>
  );
}

const FOLDERS = ['Documents', 'Downloads', 'Music', 'Pictures', 'Projects', 'Videos'];
const ICON_SIZES = { small: 38, medium: 54, large: 74 };

function Files({ scene }: { scene: Scene }) {
  const { fileManager } = scene.config.look;
  const names = [...(fileManager.hidden ? ['.config', '.local'] : []), ...FOLDERS];
  const size = fileManager.view === 'list' ? 20 : ICON_SIZES[fileManager.iconSize];
  return (
    <div className="files">
      <nav>
        {['Home', 'Desktop', 'Documents', 'Downloads', 'Bin'].map((name, i) => (
          <span key={name} className={i ? '' : 'current'}>
            {name}
          </span>
        ))}
      </nav>
      <div className={`files-${fileManager.view}`} {...spot('look.fileManager.view', 'File manager')}>
        {names.map((name) => (
          <span key={name}>
            <FolderSimple
              size={size}
              weight="fill"
              color="var(--p-folder)"
              {...spot('look.iconTheme', 'Icons')}
            />
            {name}
          </span>
        ))}
      </div>
    </div>
  );
}

const PROMPT_SIGNS: Record<string, string> = { fish: '>', zsh: '%', bash: '$' };

function Terminal({ scene }: { scene: Scene }) {
  const { config, context, colours } = scene;
  const { terminal, identity } = config;
  const user = config.users.live;
  const kernel = findComponent(config.system.kernel, 'kernel')?.name ?? 'Linux';
  const Prompt = ({ children }: { children?: ReactNode }) =>
    terminal.prompt === 'none' ? (
      <p>
        <b style={{ color: colours[2] }}>
          {user}@{identity.hostname}
        </b>
        :<b style={{ color: colours[4] }}>~</b>
        {PROMPT_SIGNS[terminal.shell] ?? '$'} {children}
      </p>
    ) : (
      <p>
        <b style={{ color: colours[6] }}>~</b>
        <br />
        <b style={{ color: colours[2] }}>❯</b> {children}
      </p>
    );
  const facts: Array<[string, string]> = [
    ['OS', `${identity.name} ${identity.version}`],
    ['Base', context.release.name],
    ['Kernel', kernel],
    ['Desktop', context.primary.name],
    ['Shell', terminal.shell],
    ['Font', config.look.fonts.mono],
  ];
  return (
    <div className="terminal" {...spot('terminal.emulator', 'Terminal')}>
      {terminal.fetch !== 'none' && (
        <>
          <Prompt>{terminal.fetch}</Prompt>
          <dl {...spot('terminal.fetch', 'System summary')}>
            {facts.map(([name, value]) => (
              <div key={name}>
                <dt style={{ color: colours[5] }}>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p>
            {colours.slice(0, 8).map((colour) => (
              <i key={colour} className="swatch" style={{ background: colour }} />
            ))}
          </p>
        </>
      )}
      {terminal.motd && <p className="motd">{terminal.motd}</p>}
      <Prompt>{terminal.replacements.includes('eza') ? 'eza' : 'ls'}</Prompt>
      <p>
        {FOLDERS.map((name) => (
          <b key={name} style={{ color: colours[4] }}>
            {name}{' '}
          </b>
        ))}
      </p>
      <Prompt>
        <i className="caret" />
      </Prompt>
    </div>
  );
}

function Settings({ scene }: { scene: Scene }) {
  return (
    <div className="settings">
      <h3>Appearance</h3>
      <div className="setting">
        <span>Dark style</span>
        <i className={`switch ${scene.dark ? 'on' : ''}`} />
      </div>
      <div className="setting">
        <span>Night light</span>
        <i className="switch" />
      </div>
      <div className="setting">
        <span>Accent colour</span>
        <span>
          {(['accent', 'secondary', 'green', 'blue', 'magenta'] as const).map((key) => (
            <i
              key={key}
              className="swatch round"
              style={{ background: scene.palette[key] }}
              {...spot('look.palette', 'Palette')}
            />
          ))}
        </span>
      </div>
      <div className="setting">
        <span>Text size</span>
        <i className="slider">
          <i />
        </i>
      </div>
      <div className="actions">
        <b className="p-button">Cancel</b>
        <b className="p-button main">Apply</b>
      </div>
    </div>
  );
}

const CLOCK = '10:24';
const Workspaces = ({ total }: { total: number }) => (
  <span className="workspaces" {...spot('shell.workspaces', 'Workspaces')}>
    {Array.from({ length: total }, (_, i) => (
      <i key={i} className={i ? '' : 'current'} />
    ))}
  </span>
);

const BAR_ICONS: Record<string, [Icon, string?]> = {
  tray: [CaretUp],
  volume: [SpeakerHigh, '64%'],
  network: [WifiHigh],
  battery: [BatteryHigh, '82%'],
  cpu: [Cpu, '7%'],
  memory: [Memory, '3.1G'],
  temperature: [Thermometer, '46°'],
  brightness: [Sun, '70%'],
  media: [MusicNotes, 'Paused'],
  power: [Power],
};
function BarModules({ ids, scene }: { ids: string[]; scene: Scene }) {
  const vertical = ['left', 'right'].includes(scene.config.shell.barPosition);
  return (
    <>
      {ids.map((id) => {
        if (id === 'workspaces') return <Workspaces key={id} total={scene.config.shell.workspaces} />;
        if (id === 'title') return vertical ? null : <span key={id}>Files</span>;
        if (id === 'clock') return <b key={id}>{CLOCK}</b>;
        const [Glyph, text] = BAR_ICONS[id] ?? [SquaresFour];
        return (
          <span key={id} className="module">
            <Glyph size={16} />
            {!vertical && text}
          </span>
        );
      })}
    </>
  );
}
const STATUS = ['network', 'volume', 'battery'];

const Panel = ({
  scene,
  className,
  children,
  path = 'shell.barPosition',
  label = 'Panel',
}: {
  scene: Scene;
  className: string;
  children: ReactNode;
  path?: Path;
  label?: string;
}) => (
  <div
    className={`panel ${scene.config.shell.barPosition} ${scene.config.shell.barFloating ? 'floating' : ''} ${className}`}
    {...spot(path, label)}
  >
    {children}
  </div>
);

function Bar({ scene }: { scene: Scene }) {
  const {
    config: { shell, identity },
    context,
  } = scene;
  const { preview, id } = context.primary;
  if (context.slots.bar === 'suite') return <Suite scene={scene} />;
  if (preview === 'tiled') {
    if (context.slots.bar === 'none') return null;
    return (
      <Panel scene={scene} className="split" path="shell.bar" label="Bar">
        <div>
          <BarModules ids={shell.barLeft} scene={scene} />
        </div>
        <div>
          <BarModules ids={shell.barCenter} scene={scene} />
        </div>
        <div>
          <BarModules ids={shell.barRight} scene={scene} />
        </div>
      </Panel>
    );
  }
  if (preview === 'topbar')
    return (
      <Panel scene={scene} className="split">
        <div>
          {id === 'gnome' ? <Workspaces total={Math.min(shell.workspaces, 4)} /> : <b>Applications</b>}
        </div>
        <div>
          <b>Sat 26 Dec {CLOCK}</b>
        </div>
        <div>
          <BarModules ids={STATUS} scene={scene} />
        </div>
      </Panel>
    );
  return (
    <Panel scene={scene} className="taskbar">
      <div>
        <span
          className="menu"
          style={{ background: 'var(--p-accent)', color: 'var(--p-accent-text)' }}
          title={identity.name}
        >
          <List size={18} weight="bold" />
        </span>
        {shell.pinned.map((app) => (
          <AppIcon key={app} id={app} scene={scene} size={Math.max(18, shell.barHeight - 12)} />
        ))}
      </div>
      <div>
        <BarModules ids={STATUS} scene={scene} />
        <b>{CLOCK}</b>
      </div>
    </Panel>
  );
}

function Suite({ scene }: { scene: Scene }) {
  const { shell } = scene.config;
  return (
    <div className="suite" {...spot('shell.suite', 'Complete shell')}>
      <div className="suite-bar">
        <SquaresFour size={20} weight="fill" />
        <Workspaces total={shell.workspaces} />
        <span className="suite-clock">
          10
          <br />
          24
        </span>
        <BarModules
          ids={['network', 'battery', 'power']}
          scene={{ ...scene, config: { ...scene.config, shell: { ...shell, barPosition: 'left' } } }}
        />
      </div>
      <div className="suite-media">
        <MusicNote size={26} weight="fill" />
        <div>
          <b>Now playing</b>
          <i className="slider">
            <i />
          </i>
        </div>
      </div>
    </div>
  );
}

function Dock({ scene }: { scene: Scene }) {
  const { shell, software } = scene.config;
  if (scene.context.slots.dock === 'none' || !hasDesktop(scene.context)) return null;
  const apps = [...new Set([...shell.pinned, ...software.apps.filter((id) => id !== 'firefox').slice(0, 4)])];
  return (
    <div
      className={`dock ${shell.dockPosition} ${shell.dockAutohide ? 'autohide' : ''}`}
      {...spot('shell.dock', 'Dock')}
    >
      {apps.map((id) => (
        <AppIcon key={id} id={id} scene={scene} size={shell.dockSize} />
      ))}
      <GridNine size={shell.dockSize * 0.62} />
    </div>
  );
}

const Launcher = ({ scene }: { scene: Scene }) => (
  <div className="launcher" {...spot('shell.launcher', 'Launcher')}>
    <div className="launcher-search">
      <MagnifyingGlass size={18} />
      <span>Search</span>
    </div>
    {[
      ['files', 'Files'],
      ['browser', 'Browser'],
      ['terminal', 'Terminal'],
      ['settings', 'Settings'],
    ].map(([id, name], i) => (
      <div key={id} className={i ? '' : 'current'}>
        <AppIcon id={id!} scene={scene} size={28} />
        {name}
      </div>
    ))}
  </div>
);

const Widget = () => (
  <div className="desk-widget" {...spot('shell.widgets', 'Widgets')}>
    <b>{CLOCK}</b>
    <span>Saturday 26 December</span>
    <span className="module">
      <Cpu size={16} />
      7%
    </span>
    <span className="module">
      <HardDrive size={16} />
      214 GB free
    </span>
  </div>
);

function Notification({ scene }: { scene: Scene }) {
  const place =
    scene.context.primary.preview === 'tiled' ? scene.config.shell.notificationPosition : 'top-right';
  return (
    <div className={`notification ${place}`} {...spot('shell.notifications', 'Notifications')}>
      <BellSimple size={22} weight="fill" color="var(--p-accent)" />
      <div>
        <b>Updates installed</b>
        <span>Restart when you are ready</span>
      </div>
    </div>
  );
}

export function DesktopPreview({ scene, focus = '' }: { scene: Scene; focus?: Path }) {
  const { config, context, palette, dark } = scene;
  if (!hasDesktop(context))
    return (
      <div className="console">
        <p>
          {config.identity.name} {config.identity.version} {config.identity.hostname} tty1
        </p>
        <p>
          {config.identity.hostname} login: <i className="caret" />
        </p>
      </div>
    );
  const tiled = context.primary.preview === 'tiled';
  const terminal = (
    <Window scene={scene} title="Terminal" app={context.slots.terminal} focused>
      <Terminal scene={scene} />
    </Window>
  );
  const files = (
    <Window scene={scene} title="Files" app={context.primary.files}>
      <Files scene={scene} />
    </Window>
  );
  const settings = (
    <Window scene={scene} title="Settings" app="settings">
      <Settings scene={scene} />
    </Window>
  );
  const edges = [
    context.slots.bar === 'suite'
      ? 'suite-space'
      : context.slots.bar !== 'none' || !tiled
        ? `bar-${config.shell.barPosition}`
        : '',
    tiled && context.slots.dock !== 'none' && !config.shell.dockAutohide
      ? `dock-${config.shell.dockPosition}`
      : '',
  ].join(' ');
  return (
    <div className={`desktop ${context.primary.preview}`} {...spot('look.wallpaper', 'Wallpaper')}>
      <Wallpaper wallpaper={config.look.wallpaper} palette={palette} dark={dark} />
      {config.shell.widgets.length > 0 && <Widget />}
      <div className={`${tiled ? `tiles ${config.shell.layout}` : 'floating-windows'} ${edges}`}>
        {tiled ? (
          <>
            {terminal}
            {files}
            {settings}
          </>
        ) : (
          <>
            {files}
            {settings}
            {terminal}
          </>
        )}
      </div>
      <Bar scene={scene} />
      <Dock scene={scene} />
      {focus === 'shell.launcher' && <Launcher scene={scene} />}
      {(focus.startsWith('shell.notif') || !tiled) && <Notification scene={scene} />}
    </div>
  );
}
