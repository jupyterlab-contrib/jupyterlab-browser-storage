import { expect, test } from '@jupyterlab/galata';

import { clearBrowserStorageDrive } from './browser_storage_utils';

test.describe('Browser Storage Drive', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto();
    await clearBrowserStorageDrive(page);
  });

  test('rejects missing paths with a 404 response error', async ({ page }) => {
    const errors = await page.evaluate(async () => {
      const contents = (window as any).galata.app.serviceManager.contents;
      const status = (promise: Promise<unknown>) =>
        promise.then(
          () => null,
          error => error.response?.status ?? error.message
        );

      return {
        get: await status(contents.get('BrowserStorage:missing.txt')),
        getDownloadUrl: await status(
          contents.getDownloadUrl('BrowserStorage:missing.txt')
        ),
        rename: await status(
          contents.rename(
            'BrowserStorage:missing.txt',
            'BrowserStorage:renamed.txt'
          )
        ),
        createCheckpoint: await status(
          contents.createCheckpoint('BrowserStorage:missing.txt')
        )
      };
    });

    expect(errors).toEqual({
      get: 404,
      getDownloadUrl: 404,
      rename: 404,
      createCheckpoint: 404
    });
  });

  test('creates a directory at a given path', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const contents = (window as any).galata.app.serviceManager.contents;

      const created = await contents.save('BrowserStorage:data', {
        type: 'directory'
      });
      await contents.save('BrowserStorage:data/nested', { type: 'directory' });
      await contents.save('BrowserStorage:data/nested/file.txt', {
        type: 'file',
        format: 'text',
        content: 'hello'
      });
      // creating an existing directory keeps it and its content
      const again = await contents.save('BrowserStorage:data', {
        type: 'directory'
      });
      const nested = await contents.get('BrowserStorage:data/nested', {
        content: true
      });

      return {
        type: created.type,
        sameCreationDate: created.created === again.created,
        children: nested.content.map((item: any) => item.name)
      };
    });

    expect(result).toEqual({
      type: 'directory',
      sameCreationDate: true,
      children: ['file.txt']
    });
  });

  test('lists a directory without the content of its files', async ({
    page
  }) => {
    const result = await page.evaluate(async () => {
      const contents = (window as any).galata.app.serviceManager.contents;

      await contents.save('BrowserStorage:notes.txt', {
        type: 'file',
        format: 'text',
        content: 'hello'
      });
      const root = await contents.get('BrowserStorage:', { content: true });
      const metadata = await contents.get('BrowserStorage:notes.txt', {
        content: false
      });

      return {
        listed: root.content.map((item: any) => [item.name, item.content]),
        size: metadata.size,
        content: metadata.content
      };
    });

    expect(result).toEqual({
      listed: [['notes.txt', null]],
      size: 5,
      content: null
    });
  });

  test('rejects a binary file requested as text', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const contents = (window as any).galata.app.serviceManager.contents;

      // 0xff is not valid UTF-8
      await contents.save('BrowserStorage:data.bin', {
        type: 'file',
        format: 'base64',
        content: btoa('\xff\xfe\x00')
      });

      const error = await contents
        .get('BrowserStorage:data.bin', { content: true, format: 'text' })
        .then(
          () => null,
          (error: any) => ({
            status: error.response?.status,
            message: error.message
          })
        );
      const base64 = await contents.get('BrowserStorage:data.bin', {
        content: true,
        format: 'base64'
      });

      return { error, base64: base64.content };
    });

    expect(result.error).toEqual({
      status: 400,
      message: 'data.bin is not UTF-8 encoded'
    });
    expect(result.base64).toBe('//4A');
  });

  test('keeps percent signs in file names', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const contents = (window as any).galata.app.serviceManager.contents;
      const name = '100% sure %41.txt';

      await contents.save(`BrowserStorage:${name}`, {
        type: 'file',
        format: 'text',
        content: 'sure'
      });
      const model = await contents.get(`BrowserStorage:${name}`, {
        content: true
      });
      await contents.createCheckpoint(`BrowserStorage:${name}`);
      const renamed = await contents.rename(
        `BrowserStorage:${name}`,
        'BrowserStorage:50%.txt'
      );
      const root = await contents.get('BrowserStorage:', { content: true });

      return {
        content: model.content,
        renamed: renamed.name,
        listed: root.content.map((item: any) => item.name)
      };
    });

    expect(result).toEqual({
      content: 'sure',
      renamed: '50%.txt',
      listed: ['50%.txt']
    });
  });

  test('handles a directory that has files and no entry of its own', async ({
    page
  }) => {
    // older JupyterLite versions stored files below directories that only
    // existed on the server
    await page.evaluate(async () => {
      const contents = (window as any).galata.app.serviceManager.contents;
      const drive = contents._additionalDrives.get('BrowserStorage');
      await drive._storage.setItem('legacy/file.txt', {
        name: 'file.txt',
        path: 'legacy/file.txt',
        last_modified: new Date().toISOString(),
        created: new Date().toISOString(),
        format: 'text',
        mimetype: 'text/plain',
        content: 'legacy',
        size: 6,
        writable: true,
        type: 'file'
      });
    });
    await page.reload();

    const result = await page.evaluate(async () => {
      const contents = (window as any).galata.app.serviceManager.contents;

      const directory = await contents.get('BrowserStorage:legacy', {
        content: true
      });
      const untitled = await contents.newUntitled({
        path: 'BrowserStorage:legacy',
        type: 'file',
        ext: '.txt'
      });
      await contents.delete('BrowserStorage:legacy');
      const deleted = await contents.get('BrowserStorage:legacy').then(
        () => false,
        (error: any) => error.response?.status === 404
      );

      return {
        type: directory.type,
        children: directory.content.map((item: any) => item.name),
        untitled: untitled.path,
        deleted
      };
    });

    expect(result).toEqual({
      type: 'directory',
      children: ['file.txt'],
      untitled: 'BrowserStorage:legacy/untitled.txt',
      deleted: true
    });
  });
});
