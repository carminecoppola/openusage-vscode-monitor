# OpenUsage Monitor

`OpenUsage Monitor` is a polished VS Code extension that turns the local OpenUsage API into a readable dashboard inside the editor.

It is designed for people using tools like `Codex`, `Copilot`, and other AI providers tracked by OpenUsage who want to see:

- current plan and provider
- spend and token usage
- session and weekly limits
- credits and rate-limit resets
- usage trends over time

## Why this project exists

OpenUsage is excellent in the macOS menu bar, but many developers spend the whole day inside VS Code. This extension brings the same visibility closer to the actual coding workflow, with a compact mode for day-to-day use and a more executive mode for fast scanning.

It also makes collaboration easier:

- teams can share the same extension
- contributors can improve the dashboard UX
- users on other devices can point the extension to a compatible OpenUsage endpoint

## How it works

The extension reads usage data from:

```text
http://127.0.0.1:6736/v1/usage
```

That endpoint is provided by the local OpenUsage app.

The extension does not manage your credentials directly. It only displays what OpenUsage already exposes.

## Features

- VS Code status bar summary
- detailed webview dashboard
- `Executive` and `Compact` view modes
- provider tabs for `Codex`, `Copilot`, and other available sources
- progress bars with semantic states
- relative reset countdowns
- trend bars for recent usage
- configurable endpoint and refresh interval

## Installation

### Option 1: Install from VSIX

The packaged file is available here:

- [openusage-monitor-0.0.1.vsix](/Users/carminecoppola/Documents/Codex/2026-07-08/voglio-usare-questo-sul-mio-computer/outputs/openusage-monitor-0.0.1.vsix)

Install it with:

```bash
code --install-extension outputs/openusage-monitor-0.0.1.vsix
```

Or from VS Code:

1. Open the Command Palette
2. Run `Extensions: Install from VSIX...`
3. Select the `.vsix` file

### Option 2: Run from source

```bash
npm install
npm run build
```

Then open the project in VS Code and press `F5`.

## Configuration

Available settings:

- `openusage.endpoint`
- `openusage.primaryProvider`
- `openusage.refreshIntervalSeconds`
- `openusage.showPlanInStatusBar`

## Raspberry Pi and other devices

This extension can also run on Raspberry Pi if VS Code or Code-OSS is available there.

Important note:

- the extension itself is portable
- OpenUsage the macOS app is not the same thing as the extension
- on Raspberry Pi you need a reachable endpoint that returns OpenUsage-compatible data

That means you have two practical setups:

1. Run the extension on Raspberry Pi and point it to a remote endpoint, for example your Mac:

```text
openusage.endpoint = http://YOUR-MAC-IP:6736/v1/usage
```

2. Run the extension on any machine that already has a compatible OpenUsage endpoint locally

## Collaboration

This repository is set up to be collaborative:

- MIT license
- contribution guide
- changelog
- code of conduct
- GitHub Actions workflow to build and package the extension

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

## Suggested GitHub repository name

Recommended repository name:

```text
openusage-vscode-monitor
```

This is clear, searchable, and immediately understandable for other developers.

## Roadmap ideas

- publish to Open VSX
- publish to VS Code Marketplace
- add remote endpoint presets
- add richer trend comparisons
- add optional mini widgets or tree view integration

## License

MIT
