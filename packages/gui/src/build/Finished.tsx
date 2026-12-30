import type { BuildState, UsbDrive, VmFirmware, VmTest } from '@distrosmith/builder';
import type { TaskState } from '@distrosmith/server';
import { useState } from 'react';
import { api } from '../state/api.ts';
import { getEditor, useEditor } from '../state/editor.ts';
import { Button, Dialog, Problem, SearchInput, Segmented, useAction } from '../ui/controls.tsx';
import { bytes, count, duration } from '../ui/format.ts';

const FILE_NAMES: Array<[RegExp, string]> = [
  [/\.iso$/, 'ISO image'],
  [/\.sha\d+$/, 'Checksum'],
  [/\.report\.md$/, 'Build report'],
  [/\.packages$/, 'Package list'],
  [/\.contents$/, 'File list'],
];
const describe = (name: string) => FILE_NAMES.find(([pattern]) => pattern.test(name))?.[1] ?? 'File';

function TestPanel({ id, task }: { id: string; task?: TaskState }) {
  const kvm = useEditor((state) => state.host?.kvm);
  const [firmware, setFirmware] = useState<VmFirmware>('uefi');
  const start = useAction((test: VmTest) => api.builds.test(id, test, firmware));
  const open = useAction(() => api.builds.open(id, firmware));
  const testing = task?.kind === 'vm' && task.status === 'running';
  const result = task?.kind === 'vm' ? task.result : undefined;
  return (
    <section className="stack">
      <h3>Test it</h3>
      <div className="line">
        <span>Start as on</span>
        <Segmented
          label="Firmware"
          value={firmware}
          onChange={setFirmware}
          options={[
            { value: 'uefi', label: 'Newer PCs (UEFI)' },
            { value: 'bios', label: 'Older PCs (BIOS)' },
          ]}
        />
      </div>
      <div className="row">
        <Button disabled={testing} onClick={() => void start.run('live')}>
          Check that it starts
        </Button>
        <Button disabled={testing} onClick={() => void start.run('install')}>
          Check that it installs
        </Button>
        <Button onClick={() => void open.run()}>Try it in a window</Button>
        {testing && <Button onClick={() => void api.builds.stop(id)}>Stop the test</Button>}
      </div>
      {!kvm && <p className="note">Without hardware virtualisation a start test takes 10 to 20 minutes.</p>}
      <Problem>{start.problem || open.problem}</Problem>
      {task?.kind === 'vm' && (
        <div role="status">
          {testing && <progress aria-label="Testing" />}
          <ul className="steps">
            {task.steps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ul>
          {result && (
            <p>
              {result.ok ? `Passed in ${duration(result.seconds)}.` : ''}
              {result.failedUnits.length > 0 &&
                ` These services did not start: ${result.failedUnits.join(', ')}.`}
            </p>
          )}
          <Problem>{task.status === 'failed' ? task.problem : ''}</Problem>
          {result?.screenshot && (
            <img
              className="screenshot"
              src={api.builds.screenshotAddress(id, result.seconds)}
              alt="The screen at the end of the test"
            />
          )}
        </div>
      )}
    </section>
  );
}

function UsbPanel({ id, task, size }: { id: string; task?: TaskState; size: number }) {
  const [drives, setDrives] = useState<UsbDrive[]>();
  const [chosen, setChosen] = useState<UsbDrive>();
  const look = useAction(async () => setDrives(await api.usb()));
  const write = useAction(async (drive: UsbDrive) => {
    await api.builds.writeToUsb(id, drive.path);
    setChosen(undefined);
  });
  const writing = task?.kind === 'usb' && task.status === 'running';
  return (
    <section className="stack">
      <h3>Put it on a USB stick</h3>
      <div>
        <Button onClick={() => void look.run()} disabled={look.busy || writing}>
          {drives ? 'Look again' : 'Find USB drives'}
        </Button>
      </div>
      {drives &&
        (drives.length ? (
          <ul className="rows">
            {drives.map((drive) => (
              <li key={drive.path}>
                <span>
                  <b>{drive.name}</b>
                  <small>
                    {bytes(drive.size)}, {drive.path}
                    {drive.size < size ? '. Too small' : ''}
                  </small>
                </span>
                <Button small disabled={writing || drive.size < size} onClick={() => setChosen(drive)}>
                  Write
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="note">No USB drive is connected.</p>
        ))}
      {task?.kind === 'usb' && (
        <div role="status">
          {writing && <progress value={task.progress} max={1} aria-label="Writing" />}
          <p>{task.steps.at(-1)}</p>
          <Problem>{task.problem}</Problem>
        </div>
      )}
      <Problem>{look.problem}</Problem>
      {chosen && (
        <Dialog title={`Erase ${chosen.name}?`} onClose={() => setChosen(undefined)}>
          <p>
            Everything on this {bytes(chosen.size)} drive ({chosen.path}) will be replaced by the image. This
            cannot be undone.
          </p>
          <Problem>{write.problem}</Problem>
          <div className="row">
            <Button kind="danger" disabled={write.busy} onClick={() => void write.run(chosen)}>
              Erase and write
            </Button>
            <Button onClick={() => setChosen(undefined)}>Keep the drive as it is</Button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

function ContentsDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [data, setData] = useState<{ files: Array<{ path: string; size: number }>; packages: string[] }>();
  const load = useAction(async () => {
    const [files, packages] = await Promise.all([api.builds.contents(id), api.builds.packages(id)]);
    setData({ files, packages });
  });
  if (!data && !load.busy && !load.problem) void load.run();
  const files = data?.files.filter(({ path }) => path.includes(query)).sort((a, b) => b.size - a.size) ?? [];
  const packages = data?.packages.filter((name) => name.includes(query)) ?? [];
  return (
    <Dialog wide title="Inside the image" onClose={onClose}>
      <SearchInput label="Find a file or package" value={query} onChange={setQuery} />
      <Problem>{load.problem}</Problem>
      <div className="inside">
        <section>
          <h3>{count(files.length, 'file')}</h3>
          <ul className="plain">
            {files.slice(0, 200).map(({ path, size }) => (
              <li key={path}>
                <code>{path}</code>
                <small>{bytes(size)}</small>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3>{count(packages.length, 'package')}</h3>
          <ul className="plain">
            {packages.slice(0, 500).map((name) => (
              <li key={name}>
                <code>{name}</code>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Dialog>
  );
}

export function Finished({ state, task }: { state: BuildState; task?: TaskState }) {
  const [inside, setInside] = useState(false);
  const { id, files, metrics } = state;
  const reopen = useAction(async () => getEditor().create(await api.builds.config(id)));
  return (
    <div className="finished">
      <section className="stack">
        <p>
          {bytes(metrics.iso ?? 0)}, built in{' '}
          {duration(((state.finishedAt ?? state.startedAt) - state.startedAt) / 1000)}. The system takes{' '}
          {bytes(metrics.installed ?? 0)} once installed.
        </p>
        <ul className="rows">
          {files.map(({ name, size }) => (
            <li key={name}>
              <span>
                <b>{describe(name)}</b>
                <small>
                  {name}, {bytes(size)}
                </small>
              </span>
              <a className="button small" href={api.builds.fileAddress(id, name)} download={name}>
                Save
              </a>
            </li>
          ))}
        </ul>
        <div className="row">
          <Button onClick={() => setInside(true)}>Look inside</Button>
          <Button onClick={() => void reopen.run()}>Make a new version from it</Button>
        </div>
        <Problem>{reopen.problem}</Problem>
      </section>
      <TestPanel id={id} task={task} />
      <UsbPanel id={id} task={task} size={metrics.iso ?? 0} />
      {inside && <ContentsDialog id={id} onClose={() => setInside(false)} />}
    </div>
  );
}
