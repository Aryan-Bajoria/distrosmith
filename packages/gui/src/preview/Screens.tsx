import { ArrowRight, LockSimple, User } from '@phosphor-icons/react';
import { findComponent } from '@distrosmith/catalog';
import { liveEntries, minimumDisk } from '@distrosmith/iso';
import { BOOT_DIM } from '@distrosmith/theme';
import { Mark, Wallpaper } from './canvas.tsx';
import { spot } from './Desktop.tsx';
import type { Scene } from './scene.ts';

export function BootPreview({ scene }: { scene: Scene }) {
  const { config, palette, dark } = scene;
  const { bootMenu, wallpaper } = config.look;
  const entries = liveEntries(config).map(({ title }) => title);
  if (bootMenu.layout === 'text')
    return (
      <div className="console boot-text" {...spot('look.bootMenu.layout', 'Boot menu')}>
        <p>GNU GRUB</p>
        <div>
          {entries.map((entry, i) => (
            <p key={entry} className={i ? '' : 'current'}>
              {i ? ' ' : '*'}
              {entry}
            </p>
          ))}
        </div>
        <p>The highlighted entry will start in {bootMenu.timeout} s.</p>
      </div>
    );
  return (
    <div className={`boot ${bootMenu.layout}`} {...spot('look.bootMenu.background', 'Boot menu background')}>
      {bootMenu.background === 'wallpaper' && (
        <Wallpaper wallpaper={wallpaper} palette={palette} dark={dark} />
      )}
      {bootMenu.background === 'wallpaper' && <i className="boot-dim" style={{ opacity: BOOT_DIM }} />}
      <h3>{config.identity.name}</h3>
      <div className="boot-menu" {...spot('look.bootMenu.layout', 'Boot menu')}>
        {entries.map((entry, i) => (
          <p key={entry} className={i ? '' : 'current'}>
            {entry}
          </p>
        ))}
      </div>
      <small {...spot('look.bootMenu.timeout', 'Boot menu wait')}>Starts in {bootMenu.timeout} seconds</small>
    </div>
  );
}

export function SplashPreview({ scene }: { scene: Scene }) {
  const { style, mark } = scene.config.look.splash;
  if (style === 'none')
    return (
      <div className="console" {...spot('look.splash.style', 'Startup animation')}>
        <p>[ OK ] Mounted the root file system</p>
        <p>[ OK ] Started the device manager</p>
        <p>[ OK ] Reached the graphical interface</p>
      </div>
    );
  return (
    <div className="splash" {...spot('look.splash.style', 'Startup animation')}>
      {mark !== 'none' && (
        <div className={style === 'pulse' ? 'pulse' : ''} {...spot('look.splash.mark', 'Startup mark')}>
          <Mark id={mark} size={120} colour={scene.palette.accent} />
        </div>
      )}
      {style === 'spinner' && <i className="spinner" />}
      {style === 'bar' && (
        <i className="slider moving">
          <i />
        </i>
      )}
      {style === 'dots' && (
        <span className="dots">
          <i />
          <i />
          <i />
        </span>
      )}
    </div>
  );
}

export function LoginPreview({ scene }: { scene: Scene }) {
  const { config, context, palette, dark } = scene;
  const { greeter, wallpaper } = config.look;
  const manager = findComponent(context.slots.displayManager, 'displayManager')?.name;
  return (
    <div className={`login ${greeter.layout}`} {...spot('look.greeter.background', 'Login background')}>
      {greeter.background === 'wallpaper' && (
        <Wallpaper wallpaper={wallpaper} palette={palette} dark={dark} />
      )}
      {greeter.clock && (
        <div className="big-clock" {...spot('look.greeter.clock', 'Login clock')}>
          <b>10:24</b>
          <span>Saturday 26 December</span>
        </div>
      )}
      <div className="login-box" {...spot('look.greeter.layout', 'Login layout')}>
        {greeter.layout !== 'minimal' && (
          <span className="face">
            <User size={48} weight="fill" />
          </span>
        )}
        {greeter.userList ? (
          <b>{config.installer.user || config.users.live}</b>
        ) : (
          <span className="login-field">User name</span>
        )}
        <span className="login-field">
          Password
          <ArrowRight size={18} />
        </span>
        <small {...spot('desktop.primary', 'Environment')}>{context.primary.name}</small>
      </div>
      {manager && (
        <small className="corner" {...spot('system.displayManager', 'Login screen program')}>
          {manager}
        </small>
      )}
    </div>
  );
}

