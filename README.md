# jupyterlab-browser-storage

[![Github Actions Status](https://github.com/jupyterlab-contrib/jupyterlab-browser-storage/workflows/Build/badge.svg)](https://github.com/jupyterlab-contrib/jupyterlab-browser-storage/actions/workflows/build.yml)

A JupyterLab Drive to save files in the browser storage.

> [!WARNING]
> This is still a work-in-progress and some functionalities are not yet working as expected.

## Context

This extension originates from the JupyterLite contents manager.

## Requirements

- JupyterLab >= 4.0.0

## Install

To install the extension, execute:

```bash
pip install jupyterlab_browser_storage
```

## Programmatic Usage

The package is also a library. The root export provides the drive, without the JupyterLab plugin and its user interface dependencies:

```ts
import { BrowserStorageDrive } from 'jupyterlab-browser-storage';
import localforage from 'localforage';

const drive = new BrowserStorageDrive({ localforage });
```

The JupyterLab plugin is the default export of `jupyterlab-browser-storage/lib/plugin`.

The drive follows the Jupyter Server contents API, so that it can replace or complement another drive:

- a missing path rejects with a `ServerConnection.ResponseError` that has a `404` status
- a binary file requested as text rejects with a `400` status
- `save(path, { type: 'directory' })` creates a directory
- a directory listing returns the items without their content

[JupyterLite](https://github.com/jupyterlite/jupyterlite) uses the drive as the writable layer of its default drive, on top of the read-only files of the site.

## Uninstall

To remove the extension, execute:

```bash
pip uninstall jupyterlab_browser_storage
```

## Contributing

If you would like to contribute to this extension, please refer to the [Contributing Guide](CONTRIBUTING.md).
