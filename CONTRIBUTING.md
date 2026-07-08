# Contributing

Thanks for considering a contribution to OpenUsage Monitor.

## Local setup

1. Clone the repository.
2. Install dependencies:

```bash
npm install
```

3. Build the extension:

```bash
npm run build
```

4. Open the project in VS Code and press `F5` to launch the Extension Development Host.

## Contribution guidelines

- Keep the extension compatible with standard VS Code themes by using `--vscode-*` CSS variables.
- Preserve the existing OpenUsage fetch contract unless a change is clearly documented.
- Prefer small, focused pull requests.
- If you change the UI, include before/after screenshots when possible.
- Run `npm run build` before opening a pull request.

## Suggested workflow

1. Create a branch from `main`
2. Make your changes
3. Run `npm run build`
4. Open a pull request with a short explanation of what changed and why
