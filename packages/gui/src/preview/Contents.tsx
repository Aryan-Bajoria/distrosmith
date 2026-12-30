import { componentsOf } from '@distrosmith/catalog';
import { CaretRight } from '@phosphor-icons/react';
import { useState } from 'react';
import { api, type PackageCheck } from '../state/api.ts';
import { useDerived, useLastChange } from '../state/derived.ts';
import { getEditor, useEditor } from '../state/editor.ts';
import { Button, Problem, SearchInput, useAction } from '../ui/controls.tsx';
import { bytes, count, megabytes } from '../ui/format.ts';

const nameOf = new Map(
  ['app', 'support'].flatMap((kind) => componentsOf(kind as 'app').map(({ id, name }) => [id, name])),
);

/** Compares the plan with the distribution's real package list. */
function RealCheck() {
  const [result, setResult] = useState<PackageCheck & { of: unknown }>();
  const { config } = useDerived();
  const check = useAction(async () => setResult({ ...(await api.packages.check(config)), of: config }));
  const current = result?.of === config ? result : undefined;
  return (
    <div className="stack">
      <Button onClick={() => void check.run()} disabled={check.busy}>
        {check.busy ? 'Reading the package list' : 'Check against the real package list'}
      </Button>
      <Problem>{check.problem}</Problem>
      {current && (
        <div className="note" role="status">
          <p>
            {current.missing.length
              ? `${count(current.missing.length, 'package')} could not be found.`
              : `All ${current.direct} chosen packages exist.`}{' '}
            With everything they need: {count(current.packages.length, 'package')}, {bytes(current.download)}{' '}
            to download, {bytes(current.installed)} installed.
          </p>
          {current.missing.map(({ name, suggestions }) => (
            <p key={name}>
              <code>{name}</code> is not offered
              {suggestions.length ? `. Similar: ${suggestions.join(', ')}` : ''}
            </p>
          ))}
          {current.transitional.map(({ name, use }) => (
            <p key={name}>
              <code>{name}</code> has been replaced by {use.join(', ')}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

export function Contents() {
  const { resolution } = useDerived();
  const online = useEditor((state) => state.online);
  const [query, setQuery] = useState('');
  const wanted = query.toLowerCase();
  const entries = resolution.selections
    .map((selection) => ({
      ...selection,
      packages: resolution.packages.filter(({ reason }) => reason === selection.component.name),
    }))
    .filter(
      ({ component, packages }) =>
        !wanted ||
        component.name.toLowerCase().includes(wanted) ||
        packages.some(({ name }) => name.includes(wanted)),
    );
  const own = resolution.packages.filter(
    ({ reason, name }) =>
      !resolution.selections.some(({ component }) => component.name === reason) && name.includes(wanted),
  );
  return (
    <div className="contents">
      <SearchInput label="Find in this system" value={query} onChange={setQuery} />
      <ul>
        {entries.map(({ component, reason, path, automatic, packages }) => (
          <li key={`${component.kind}/${component.id}`}>
            <details>
              <summary>
                <CaretRight aria-hidden />
                <b>{component.name}</b>
                <small>{component.size ? megabytes(component.size) : ''}</small>
              </summary>
              <p>
                {component.summary}. {automatic ? `Included for ${reason}` : reason}.
              </p>
              {packages.length > 0 && (
                <p>
                  <code>
                    {packages
                      .map(({ source, name }) => (source === 'repo' ? name : `${source}:${name}`))
                      .join(' ')}
                  </code>
                </p>
              )}
              {component.requires && (
                <p>Needs {component.requires.map((id) => nameOf.get(id) ?? id).join(', ')}</p>
              )}
              <Button small onClick={() => getEditor().reveal(path)}>
                Change
              </Button>
            </details>
          </li>
        ))}
        {own.length > 0 && (
          <li>
            <details>
              <summary>
                <CaretRight aria-hidden />
                <b>Base system and settings</b>
                <small>{count(own.length, 'package')}</small>
              </summary>
              <p>
                <code>{own.map(({ name }) => name).join(' ')}</code>
              </p>
            </details>
          </li>
        )}
      </ul>
      {entries.length + own.length === 0 && <p className="note">Nothing in this system matches “{query}”.</p>}
      {online && <RealCheck />}
    </div>
  );
}

/** Problems across the whole project, worst first. Advice is left to the option it is about. */
export function Attention() {
  const { issues } = useDerived();
  const problems = issues.filter(({ severity }) => severity !== 'advice');
  if (!problems.length) return <p className="note">Ready to build.</p>;
  return (
    <section className="attention">
      <h3>{problems[0]!.severity === 'error' ? 'Fix before building' : 'Worth a look'}</h3>
      <ul>
        {problems.map((issue) => (
          <li key={issue.id}>
            <button type="button" className={issue.severity} onClick={() => getEditor().reveal(issue.path)}>
              {issue.title}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const list = (names: string[], limit = 4) =>
  names.length > limit
    ? `${names.slice(0, limit).join(', ')} and ${names.length - limit} more`
    : names.join(', ');

/** What the last change did to the size and, for people who asked to see everything, to the packages. */
function LastChange() {
  const everything = useEditor((state) => state.everything);
  const change = useLastChange();
  if (!change || change.added.length + change.removed.length === 0) return null;
  const { label, added, removed, sizeDelta } = change;
  const size = sizeDelta && `${megabytes(Math.abs(sizeDelta))} ${sizeDelta > 0 ? 'larger' : 'smaller'}`;
  const packages = everything && [
    added.length > 0 && `adds ${list(added)}`,
    removed.length > 0 && `removes ${list(removed)}`,
  ];
  const effects = [size, ...(packages || [])].filter(Boolean);
  if (!effects.length) return null;
  return (
    <p className="note" role="status">
      <b>{label}:</b> {effects.join(', ')}.
    </p>
  );
}

export function Totals() {
  const {
    resolution: { estimate, packages },
  } = useDerived();
  const everything = useEditor((state) => state.everything);
  return (
    <div className="totals">
      <dl>
        <div>
          <dt>ISO file</dt>
          <dd>about {megabytes(estimate.image)}</dd>
        </div>
        <div>
          <dt>Installed</dt>
          <dd>about {megabytes(estimate.installed)}</dd>
        </div>
        {everything && (
          <div>
            <dt>Chosen packages</dt>
            <dd>{packages.length}</dd>
          </div>
        )}
      </dl>
      <LastChange />
    </div>
  );
}
