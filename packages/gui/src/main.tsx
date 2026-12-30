import '@fontsource-variable/figtree';
import '@fontsource-variable/jetbrains-mono';
import './preview/fonts.ts';
import './styles/app.css';
import './styles/preview.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { api } from './state/api.ts';
import { storage } from './state/storage.ts';
import { Editor, setEditor } from './state/editor.ts';
import { browserProjects, serverProjects } from './state/projects.ts';

const root = createRoot(document.getElementById('root')!);

async function start(): Promise<void> {
  const host = await api.host().catch(() => undefined);
  const editor = await Editor.open(host ? serverProjects : browserProjects(storage), Boolean(host));
  setEditor(editor);
  if (host) {
    editor.update({ host });
    void api.releases().then(
      (detected) => editor.addReleases(detected),
      () => undefined,
    );
  }
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

start().catch((error: Error) =>
  root.render(
    <main className="failure">
      <h1>Distrosmith could not open</h1>
      <p>{error.message}</p>
    </main>,
  ),
);
