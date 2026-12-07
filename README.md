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

The package can also be used as a library when only the drive implementation is needed:

```ts
import { BrowserStorageDrive } from 'jupyterlab-browser-storage';
import localforage from 'localforage';

const drive = new BrowserStorageDrive({ localforage });
```

The root package export (`jupyterlab-browser-storage`) still provides the JupyterLab plugin as the default export.

## Uninstall

To remove the extension, execute:

```bash
pip uninstall jupyterlab_browser_storage
```

## Contributing

If you would like to contribute to this extension, please refer to the [Contributing Guide](CONTRIBUTING.md).
