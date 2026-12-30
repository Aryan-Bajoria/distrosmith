import {
  ArrowClockwise,
  ArrowCounterClockwise,
  CaretDown,
  ClockCounterClockwise,
  MagnifyingGlass,
  Moon,
  Sun,
} from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { BuildView } from './build/BuildView.tsx';
import { HistoryDialog } from './edit/HistoryDialog.tsx';
import { ModuleEditor } from './edit/ModuleEditor.tsx';
import { ModuleList } from './edit/ModuleList.tsx';
import { NewDialog, ProjectsDialog } from './edit/Projects.tsx';
import { SearchDialog } from './edit/Search.tsx';
import { Logo } from './preview/brands.tsx';
import { PreviewPane } from './preview/PreviewPane.tsx';
import { getEditor, useConfig, useEditor } from './state/editor.ts';
import { Button, IconButton, Segmented } from './ui/controls.tsx';
import { storage } from './state/storage.ts';

type DialogId = 'projects' | 'new' | 'search' | 'history';
const THEME = 'distrosmith:theme';

function useTheme() {
  const [dark, setDark] = useState(
    () =>
      (storage.getItem(THEME) ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) ===
      'dark',
  );
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [dark]);
  return {
    dark,
    toggle: () => {
      storage.setItem(THEME, dark ? 'light' : 'dark');
      setDark(!dark);
    },
  };
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  target.matches('input:not([type=radio], [type=checkbox], [type=range]), textarea');

function useShortcuts(open: (dialog: DialogId) => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const command = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (document.querySelector('dialog[open]')) return;
      if ((command && key === 'k') || (key === '/' && !command && !isTyping(event.target))) {
        event.preventDefault();
        open('search');
      }
      if (!command || isTyping(event.target)) return;
      if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) getEditor().redo();
        else getEditor().undo();
      }
      if (key === 'y') {
        event.preventDefault();
        getEditor().redo();
      }
      if (key === 's') {
        event.preventDefault();
        void getEditor().flush();
      }
    };
    const onLeave = () => void getEditor().flush();
    addEventListener('keydown', onKeyDown);
    addEventListener('pagehide', onLeave);
    return () => {
      removeEventListener('keydown', onKeyDown);
      removeEventListener('pagehide', onLeave);
    };
  }, [open]);
}

const SAVED = { saved: 'Saved', saving: 'Saving', failed: 'Not saved' };

function SaveState() {
  const { save, saveProblem } = useEditor((state) => state);
  if (save !== 'failed')
    return (
      <span className="save" role="status">
        {SAVED[save]}
      </span>
    );
  return (
    <span className="save failed" role="alert">
      {saveProblem}. Your work is still here.{' '}
      <Button small onClick={() => void getEditor().flush()}>
        Save again
      </Button>
    </span>
  );
}

export function App() {
  const [dialog, setDialog] = useState<DialogId>();
  const { dark, toggle } = useTheme();
  const { history, everything, view } = useEditor((state) => state);
  const { identity, base } = useConfig();
  useShortcuts(setDialog);
  const close = () => setDialog(undefined);
  return (
    <div className="app">
      <a className="skip" href="#editor">
        Skip to the options
      </a>
      <header className="bar">
        <h1>
          <button
            type="button"
            className="project"
            onClick={() => setDialog('projects')}
            aria-haspopup="dialog"
          >
            <Logo id={base.distro} size={22} />
            <span>{identity.name || 'Unnamed'}</span>
            <CaretDown aria-hidden />
          </button>
        </h1>
        <SaveState />
        <div className="row tools">
          <IconButton label="Undo" disabled={!history.past.length} onClick={getEditor().undo}>
            <ArrowCounterClockwise />
          </IconButton>
          <IconButton label="Redo" disabled={!history.future.length} onClick={getEditor().redo}>
            <ArrowClockwise />
          </IconButton>
          <IconButton label="All changes" onClick={() => setDialog('history')}>
            <ClockCounterClockwise />
          </IconButton>
        </div>
        <button type="button" className="find" onClick={() => setDialog('search')}>
          <MagnifyingGlass aria-hidden />
          <span>Find an option</span>
          <kbd>Ctrl K</kbd>
        </button>
        <Segmented
          label="How many options to show"
          value={everything ? 'all' : 'some'}
          onChange={(value) => getEditor().setEverything(value === 'all')}
          options={[
            { value: 'some', label: 'Essentials' },
            { value: 'all', label: 'Everything' },
          ]}
        />
        <IconButton label={dark ? 'Use the light interface' : 'Use the dark interface'} onClick={toggle}>
          {dark ? <Sun /> : <Moon />}
        </IconButton>
        <Button
          kind="primary"
          onClick={() => getEditor().update({ view: 'build' })}
          aria-current={view === 'build' ? 'page' : undefined}
        >
          Build
        </Button>
      </header>
      <ModuleList />
      {view === 'build' ? (
        <BuildView />
      ) : (
        <>
          <ModuleEditor />
          <PreviewPane />
        </>
      )}
      {dialog === 'projects' && <ProjectsDialog onClose={close} onNew={() => setDialog('new')} />}
      {dialog === 'new' && <NewDialog onClose={close} />}
      {dialog === 'search' && <SearchDialog onClose={close} />}
      {dialog === 'history' && <HistoryDialog onClose={close} />}
    </div>
  );
}
