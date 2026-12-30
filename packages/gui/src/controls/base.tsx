import { DESKTOPS, DISTROS } from '@distrosmith/catalog';
import type { DistroId } from '@distrosmith/core';
import { desktopMatrix } from '@distrosmith/engine';
import { Check } from '@phosphor-icons/react';
import { useState } from 'react';
import { Logo } from '../preview/brands.tsx';
import { hashPassword } from '../state/password.ts';
import { useDerived } from '../state/derived.ts';
import { getEditor, useEditor } from '../state/editor.ts';
import { Button, Combobox, Dialog, Picker, TextInput, useAction } from '../ui/controls.tsx';
import { keyboardOptions, localeOptions, timezoneOptions } from './regions.ts';
import type { ViewProps } from './views.tsx';

const matrix = desktopMatrix(
  DISTROS,
  DESKTOPS.map(({ id }) => id),
);

export function DistroView({ value }: ViewProps<DistroId>) {
  const distros = useEditor((state) => state.distros);
  const choose = (id: DistroId) =>
    getEditor().change(
      [
        ['base.distro', id],
        [
          'base.release',
          distros.find((distro) => distro.id === id)!.releases.find(({ status }) => status === 'current')!
            .version,
        ],
      ],
      `Base ${id}`,
    );
  return (
    <div className="options distros" role="radiogroup" aria-label="Base distribution">
      {distros.map((distro) => (
        <label key={distro.id} className="option">
          <input
            type="radio"
            name="distro"
            checked={distro.id === value}
            onChange={() => choose(distro.id)}
          />
          <Logo id={distro.id} size={26} />
          <span className="option-text">
            <span className="option-label">{distro.name}</span>
            <span className="option-summary">{distro.goodFor}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

const STATUS = {
  current: 'Current',
  supported: 'Supported',
  provisional: 'New, not yet checked by Distrosmith',
  ended: 'No longer updated',
};
export function ReleaseView({ value, onChange, label }: ViewProps<string>) {
  const {
    context: { distro },
  } = useDerived();
  return (
    <Picker
      label={label}
      value={value}
      onChange={onChange}
      options={distro.releases.map((release) => ({
        value: release.version,
        label: release.name,
        summary: [
          STATUS[release.status],
          release.lts && 'long-term support',
          release.supportedUntil && `updates until ${release.supportedUntil}`,
        ]
          .filter(Boolean)
          .join(', '),
      }))}
    />
  );
}

export const LocaleView = ({ value, onChange, label }: ViewProps<string>) => (
  <Combobox label={label} value={value} onChange={onChange} options={localeOptions()} />
);
export const TimezoneView = ({ value, onChange, label }: ViewProps<string>) => (
  <Combobox label={label} value={value} onChange={onChange} options={timezoneOptions()} />
);
export const KeyboardView = ({ value, onChange, label }: ViewProps<string>) => (
  <Combobox label={label} value={value} onChange={onChange} options={keyboardOptions()} />
);

export function DesktopsView({ value, onChange }: ViewProps<string>) {
  const { context } = useDerived();
  const [table, setTable] = useState(false);
  const cells = matrix[context.distro.id]!;
  const desktops = [...DESKTOPS].sort((a, b) => Number(cells[b.id]!.ok) - Number(cells[a.id]!.ok));
  return (
    <div className="stack">
      <div className="options two" role="radiogroup" aria-label="Primary environment">
        {desktops.map((desktop) => (
          <label key={desktop.id} className="option">
            <input
              type="radio"
              name="desktop"
              checked={desktop.id === value}
              disabled={!cells[desktop.id]!.ok && desktop.id !== value}
              onChange={() => onChange(desktop.id)}
            />
            <span className="option-text">
              <span className="option-label">
                <Logo id={desktop.id} size={16} />
                {desktop.name}
                {cells[desktop.id]!.community && <span className="option-note">Community</span>}
              </span>
              <span className="option-summary">{cells[desktop.id]!.reason ?? desktop.summary}</span>
            </span>
          </label>
        ))}
      </div>
      <Button small onClick={() => setTable(true)}>
        Compare all distributions
      </Button>
      {table && <MatrixDialog onClose={() => setTable(false)} />}
    </div>
  );
}

function MatrixDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog wide title="Which environments each distribution offers" onClose={onClose}>
      <div className="scroll">
        <table className="matrix">
          <thead>
            <tr>
              <th scope="col">Newest release of each</th>
              {DISTROS.map(({ id, name, releases }) => (
                <th key={id} scope="col">
                  <Logo id={id} size={18} />
                  {name}
                  <small>{releases[0]!.version}</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {DESKTOPS.filter(({ id }) => id !== 'none').map(({ id, name }) => (
              <tr key={id}>
                <th scope="row">{name}</th>
                {DISTROS.map((distro) => {
                  const cell = matrix[distro.id]![id]!;
                  return (
                    <td key={distro.id} title={cell.reason}>
                      {cell.ok ? (
                        <>
                          <Check aria-label="Yes" weight="bold" />
                          {cell.community && <small>Community</small>}
                        </>
                      ) : (
                        <span className="no">No</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Dialog>
  );
}

export function PasswordView({ value, onChange }: ViewProps<string>) {
  const [password, setPassword] = useState('');
  const save = useAction(async () => {
    onChange(await hashPassword(password));
    setPassword('');
  });
  return (
    <div className="stack">
      <form
        className="entry"
        onSubmit={(event) => {
          event.preventDefault();
          void save.run();
        }}
      >
        <TextInput
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={setPassword}
          aria-label="Password"
          placeholder={value ? 'Set. Type to replace it' : ''}
        />
        <Button type="submit" disabled={!password || save.busy}>
          Set
        </Button>
      </form>
    </div>
  );
}
