import { Buffer } from 'buffer';

import { expect, type IJupyterLabPageFixture } from '@jupyterlab/galata';
import type { Contents } from '@jupyterlab/services';
import type { Download, Locator } from '@playwright/test';

export type UploadFile = Readonly<{
  base64: string;
  mimeType: string;
  name: string;
  size: number;
}>;

type UploadContentsModel = Pick<
  Contents.IModel,
  'content' | 'format' | 'path' | 'size' | 'type'
>;

const BROWSER_STORAGE_TOOLBAR_SELECTOR = '#jp-browserstorage-toolbar';

function toBrowserStoragePath(path: string): string {
  return path.startsWith('BrowserStorage:') ? path : `BrowserStorage:${path}`;
}

function toBrowserStorageLocalPath(path: string): string {
  return toBrowserStoragePath(path).replace(/^BrowserStorage:/, '');
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function browserStorageRoot(page: IJupyterLabPageFixture): Locator {
  return page
    .locator(BROWSER_STORAGE_TOOLBAR_SELECTOR)
    .locator('xpath=ancestor::*[contains(@class, "jp-FileBrowser")][1]');
}

function browserStorageTab(page: IJupyterLabPageFixture): Locator {
  return page.getByRole('tab', { name: 'Browser Storage' });
}

export function browserStorageItemLocator(
  page: IJupyterLabPageFixture,
  name: string
): Locator {
  return browserStorageRoot(page).getByRole('listitem', {
    name: new RegExp(`^Name: ${escapeRegExp(name)}(?:$|\\s|\\n)`)
  });
}

export async function createBrowserStorageDirectory(
  page: IJupyterLabPageFixture
): Promise<string> {
  return page.evaluate(async () => {
    const app = (window as any).galata.app;
    await app.serviceManager.ready;

    const manager = app.serviceManager.contents as any;
    const drive = manager._additionalDrives.get('BrowserStorage');
    if (!drive) {
      throw new Error('BrowserStorage drive not found');
    }

    const model = await drive.newUntitled({ type: 'directory' });
    return `BrowserStorage:${model.path}`;
  });
}

export async function deleteBrowserStoragePath(
  page: IJupyterLabPageFixture,
  path: string
): Promise<void> {
  const targetPath = toBrowserStoragePath(path);
  await page.evaluate(async filePath => {
    const app = (window as any).galata.app;
    await app.serviceManager.ready;
    await app.serviceManager.contents.delete(filePath);
  }, targetPath);
}

export async function activateBrowserStorage(
  page: IJupyterLabPageFixture
): Promise<void> {
  const tab = browserStorageTab(page);

  if ((await tab.getAttribute('aria-selected')) !== 'true') {
    await tab.click();
  }

  await expect(page.locator(BROWSER_STORAGE_TOOLBAR_SELECTOR)).toBeVisible();
  await expect(browserStorageRoot(page)).toBeVisible();
}

export async function clearBrowserStorageDrive(
  page: IJupyterLabPageFixture
): Promise<void> {
  await page.evaluate(async () => {
    const app = (window as any).galata.app;
    await app.serviceManager.ready;

    const manager = app.serviceManager.contents as any;
    const drive = manager._additionalDrives.get('BrowserStorage');
    if (!drive) {
      throw new Error('BrowserStorage drive not found');
    }

    await drive.clearStorage();
  });
}

export async function isBrowserStorageFileListedInBrowser(
  page: IJupyterLabPageFixture,
  name: string
): Promise<boolean> {
  await activateBrowserStorage(page);
  return (await browserStorageItemLocator(page, name).count()) > 0;
}

async function openBrowserStorageDirectory(
  page: IJupyterLabPageFixture,
  directoryPath: string
): Promise<void> {
  await activateBrowserStorage(page);

  const homeButton = browserStorageRoot(page)
    .locator('.jp-FileBrowser-crumbs span')
    .first();
  if (await homeButton.count()) {
    await homeButton.click();
    await page.waitForTimeout(200);
  }

  for (const segment of directoryPath.split('/').filter(Boolean)) {
    const directory = browserStorageItemLocator(page, segment);
    await expect(directory).toBeVisible();
    await directory.dblclick();
    await browserStorageRoot(page)
      .getByText(`/${segment}/`, { exact: true })
      .waitFor();
    await page.waitForTimeout(200);
  }
}

export async function openBrowserStorageItem(
  page: IJupyterLabPageFixture,
  path: string
): Promise<void> {
  const localPath = toBrowserStorageLocalPath(path);
  const parts = localPath.split('/').filter(Boolean);
  const name = parts.pop();

  if (!name) {
    throw new Error(`Invalid BrowserStorage path: ${path}`);
  }

  await openBrowserStorageDirectory(page, parts.join('/'));

  const item = browserStorageItemLocator(page, name);
  await expect(item).toBeVisible();
  await item.dblclick();
}

export async function chooseFilesForUpload(
  page: IJupyterLabPageFixture,
  files: UploadFile[]
): Promise<void> {
  await activateBrowserStorage(page);

  const uploadButton = page.locator('#jp-browserstorage-toolbar .jp-id-upload');
  await expect(uploadButton).toBeVisible();

  const [fileChooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    uploadButton.click()
  ]);

  await fileChooser.setFiles(
    files.map(file => ({
      buffer: Buffer.from(file.base64, 'base64'),
      mimeType: file.mimeType,
      name: file.name
    }))
  );
}

