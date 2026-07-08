# Publishing Guide

This project is prepared to be published as:

- GitHub repository
- GitHub Release with `.vsix`
- collaborative open-source project

## Recommended repository name

```text
openusage-vscode-monitor
```

## Before publishing

Make sure:

- `gh` is installed
- `gh auth login` has been completed successfully
- the extension builds successfully
- the `.vsix` package has been generated

## Publish commands

From the project root:

```bash
gh auth login -h github.com
gh repo create carminecoppola/openusage-vscode-monitor \
  --public \
  --source . \
  --remote origin \
  --push \
  --description "A polished VS Code dashboard for OpenUsage metrics, limits, spend, tokens, and provider activity."
```

Then create the first release:

```bash
gh release create v0.0.1 \
  outputs/openusage-monitor-0.0.1.vsix \
  --repo carminecoppola/openusage-vscode-monitor \
  --title "OpenUsage for VS Code v0.0.1" \
  --notes-file outputs/GITHUB_RELEASE_NOTES.md
```

## Repository text

Use:

- `outputs/REPO_DESCRIPTION.md` for the repo description
- `outputs/GITHUB_RELEASE_NOTES.md` for release notes
- `outputs/LAUNCH_POST.md` for the announcement post

## Important user-facing note

Make it clear in the GitHub README and Release notes that this extension requires the OpenUsage app to be installed and running.
