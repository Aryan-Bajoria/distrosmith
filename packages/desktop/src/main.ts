import { writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { createApp, resolvePaths } from '@distrosmith/server';
import { BrowserWindow, Menu, app, dialog, shell } from 'electron';

const BACKGROUND = '#f3f4f2';

async function open(): Promise<void> {
  const { server, token } = createApp({ paths: resolvePaths(), assets: join(app.getAppPath(), 'dist/gui') });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 400,
    minHeight: 480,
    title: 'Distrosmith',
    backgroundColor: BACKGROUND,
    autoHideMenuBar: true,
    icon: join(app.getAppPath(), 'packages/desktop/assets/icon.png'),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  // The window only ever shows the interface; links open in the browser.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin !== origin) event.preventDefault();
  });
  window.webContents.session.setPermissionRequestHandler((_, permission, decide) =>
    decide(permission === 'clipboard-sanitized-write'),
  );
  await window.loadURL(`${origin}/?token=${token}`);
  const picture = process.env.DISTROSMITH_SCREENSHOT;
  if (picture)
    setTimeout(
      () =>
        void window.webContents.capturePage().then((image) => {
          writeFileSync(picture, image.toPNG());
          app.quit();
        }),
      2500,
    );
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'editMenu' }, { role: 'viewMenu' }]));
  void app
    .whenReady()
    .then(open)
    .catch((error: Error) => {
      dialog.showErrorBox('Distrosmith could not start', error.message);
      app.quit();
    });
} else app.quit();