export async function uploadFiles(
  page: IJupyterLabPageFixture,
  files: UploadFile[]
): Promise<void> {
  await chooseFilesForUpload(page, files);
  const progressBar = page.locator('.jp-Statusbar-ProgressBar-progress-bar');

  for (const file of files) {
    await expect
      .poll(async () => {
        const isListed = await isBrowserStorageFileListedInBrowser(
          page,
          file.name
        );
        const isProgressHidden = !(await progressBar
          .isVisible()
          .catch(() => false));

        return isListed && isProgressHidden;
      })
      .toBeTruthy();
  }
}

export async function getFileModel(
  page: IJupyterLabPageFixture,
  path: string,
  format?: 'json' | 'text' | 'base64'
): Promise<UploadContentsModel> {
  const targetPath = toBrowserStoragePath(path);

  return page.evaluate(
    async options => {
      await (window as any).galata.app.serviceManager.ready;
      const model = await (
        window as any
      ).galata.app.serviceManager.contents.get(options.path, {
        content: true,
        format: options.format
      });
      return {
        content: model.content,
        format: model.format,
        path: model.path,
        size: model.size,
        type: model.type
      };
    },
    { path: targetPath, format }
  );
}

export async function getNotebookSource(
  page: IJupyterLabPageFixture,
  path: string
): Promise<string> {
  const model = await getFileModel(page, path);
  return normalizeNotebookSource((model.content as any).cells[0].source);
}

export function normalizeNotebookSource(source: string | string[]): string {
  return Array.isArray(source) ? source.join('') : source;
}

export async function openAndGetEditorContent(
  page: IJupyterLabPageFixture,
  path: string
): Promise<string> {
  await openBrowserStorageItem(page, path);

  await page.waitForSelector('.jp-FileEditor');
  const editor = page.locator('.jp-FileEditor').getByRole('textbox').last();

  await editor.click();
  await editor.press('Control+A');
  await editor.press('Control+C');

  try {
    await page.context().grantPermissions(['clipboard-read']);
  } catch {
    // Firefox does not support clipboard-read but does not need it either.
  }

  return page.evaluate(() => navigator.clipboard.readText());
}

export async function openAndGetNotebookCellSource(
  page: IJupyterLabPageFixture,
  path: string,
  cellIndex: number = 0
): Promise<string> {
  await openBrowserStorageItem(page, path);

  await page.waitForSelector('.jp-NotebookPanel');
  return page.notebook.getCellTextInput(cellIndex);
}

function menuItem(page: IJupyterLabPageFixture, label: string): Locator {
  return page.locator('.lm-Menu').getByText(label, { exact: true });
}

async function enterBrowserStorageItemName(
  page: IJupyterLabPageFixture,
  name: string
): Promise<void> {
  const editor = browserStorageRoot(page).locator('.jp-DirListing-editor');
  await editor.fill(name);
  await editor.press('Enter');
  await expect(browserStorageItemLocator(page, name)).toBeVisible();
}

export function browserStorageItemNames(page: IJupyterLabPageFixture): Locator {
  return browserStorageRoot(page).locator('.jp-DirListing-itemText');
}

export function browserStorageBreadcrumbs(
  page: IJupyterLabPageFixture
): Locator {
  return browserStorageRoot(page).locator('.jp-FileBrowser-crumbs');
}

/**
 * Create a file or a folder in the current directory with the context menu.
 */
