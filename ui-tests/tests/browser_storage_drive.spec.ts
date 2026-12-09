import { Buffer } from 'buffer';
import { promises as fs } from 'fs';

import { expect, test } from '@jupyterlab/galata';

import {
  activateBrowserStorage,
  browserStorageBreadcrumbs,
  browserStorageItemLocator,
  browserStorageItemNames,
  closeDocument,
  createBrowserStorageItem,
  deleteDocument,
  documentEditor,
  documentTab,
  downloadBrowserStorageItem,
  enterBrowserStorageFolder,
  goToBrowserStorageRoot,
  openBrowserStorageItemWith,
  openFromPath,
  renameBrowserStorageItem,
  revertToCheckpoint,
  typeAndSaveDocument,
  uploadFiles
} from './browser_storage_utils';

const LEGACY_FILE = {
  name: 'file.txt',
  path: 'legacy/file.txt',
  last_modified: '2024-01-01T00:00:00.000Z',
  created: '2024-01-01T00:00:00.000Z',
  format: 'text',
  mimetype: 'text/plain',
  content: 'legacy',
  size: 6,
  writable: true,
  type: 'file'
};

test.describe('Browser Storage Drive', () => {
  test.beforeEach(async ({ page }) => {
    await activateBrowserStorage(page);
  });

  test('reports a missing path as not found', async ({ page }) => {
    await createBrowserStorageItem(page, 'File', 'notes.txt');

    await openFromPath(page, 'BrowserStorage:notes.txt');
    await expect(documentTab(page, 'notes.txt')).toBeVisible();

    // JupyterLab shows this message only for a 404 response error
    await openFromPath(page, 'BrowserStorage:missing.txt');
    const dialog = page.locator('.jp-Dialog');
    await expect(dialog.locator('.jp-Dialog-header')).toHaveText('Cannot open');
    await expect(dialog.locator('.jp-Dialog-body')).toHaveText(
      'Could not find path: BrowserStorage:missing.txt'
    );
  });

  test('saves a file under a new name', async ({ page }) => {
    await createBrowserStorageItem(page, 'File', 'notes.txt');
    await browserStorageItemLocator(page, 'notes.txt').dblclick();
    await typeAndSaveDocument(page, 'notes.txt', 'hello');

    // JupyterLab writes the new file only if its path rejects with a 404
    // response error
    await page.menu.clickMenuItem('File>Save Text As…');
    const dialog = page.locator('.jp-Dialog');
    await dialog.getByRole('textbox').fill('copy.txt');
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(documentEditor(page, 'copy.txt')).toHaveText('hello');
    await expect(browserStorageItemNames(page)).toHaveText([
      'copy.txt',
      'notes.txt'
    ]);
  });

  test('keeps the content of nested folders', async ({ page }) => {
    await createBrowserStorageItem(page, 'Folder', 'data');
    await enterBrowserStorageFolder(page, 'data');
    await createBrowserStorageItem(page, 'Folder', 'nested');
    await enterBrowserStorageFolder(page, 'nested');
    await expect(browserStorageBreadcrumbs(page)).toHaveText('/data/nested/');

    await createBrowserStorageItem(page, 'File', 'file.txt');
    await browserStorageItemLocator(page, 'file.txt').dblclick();
    await typeAndSaveDocument(page, 'file.txt', 'hello');
    await closeDocument(page, 'file.txt');

    // a listing has the direct children of the directory only
    await goToBrowserStorageRoot(page);
    await expect(browserStorageItemNames(page)).toHaveText(['data']);
    await renameBrowserStorageItem(page, 'data', 'archive');

    await page.reload();
    await activateBrowserStorage(page);
    await expect(browserStorageItemNames(page)).toHaveText(['archive']);
    await enterBrowserStorageFolder(page, 'archive');
    await expect(browserStorageItemNames(page)).toHaveText(['nested']);
    await enterBrowserStorageFolder(page, 'nested');
    await expect(browserStorageItemNames(page)).toHaveText(['file.txt']);
    await browserStorageItemLocator(page, 'file.txt').dblclick();
    await expect(documentEditor(page, 'file.txt')).toHaveText('hello');
  });

  test('lists a file with its size', async ({ page }) => {
    // 12 characters, 15 bytes
    const content = 'crème brûlée';

    await createBrowserStorageItem(page, 'File', 'notes.txt');
    const item = browserStorageItemLocator(page, 'notes.txt');
    await expect(item).toHaveAttribute('title', /^Size: 0 B$/m);

    await item.dblclick();
    await typeAndSaveDocument(page, 'notes.txt', content);

    await expect(item).toHaveAttribute('title', /^Size: 15 B$/m);
  });

  test('rejects a binary file opened as text', async ({ page }) => {
    // 0xff is not valid UTF-8
    const bytes = Buffer.from([0xff, 0xfe, 0x00]);

    await uploadFiles(page, [
      {
        base64: bytes.toString('base64'),
        mimeType: 'application/octet-stream',
        name: 'data.bin',
        size: bytes.length
      }
    ]);
    await openBrowserStorageItemWith(page, 'data.bin', 'Editor');

    const dialog = page.locator('.jp-Dialog');
    await expect(dialog.locator('.jp-Dialog-header')).toHaveText(
      'File Load Error for data.bin'
    );
    await expect(dialog.locator('.jp-Dialog-body')).toHaveText(
      'data.bin is not UTF-8 encoded'
    );
    await dialog.getByRole('button', { name: 'Close' }).click();

    // the file keeps its content
    const download = await downloadBrowserStorageItem(page, 'data.bin');
    expect(await fs.readFile(await download.path())).toEqual(bytes);
  });

  test('keeps percent signs in file names', async ({ page }) => {
    const name = '100% sure %41.txt';

    await createBrowserStorageItem(page, 'File', name);
    await browserStorageItemLocator(page, name).dblclick();
    await typeAndSaveDocument(page, name, 'sure');
    await typeAndSaveDocument(page, name, ' thing');
    await closeDocument(page, name);

    await browserStorageItemLocator(page, name).dblclick();
    await expect(documentEditor(page, name)).toHaveText('sure thing');

    // each save makes a checkpoint: go back to the one of the first save
    await revertToCheckpoint(page, 1);
    await expect(documentEditor(page, name)).toHaveText('sure');
    await closeDocument(page, name);

    await renameBrowserStorageItem(page, name, '50%.txt');
    await expect(browserStorageItemNames(page)).toHaveText(['50%.txt']);

    await page.reload();
    await activateBrowserStorage(page);
    await expect(browserStorageItemNames(page)).toHaveText(['50%.txt']);
    await browserStorageItemLocator(page, '50%.txt').dblclick();
    await expect(documentEditor(page, '50%.txt')).toHaveText('sure');
  });

  test.describe('with an older JupyterLite storage', () => {
    test.use({
      storageState: async ({ baseURL }, use) => {
        await use(legacyStorageState(new URL(baseURL!).origin));
      }
    });

    test('handles a directory that has files and no entry of its own', async ({
      page
    }) => {
      await openFromPath(page, 'BrowserStorage:legacy');
      await expect(browserStorageBreadcrumbs(page)).toHaveText('/legacy/');
      await expect(browserStorageItemNames(page)).toHaveText(['file.txt']);

      await browserStorageItemLocator(page, 'file.txt').dblclick();
      await expect(documentEditor(page, 'file.txt')).toHaveText('legacy');

      await createBrowserStorageItem(page, 'File', 'new.txt');
      await browserStorageItemLocator(page, 'new.txt').dblclick();
      await expect(documentTab(page, 'new.txt')).toBeVisible();

      // leave the directory first: the file browser shows an error dialog
      // when the directory that it shows goes away
      await goToBrowserStorageRoot(page);
      await deleteDocument(page, 'new.txt');
      await deleteDocument(page, 'file.txt');

      // the directory goes away with its last file
      await openFromPath(page, 'BrowserStorage:legacy');
      const dialog = page.locator('.jp-Dialog');
      await expect(dialog.locator('.jp-Dialog-header')).toHaveText(
        'Cannot open'
      );
      await expect(dialog.locator('.jp-Dialog-body')).toHaveText(
        'Could not find path: BrowserStorage:legacy'
      );
    });
  });
});

/**
 * The storage of the drive, with a file below a directory that has no entry.
 *
 * Older JupyterLite versions stored files below directories that only existed
 * on the server.
 */
function legacyStorageState(origin: string) {
  const store = (name: string, records: object[] = []) => ({
    name,
    autoIncrement: false,
    indexes: [],
    records
  });

  return {
    cookies: [],
    origins: [
      {
        origin,
        localStorage: [],
        indexedDB: [
          {
            name: 'JupyterLab Browser Storage',
            version: 4,
            stores: [
              store('checkpoints'),
              store('counters'),
              store('files', [{ key: LEGACY_FILE.path, value: LEGACY_FILE }]),
              store('local-forage-detect-blob-support')
            ]
          }
        ]
      }
    ]
  };
}
