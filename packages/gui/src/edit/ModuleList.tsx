import { modulesFor, moduleOf, useDerived } from '../state/derived.ts';
import { getEditor, useEditor } from '../state/editor.ts';
import { count } from '../ui/format.ts';

export function ModuleList() {
  const { config, context, issues } = useDerived();
  const module = useEditor((state) => state.module);
  const view = useEditor((state) => state.view);
  const problems = issues.filter(({ severity }) => severity !== 'advice');
  return (
    <nav className="modules" aria-label="Parts of the distribution">
      {modulesFor(config).map(({ id, label, summary }) => {
        const own = problems.filter(({ path }) => moduleOf(path) === id);
        const blocking = own.some(({ severity }) => severity === 'error');
        return (
          <button
            key={id}
            type="button"
            aria-current={view === 'edit' && module === id ? 'page' : undefined}
            onClick={() => getEditor().goTo(id)}
          >
            <b>{label}</b>
            <small>{summary(context)}</small>
            {own.length > 0 && (
              <span className={blocking ? 'blocking' : 'checking'}>
                {blocking ? `${count(own.length, 'thing')} to fix` : `${count(own.length, 'thing')} to check`}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
