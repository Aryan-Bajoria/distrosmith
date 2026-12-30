import { ArrowRight } from '@phosphor-icons/react';
import { useEffect, useRef } from 'react';
import { fieldForPath, type Field } from '@distrosmith/engine';
import { defaultsFor, fieldsFor, isRemaster, modulesFor, pathsOf, useDerived } from '../state/derived.ts';
import { getEditor, surfaceForPath, useEditor } from '../state/editor.ts';
import { deepEqual, getPath } from '@distrosmith/core';
import { Button } from '../ui/controls.tsx';
import { FieldRow } from './FieldRow.tsx';

const groupsOf = (fields: Field[]): Array<[string, Field[]]> => [
  ...Map.groupBy(fields, ({ group }) => group),
];

const INDEXED_GROUPS = 5;
const sectionId = (group: string) => `section-${group.toLowerCase().replaceAll(' ', '-')}`;

/** Tells what else changed when a new base or desktop made earlier choices impossible. */
function Adjusted() {
  const notice = useEditor((state) => state.notice);
  const config = useEditor(({ history }) => history.present.state);
  if (!notice || notice.config !== config || notice.adjustments.length + notice.restored.length === 0)
    return null;
  return (
    <div className="issue suggestion" role="status">
      <div>
        {notice.adjustments.map(({ path, title, reason }) => (
          <p key={path}>
            <b>{title}.</b> {reason}.
          </p>
        ))}
        {notice.restored.length > 0 && (
          <p>
            <b>Your earlier choice is back:</b> {notice.restored.join(', ')}.
          </p>
        )}
      </div>
      <Button small kind="quiet" onClick={() => getEditor().update({ notice: undefined })}>
        Got it
      </Button>
    </div>
  );
}

export function ModuleEditor() {
  const { config, context, issues, recommendations } = useDerived();
  const { module, everything, opened, dismissed } = useEditor((state) => state);
  const heading = useRef<HTMLHeadingElement>(null);
  const modules = modulesFor(config);
  const index = Math.max(
    0,
    modules.findIndex(({ id }) => id === module),
  );
  const current = modules[index]!;
  const next = modules[index + 1];
  const shown = useRef(module);
  useEffect(() => {
    if (shown.current === module) return;
    shown.current = module;
    if (!getEditor().get().focus) heading.current?.scrollIntoView();
  }, [module]);

  const available = fieldsFor(current.id, context);
  const fields = available.filter(
    ({ level, path }) =>
      everything || level === 'basic' || issues.some((issue) => fieldForPath(issue.path)?.path === path),
  );
  const groups = groupsOf(fields);
  const hidden = available.length - fields.length;
  const paths = pathsOf(current.id);
  const differs = (reference: typeof config) =>
    paths.some((path) => !deepEqual(getPath(config, path), getPath(reference, path)));
  const defaults = defaultsFor(config);
  const open = (group: string, path: string) => {
    document.getElementById(sectionId(group))?.scrollIntoView();
    getEditor().update({ surface: surfaceForPath(path) ?? getEditor().get().surface });
  };
  return (
    <main className="editor" id="editor">
      <header>
        <h2 ref={heading} tabIndex={-1}>
          {current.label}
        </h2>
        <div className="row">
          {differs(opened) && (
            <Button
              small
              kind="quiet"
              onClick={() => getEditor().revert(paths, opened, `Undo all changes in ${current.label}`)}
            >
              Undo changes here
            </Button>
          )}
          {current.id !== 'base' && differs(defaults) && (
            <Button
              small
              kind="quiet"
              onClick={() => getEditor().revert(paths, defaults, `Reset ${current.label}`)}
            >
              Reset to defaults
            </Button>
          )}
        </div>
      </header>
      <Adjusted />
      {groups.length >= INDEXED_GROUPS && (
        <nav className="index" aria-label={`Sections of ${current.label}`}>
          {groups.map(([group, entries]) => (
            <button key={group} type="button" onClick={() => open(group, entries[0]!.path)}>
              {group}
            </button>
          ))}
        </nav>
      )}
      {isRemaster(config) && current.id === 'base' && (
        <div className="issue suggestion">
          <p>
            <b>Changing an existing image.</b> {config.base.image} keeps its own kernel, startup and
            installer. Look, software, files and scripts are applied to the system inside.
          </p>
          <Button
            small
            onClick={() =>
              getEditor().change(
                [
                  ['base.image', ''],
                  ['base.imageSystem', ''],
                ],
                'Build from packages',
              )
            }
          >
            Build from packages instead
          </Button>
        </div>
      )}
      {groups.map(([group, entries]) => (
        <section key={group} className="group" id={sectionId(group)} aria-label={group}>
          {!(entries.length === 1 && entries[0]!.label === group) && <h3>{group}</h3>}
          {entries.map((field) => (
            <FieldRow
              key={field.path}
              field={field}
              context={context}
              issues={issues.filter(({ path }) => fieldForPath(path)?.path === field.path)}
              recommendations={recommendations.filter(
                ({ id, changes }) =>
                  !dismissed.includes(id) && fieldForPath(changes[0]![0])?.path === field.path,
              )}
            />
          ))}
        </section>
      ))}
      <footer>
        {hidden > 0 && (
          <Button kind="quiet" onClick={() => getEditor().setEverything(true)}>
            Show {hidden} more {hidden === 1 ? 'option' : 'options'}
          </Button>
        )}
        {next ? (
          <Button
            onClick={() => {
              getEditor().goTo(next.id);
              window.scrollTo({ top: 0 });
            }}
          >
            {next.label}
            <ArrowRight aria-hidden />
          </Button>
        ) : (
          <Button kind="primary" onClick={() => getEditor().update({ view: 'build' })}>
            Build
            <ArrowRight aria-hidden />
          </Button>
        )}
      </footer>
    </main>
  );
}
