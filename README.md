# OpenUsage for VS Code

![Icon](./assets/icon.png)

[![VS Code](https://img.shields.io/badge/VS%20Code-Extension-007ACC?logo=visualstudiocode&logoColor=white)](#installation)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Package Workflow](https://img.shields.io/badge/GitHub%20Actions-Package-blue)](./.github/workflows/package.yml)

`OpenUsage for VS Code` is a polished VS Code extension that brings OpenUsage data directly into your editor.

It is built for developers using tools like `Codex`, `Copilot`, and other AI providers tracked by OpenUsage who want a clean in-editor view of:

- plan and provider
- spend and token usage
- session and weekly limits
- credits and rate-limit resets
- recent usage trends

## Why this exists

OpenUsage is already great in the macOS menu bar, but many developers spend their whole day in VS Code. This project brings the same visibility closer to the coding workflow with:

- a quick status bar summary
- an executive dashboard for at-a-glance scanning
- a compact dashboard for daily monitoring
- configurable local or remote endpoint support

## Important requirement

This extension depends on the **OpenUsage app**.

It does **not** collect usage data by itself.

By default it reads:

```text
http://127.0.0.1:6736/v1/usage
```

That endpoint is provided by OpenUsage.

This means:

- OpenUsage must be installed
- OpenUsage must be running
- if OpenUsage is closed, unreachable, or not exposing the API, the extension can open but it cannot show live data

Right now the extension is designed around **live data**, not offline cached snapshots.

## Features

- VS Code status bar summary
- detailed webview dashboard
- `Executive` and `Compact` view modes
- provider tabs for `Codex`, `Copilot`, and other available sources
- semantic progress bars for limits
- relative reset countdowns
- usage trend bars
- configurable endpoint and refresh interval

## Installation

### Install from VSIX

Download a release `.vsix` and install it with:

```bash
code --install-extension openusage-monitor-0.0.1.vsix
```

Or in VS Code:

1. Open the Command Palette
2. Run `Extensions: Install from VSIX...`
3. Select the `.vsix` file

### Run from source

```bash
npm install
npm run build
```

Then open the project in VS Code and press `F5`.

## How to use

1. Install and open the OpenUsage app
2. Make sure the local endpoint is available
3. Open VS Code
4. Run `OpenUsage: Show Details`

You can also use the status bar summary immediately after activation.

## Configuration

Available settings:

- `openusage.endpoint`
- `openusage.primaryProvider`
- `openusage.refreshIntervalSeconds`
- `openusage.showPlanInStatusBar`

## Raspberry Pi and other devices

The extension itself is portable and can run on Raspberry Pi if you use VS Code or Code-OSS there.

The important part is the data source:

- the extension can run anywhere
- but it still needs an OpenUsage-compatible endpoint

Two useful setups:

1. Run the extension on Raspberry Pi and point it to a remote endpoint, for example your Mac:

```text
openusage.endpoint = http://YOUR-MAC-IP:6736/v1/usage
```

2. Run the extension on any machine that already exposes a compatible local endpoint

## Collaboration

This repository is structured to be easy to share and improve:

- MIT license
- contribution guide
- code of conduct
- changelog
- GitHub Actions packaging workflow

If you want to contribute:

1. Fork the repository
2. Create a branch
3. Make your changes
4. Run `npm run build`
5. Open a pull request

## Commands

- `OpenUsage: Refresh`
- `OpenUsage: Show Details`

## Development

```bash
npm install
npm run build
npm run package
```

Additional project docs:

- `PUBLISHING.md`
- `CODEX_SKILLS.md`

## Recommended repository name

Recommended GitHub repository name:

```text
openusage-vscode-monitor
```

This name is clear, searchable, and makes immediate sense to other developers.

## Roadmap

- publish to Open VSX
- publish to VS Code Marketplace
- add remote endpoint presets
- add richer trend comparisons
- add optional mini widgets or tree view integration

## License

MIT