export async function createBrowserStorageItem(
  page: IJupyterLabPageFixture,
  type: 'File' | 'Folder',
  name: string
): Promise<void> {
  await browserStorageRoot(page)
    .locator('.jp-DirListing-content')
    .click({ button: 'right' });
  await menuItem(page, `New ${type}`).click();
  await enterBrowserStorageItemName(page, name);
}

export async function renameBrowserStorageItem(
  page: IJupyterLabPageFixture,
  name: string,
  newName: string
): Promise<void> {
  await browserStorageItemLocator(page, name).click({ button: 'right' });
  await menuItem(page, 'Rename').click();
  await enterBrowserStorageItemName(page, newName);
}

export async function openBrowserStorageItemWith(
  page: IJupyterLabPageFixture,
  name: string,
  factory: string
): Promise<void> {
  await browserStorageItemLocator(page, name).click({ button: 'right' });
  await menuItem(page, 'Open With').click();
  await menuItem(page, factory).click();
}

export async function downloadBrowserStorageItem(
  page: IJupyterLabPageFixture,
  name: string
): Promise<Download> {
  await browserStorageItemLocator(page, name).click({ button: 'right' });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    menuItem(page, 'Download').click()
  ]);
  return download;
}

export async function enterBrowserStorageFolder(
  page: IJupyterLabPageFixture,
  name: string
): Promise<void> {
  await browserStorageItemLocator(page, name).dblclick();
  await expect(browserStorageBreadcrumbs(page)).toHaveText(
    new RegExp(`/${escapeRegExp(name)}/$`)
  );
}

export async function goToBrowserStorageRoot(
  page: IJupyterLabPageFixture
): Promise<void> {
  await browserStorageRoot(page).locator('.jp-BreadCrumbs-home').click();
  await expect(browserStorageBreadcrumbs(page)).toHaveText('/');
}

/**
 * Submit a path, with its drive name, to "File > Open from Path…".
 */
export async function openFromPath(
  page: IJupyterLabPageFixture,
  path: string
): Promise<void> {
  await page.menu.clickMenuItem('File>Open from Path…');
  const dialog = page.locator('.jp-Dialog');
  await dialog.getByLabel('Path').fill(path);
  await dialog.getByRole('button', { name: 'Open' }).click();
}

export function documentTab(
  page: IJupyterLabPageFixture,
  name: string
): Locator {
  return page.getByRole('main').getByRole('tab', { name, exact: true });
}

export function documentEditor(
  page: IJupyterLabPageFixture,
  name: string
): Locator {
  return page
    .getByRole('main')
    .getByRole('tabpanel', { name, exact: true })
    .getByRole('textbox');
}

export async function typeAndSaveDocument(
  page: IJupyterLabPageFixture,
  name: string,
  text: string
): Promise<void> {
  const tab = documentTab(page, name);
  await documentEditor(page, name).click();
  await page.keyboard.type(text);
  await expect(tab).toHaveClass(/jp-mod-dirty/);
  await page.keyboard.press('ControlOrMeta+s');
  await expect(tab).not.toHaveClass(/jp-mod-dirty/);
}

export async function closeDocument(
  page: IJupyterLabPageFixture,
  name: string
): Promise<void> {
  const tab = documentTab(page, name);
  await tab.locator('.lm-TabBar-tabCloseIcon').click();
  await expect(tab).toHaveCount(0);
}

/**
 * Delete the file of an open text document with the context menu of its tab.
 */
export async function deleteDocument(
  page: IJupyterLabPageFixture,
  name: string
): Promise<void> {
  const tab = documentTab(page, name);
  await tab.click({ button: 'right' });
  await menuItem(page, 'Delete Text').click();
  await page
    .locator('.jp-Dialog')
    .getByRole('button', { name: 'Delete' })
    .click();
  await expect(tab).toHaveCount(0);
}

/**
 * Revert the current document with "File > Revert Text to Checkpoint…".
 *
 * JupyterLab lists the checkpoints of the file from the newest (index 0) to
 * the oldest.
 */
export async function revertToCheckpoint(
  page: IJupyterLabPageFixture,
  index: number
): Promise<void> {
  const dialog = page.locator('.jp-Dialog');
  await page.menu.clickMenuItem('File>Revert Text to Checkpoint…');
  await expect(dialog.locator('.jp-Dialog-header')).toHaveText(
    'Choose a checkpoint'
  );
  await dialog.getByRole('combobox').selectOption({ index });
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await dialog.getByRole('button', { name: 'Revert' }).click();
}