export function LockPreview({ scene }: { scene: Scene }) {
  const { config, palette, dark } = scene;
  const { lock, wallpaper } = config.look;
  return (
    <div className="lock" {...spot('look.lock.background', 'Lock screen background')}>
      {lock.background === 'wallpaper' && (
        <Wallpaper wallpaper={wallpaper} palette={palette} dark={dark} blur={lock.blur} />
      )}
      {lock.clock !== 'none' && (
        <div className={`big-clock ${lock.clock}`} {...spot('look.lock.clock', 'Lock screen clock')}>
          <b>10:24</b>
          <span>Saturday 26 December</span>
        </div>
      )}
      <div className="lock-entry" {...spot('shell.locker', 'Lock screen')}>
        <LockSimple size={20} weight="fill" />
        <span className="login-field">Password</span>
      </div>
      {lock.message && <p {...spot('look.lock.message', 'Lock screen message')}>{lock.message}</p>}
    </div>
  );
}

export function DiskPreview({ scene, installed }: { scene: Scene; installed: number }) {
  const { config } = scene;
  const { system, base, image, installer } = config;
  const parts = [
    {
      name: 'Startup files',
      detail: system.bootloader === 'grub' ? '1.3 GB' : '1 GB',
      size: 1,
      colour: 'var(--p-secondary)',
      path: 'system.bootloader',
    },
    ...(system.swap === 'file'
      ? [
          {
            name: 'Swap file',
            detail: `${system.swapSize} GB`,
            size: 1.4,
            colour: 'var(--p-muted)',
            path: 'system.swap',
          },
        ]
      : []),
    {
      name: base.model === 'immutable' ? 'System, read-only' : 'System',
      detail: `${system.filesystem}${system.encryption ? ', encrypted' : ''}`,
      size: 4,
      colour: 'var(--p-accent)',
      path: 'system.filesystem',
    },
    ...(base.model === 'immutable'
      ? [
          {
            name: 'Previous system',
            detail: 'Kept for going back',
            size: 3,
            colour: 'color-mix(in srgb, var(--p-accent) 55%, var(--p-bg))',
            path: 'base.model',
          },
        ]
      : []),
    {
      name: 'Your files',
      detail: 'The rest of the disk',
      size: 6,
      colour: 'var(--p-blue, var(--p-raised))',
      path: 'system.filesystem',
    },
  ];
  const facts: Array<[string, string]> = [
    ['Live session', image.live ? 'Starts from the USB stick' : 'Not included'],
    [
      'Installer',
      {
        graphical: 'Asks questions in a window',
        text: 'Asks questions on a console',
        unattended: `Erases ${installer.disk || 'the chosen disk'} without asking`,
        none: 'Not included',
      }[installer.mode],
    ],
    ['Smallest disk', `${minimumDisk(installed)} GB`],
    [
      'Starts on',
      [image.uefi && 'UEFI', image.bios && 'BIOS'].filter(Boolean).join(' and ') || 'Nothing yet',
    ],
  ];
  return (
    <div className="disk">
      <h3>After installing</h3>
      <div className="disk-bar">
        {parts.map(({ name, detail, size, colour, path }) => (
          <div key={name} style={{ flexGrow: size, '--part': colour }} {...spot(path, name)}>
            <i />
            <b>{name}</b>
            <span>{detail}</span>
          </div>
        ))}
      </div>
      <dl>
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
