import { search, type SearchHit } from '@distrosmith/engine';
import { useMemo, useState, type KeyboardEvent } from 'react';
import { useDerived } from '../state/derived.ts';
import { getEditor } from '../state/editor.ts';
import { Button, Dialog, SearchInput } from '../ui/controls.tsx';

export function SearchDialog({ onClose }: { onClose: () => void }) {
  const { context } = useDerived();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const hits = useMemo(() => search(query, context, 24), [query, context]);
  const open = (hit?: SearchHit) => {
    if (!hit) return;
    onClose();
    setTimeout(() => getEditor().reveal(hit.path));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const move = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (move) {
      event.preventDefault();
      setActive((active + move + hits.length) % Math.max(1, hits.length));
    }
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      open(hits[active]);
    }
  };
  return (
    <Dialog title="Find an option" onClose={onClose}>
      <div onKeyDown={onKeyDown}>
        <SearchInput
          data-autofocus
          label="Name of an option, program or setting"
          value={query}
          onChange={(text) => {
            setQuery(text);
            setActive(0);
          }}
          role="combobox"
          aria-expanded
          aria-controls="search-results"
          aria-activedescendant={hits[active] ? `hit-${active}` : undefined}
        />
        <ul id="search-results" className="hits-list" role="listbox" aria-label="Results">
          {hits.map((hit, i) => (
            <li
              key={`${hit.path}/${hit.value ?? ''}`}
              id={`hit-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => setActive(i)}
              onClick={() => open(hit)}
            >
              <span>
                <b>{hit.title}</b>
                <small>{hit.detail}</small>
              </span>
              <small>
                {hit.moduleLabel}
                {hit.hidden ? ', not used here' : ''}
              </small>
            </li>
          ))}
        </ul>
        {query && hits.length === 0 && (
          <p className="note">
            No option matches “{query}”.{' '}
            <Button
              small
              onClick={() => {
                onClose();
                setTimeout(() => getEditor().reveal('software.packages'));
              }}
            >
              Look for a package instead
            </Button>
          </p>
        )}
      </div>
    </Dialog>
  );
}
