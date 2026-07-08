import * as vscode from "vscode";

type UsageResponse = ProviderSnapshot[];

type ProviderSnapshot = {
  providerId: string;
  displayName: string;
  plan?: string;
  fetchedAt?: string;
  lines: MetricLine[];
};

type MetricLine = ProgressLine | TextLine | BadgeLine | BarChartLine;

type ProgressLine = {
  type: "progress";
  label: string;
  used: number;
  limit: number;
  resetsAt?: string;
  periodDurationMs?: number;
  color?: string | null;
  format?: {
    kind?: string;
    suffix?: string;
  };
};

type TextLine = {
  type: "text";
  label: string;
  value: string;
  color?: string | null;
  subtitle?: string | null;
  resetsAt?: string;
};

type BadgeLine = {
  type: "badge";
  label: string;
  text: string;
  color?: string | null;
  subtitle?: string | null;
};

type BarChartPoint = {
  label: string;
  value: number;
  valueLabel?: string;
};

type BarChartLine = {
  type: "barChart";
  label: string;
  points: BarChartPoint[];
  note?: string;
  color?: string | null;
};

type State = {
  snapshots: ProviderSnapshot[];
  lastError?: string;
  lastUpdated?: Date;
  extensionVersion: string;
};

let panel: vscode.WebviewPanel | undefined;

export function activate(context: vscode.ExtensionContext): void {
  const state: State = {
    snapshots: [],
    extensionVersion: String(context.extension.packageJSON.version ?? "0.0.1")
  };

  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBar.command = "openusage.showDetails";
  context.subscriptions.push(statusBar);

  const refreshCommand = vscode.commands.registerCommand("openusage.refresh", async () => {
    await refreshData(state, statusBar, true);
  });

  const detailsCommand = vscode.commands.registerCommand("openusage.showDetails", async () => {
    if (!panel) {
      panel = vscode.window.createWebviewPanel(
        "openusageDetails",
        "OpenUsage Details",
        vscode.ViewColumn.Beside,
        { enableScripts: true }
      );
      panel.onDidDispose(() => {
        panel = undefined;
      });
    }

    panel.webview.html = renderWebview(state);
    await panel.reveal(vscode.ViewColumn.Beside, true);
  });

  context.subscriptions.push(refreshCommand, detailsCommand);

  const config = getConfig();
  let timer = startRefreshTimer(state, statusBar, config.refreshIntervalSeconds);

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration(async (event) => {
      if (!event.affectsConfiguration("openusage")) {
        return;
      }

      timer.dispose();
      const nextConfig = getConfig();
      timer = startRefreshTimer(state, statusBar, nextConfig.refreshIntervalSeconds);
      await refreshData(state, statusBar, true);
    })
  );

  void refreshData(state, statusBar, false);
}

export function deactivate(): void {}

function startRefreshTimer(
  state: State,
  statusBar: vscode.StatusBarItem,
  refreshIntervalSeconds: number
): vscode.Disposable {
  const intervalMs = Math.max(refreshIntervalSeconds, 15) * 1000;
  const handle = setInterval(() => {
    void refreshData(state, statusBar, false);
  }, intervalMs);

  return new vscode.Disposable(() => clearInterval(handle));
}

async function refreshData(
  state: State,
  statusBar: vscode.StatusBarItem,
  showNotification: boolean
): Promise<void> {
  try {
    const snapshots = await fetchUsage();
    state.snapshots = snapshots;
    state.lastUpdated = new Date();
    state.lastError = undefined;
    updateStatusBar(statusBar, state);

    if (panel) {
      panel.webview.html = renderWebview(state);
    }

    if (showNotification) {
      void vscode.window.showInformationMessage("OpenUsage refreshed.");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    state.lastError = message;
    updateStatusBar(statusBar, state);

    if (panel) {
      panel.webview.html = renderWebview(state);
    }

    if (showNotification) {
      void vscode.window.showErrorMessage(`OpenUsage refresh failed: ${message}`);
    }
  }
}

async function fetchUsage(): Promise<UsageResponse> {
  const config = getConfig();
  const response = await fetch(config.endpoint, {
    headers: {
      Accept: "application/json"
    }
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${config.endpoint}`);
  }

  const json = (await response.json()) as unknown;
  if (!Array.isArray(json)) {
    throw new Error("OpenUsage response is not an array.");
  }

  return json as UsageResponse;
}

function updateStatusBar(statusBar: vscode.StatusBarItem, state: State): void {
  if (state.lastError) {
    statusBar.text = "$(warning) OpenUsage unavailable";
    statusBar.tooltip = `OpenUsage error: ${state.lastError}`;
    statusBar.show();
    return;
  }

  const provider = pickPrimaryProvider(state.snapshots);
  if (!provider) {
    statusBar.text = "$(pulse) OpenUsage waiting";
    statusBar.tooltip = "No usage snapshots available yet.";
    statusBar.show();
    return;
  }

  const progress = provider.lines.find((line): line is ProgressLine => line.type === "progress");
  const today = provider.lines.find(
    (line): line is TextLine => line.type === "text" && line.label.toLowerCase() === "today"
  );
  const config = getConfig();
  const planSuffix = config.showPlanInStatusBar && provider.plan ? ` · ${provider.plan}` : "";

  if (progress) {
    const usedPercent = formatPercent(progress.used, progress.limit);
    statusBar.text = `$(graph) ${provider.displayName}${planSuffix}: ${progress.label} ${usedPercent}`;
  } else if (today) {
    statusBar.text = `$(graph) ${provider.displayName}${planSuffix}: ${today.value}`;
  } else {
    statusBar.text = `$(graph) ${provider.displayName}${planSuffix}`;
  }

  const tooltipLines = [
    `${provider.displayName}${provider.plan ? ` (${provider.plan})` : ""}`,
    today ? `Today: ${today.value}` : "Today: n/a",
    state.lastUpdated ? `Updated: ${state.lastUpdated.toLocaleString()}` : undefined,
    "Click to open OpenUsage Details"
  ].filter(Boolean);

  statusBar.tooltip = tooltipLines.join("\n");
  statusBar.show();
}

function pickPrimaryProvider(snapshots: ProviderSnapshot[]): ProviderSnapshot | undefined {
  if (snapshots.length === 0) {
    return undefined;
  }

  const config = getConfig();
  const preferred = snapshots.find((snapshot) => snapshot.providerId === config.primaryProvider);
  return preferred ?? snapshots[0];
}

function formatPercent(used: number, limit: number): string {
  if (limit <= 0) {
    return `${used}`;
  }

  return `${Math.round((used / limit) * 100)}%`;
}

function renderWebview(state: State): string {
  const tabs = renderProviderTabs(state.snapshots);
  const cards = state.snapshots.map((snapshot) => renderProviderCard(snapshot)).join("");
  const activeProviderId = pickPrimaryProvider(state.snapshots)?.providerId ?? state.snapshots[0]?.providerId ?? "";
  const refreshIntervalSeconds = getConfig().refreshIntervalSeconds;
  const nextRefreshAt = state.lastUpdated
    ? new Date(state.lastUpdated.getTime() + refreshIntervalSeconds * 1000).toISOString()
    : "";

  const body = state.lastError
    ? `<div class="banner error">Unable to read OpenUsage: ${escapeHtml(state.lastError)}</div>`
    : cards
      ? `<div class="provider-stage">${cards}</div>`
      : `<div class="banner">OpenUsage is running, but no provider snapshots are available yet.</div>`;

  const updated = state.lastUpdated
    ? `${escapeHtml(state.lastUpdated.toLocaleString())} · ${escapeHtml(formatRelativeFromNow(state.lastUpdated))}`
    : "Waiting for first refresh";

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>OpenUsage Details</title>
    <style>
      :root {
        color-scheme: var(--vscode-color-scheme);
        --bg: var(--vscode-editor-background);
        --surface: var(--vscode-sideBar-background, var(--vscode-editor-background));
        --surface-alt: var(--vscode-editorWidget-background, var(--vscode-editor-background));
        --surface-hover: var(--vscode-list-hoverBackground, var(--vscode-editorWidget-background));
        --surface-overlay: color-mix(in srgb, var(--surface-alt) 86%, var(--bg));
        --surface-strong: color-mix(in srgb, var(--surface-alt) 94%, var(--bg));
        --text: var(--vscode-foreground);
        --muted: var(--vscode-descriptionForeground, var(--vscode-foreground));
        --border: var(--vscode-panel-border, var(--vscode-editorWidget-border, transparent));
        --accent: var(--vscode-progressBar-background);
        --link: var(--vscode-textLink-foreground);
        --warning: var(--vscode-editorWarning-foreground, #cca700);
        --error: var(--vscode-editorError-foreground, #f14c4c);
        --success: var(--vscode-testing-iconPassed, var(--accent));
        --badge-bg: var(--vscode-badge-background, var(--vscode-editorWidget-background));
        --contrast-on-accent: var(--vscode-button-foreground, #ffffff);
        --shadow-soft: 0 1px 0 rgba(0, 0, 0, 0.08), 0 8px 24px rgba(0, 0, 0, 0.12);
        --shadow-card: 0 1px 0 rgba(255, 255, 255, 0.02) inset, 0 18px 40px rgba(0, 0, 0, 0.14);
      }

      * {
        box-sizing: border-box;
      }

      body {
        margin: 0;
        font-family: var(--vscode-font-family);
        font-size: var(--vscode-font-size);
        color: var(--text);
        background:
          radial-gradient(circle at top right, color-mix(in srgb, var(--accent) 12%, transparent), transparent 28%),
          linear-gradient(180deg, color-mix(in srgb, var(--bg) 94%, transparent), var(--bg));
        min-height: 100vh;
      }

      .shell {
        max-width: 1080px;
        margin: 0 auto;
        padding: 20px 22px 28px;
      }

      .top-panel {
        border: 1px solid var(--border);
        background: linear-gradient(180deg, color-mix(in srgb, var(--surface-strong) 96%, transparent), color-mix(in srgb, var(--surface-overlay) 94%, transparent));
        border-radius: 14px;
        padding: 18px 18px 16px;
        box-shadow: var(--shadow-card);
        margin-bottom: 16px;
      }

      .header {
        display: flex;
        justify-content: space-between;
        gap: 16px;
        align-items: center;
        margin-bottom: 14px;
        padding: 0 0 12px;
        border-bottom: 1px solid var(--border);
      }

      .title {
        font-size: 18px;
        margin: 0;
        font-weight: 700;
        letter-spacing: -0.01em;
      }

      .subtitle {
        color: var(--muted);
        margin: 4px 0 0;
        max-width: 720px;
        line-height: 1.45;
        font-size: 12px;
        opacity: 0.78;
      }

      .updated {
        color: var(--muted);
        font-size: 12px;
        white-space: nowrap;
        opacity: 0.72;
        font-variant-numeric: tabular-nums;
      }

      .banner {
        border: 1px solid var(--border);
        background: var(--surface-overlay);
        border-radius: 10px;
        padding: 16px 18px;
        margin-bottom: 16px;
        box-shadow: var(--shadow-soft);
        position: relative;
        overflow: hidden;
      }

      .banner::before {
        content: "";
        position: absolute;
        inset: 0 auto 0 0;
        width: 3px;
        background: color-mix(in srgb, var(--accent) 72%, transparent);
      }

      .banner.error {
        color: var(--error);
      }

      .onboarding {
        display: none;
      }

      .onboarding.show {
        display: block;
      }

      .onboarding-title {
        font-size: 15px;
        font-weight: 700;
        margin-bottom: 6px;
      }

      .onboarding-copy {
        color: var(--muted);
        font-size: 12px;
        line-height: 1.5;
        opacity: 0.86;
      }

      .banner-actions,
      .quick-actions,
      .footer-links {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }

      .banner-actions,
      .quick-actions {
        margin-top: 10px;
      }

      .link-button,
      .dismiss-button {
        appearance: none;
        border: 1px solid var(--border);
        background: linear-gradient(180deg, color-mix(in srgb, var(--surface-strong) 96%, transparent), color-mix(in srgb, var(--surface-alt) 88%, transparent));
        color: var(--text);
        padding: 7px 11px;
        border-radius: 8px;
        font: inherit;
        font-size: 12px;
        cursor: pointer;
        text-decoration: none;
        transition: background 140ms ease, border-color 140ms ease, transform 140ms ease, color 140ms ease;
      }

      .link-button:hover,
      .dismiss-button:hover {
        background: var(--surface-hover);
        border-color: color-mix(in srgb, var(--accent) 42%, var(--border));
        transform: translateY(-1px);
      }

      .dismiss-button {
        color: var(--muted);
      }

      .summary {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 12px;
        margin-bottom: 16px;
      }

      .section-hidden {
        display: none !important;
      }

      .executive {
        display: grid;
        grid-template-columns: minmax(280px, 1.2fr) minmax(0, 1fr);
        gap: 12px;
        margin-bottom: 16px;
      }

      .executive-card {
        border: 1px solid var(--border);
        border-radius: 12px;
        padding: 16px 18px;
        background: linear-gradient(180deg, color-mix(in srgb, var(--surface-strong) 95%, transparent), color-mix(in srgb, var(--surface-overlay) 92%, transparent));
        box-shadow: var(--shadow-soft);
        position: relative;
        overflow: hidden;
      }

      .executive-card::after {
        content: "";
        position: absolute;
        inset: auto -10% -28% auto;
        width: 180px;
        height: 180px;
        border-radius: 999px;
        background: radial-gradient(circle, color-mix(in srgb, var(--accent) 16%, transparent), transparent 68%);
        pointer-events: none;
      }

      .executive-label {
        color: var(--muted);
        font-size: 11px;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        opacity: 0.82;
      }

      .executive-value {
        margin-top: 8px;
        font-size: 22px;
        line-height: 1.1;
        font-weight: 800;
        letter-spacing: -0.03em;
      }

      .executive-copy {
        margin-top: 8px;
        color: var(--muted);
        font-size: 12px;
        line-height: 1.5;
        max-width: 36rem;
      }

      .executive-meta {
        margin-top: 14px;
        display: flex;
        gap: 12px;
        flex-wrap: wrap;
      }

      .executive-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px 9px;
        border-radius: 999px;
        border: 1px solid color-mix(in srgb, var(--border) 88%, transparent);
        background: color-mix(in srgb, var(--surface-alt) 90%, transparent);
        font-size: 11px;
        color: var(--muted);
      }

      .executive-bars {
        display: flex;
        align-items: end;
        gap: 4px;
        height: 56px;
        margin-top: 14px;
      }

      .executive-bar {
        flex: 1;
        min-width: 6px;
        border-radius: 4px 4px 0 0;
        background: color-mix(in srgb, var(--accent) 62%, transparent);
        opacity: 0.55;
      }

      .executive-bar.recent {
        background: var(--accent);
        opacity: 1;
      }

      .summary-item {
        border: 1px solid var(--border);
        background: linear-gradient(180deg, color-mix(in srgb, var(--surface-strong) 94%, transparent), color-mix(in srgb, var(--surface-overlay) 92%, transparent));
        border-radius: 10px;
        padding: 16px 18px;
        box-shadow: var(--shadow-soft);
        position: relative;
        overflow: hidden;
      }

      .summary-item::after {
        content: "";
        position: absolute;
        inset: auto 16px 0 16px;
        height: 2px;
        background: linear-gradient(90deg, color-mix(in srgb, var(--accent) 44%, transparent), transparent);
      }

      .summary-label {
        color: var(--muted);
        font-size: 11px;
        margin-bottom: 6px;
        opacity: 0.72;
      }

      .summary-value {
        font-size: 15px;
        font-weight: 700;
        line-height: 1.45;
      }

      .actions-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 14px;
        margin-bottom: 14px;
      }

      .view-switch {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 4px;
        border-radius: 999px;
        border: 1px solid var(--border);
        background: color-mix(in srgb, var(--surface-alt) 92%, transparent);
      }

      .view-switch button {
        appearance: none;
        border: 0;
        background: transparent;
        color: var(--muted);
        font: inherit;
        font-size: 12px;
        padding: 7px 11px;
        border-radius: 999px;
        cursor: pointer;
        transition: background 140ms ease, color 140ms ease, transform 140ms ease;
      }

      .view-switch button.active {
        background: var(--accent);
        color: var(--contrast-on-accent);
      }

      .view-switch button:hover {
        transform: translateY(-1px);
      }

      .provider-tabs {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
        margin: 0;
        padding: 4px;
        border-radius: 999px;
        border: 1px solid var(--border);
        background: color-mix(in srgb, var(--surface-alt) 92%, transparent);
      }

      .provider-tab {
        border: 1px solid var(--border);
        background: color-mix(in srgb, var(--surface-alt) 94%, transparent);
        color: var(--muted);
        border-radius: 999px;
        padding: 8px 12px;
        cursor: pointer;
        font: inherit;
        text-align: left;
        transition: background 160ms ease, color 160ms ease, border-color 160ms ease, transform 160ms ease;
      }

      .provider-tab:hover {
        background: var(--surface-hover);
        color: var(--text);
        transform: translateY(-1px);
      }

      .provider-tab.active {
        border-color: color-mix(in srgb, var(--accent) 60%, var(--border));
        background: var(--accent);
        color: var(--contrast-on-accent);
        box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 35%, transparent);
      }

      .provider-tab-name {
        font-weight: 700;
        font-size: 12px;
      }

      .provider-tab-plan {
        color: inherit;
        font-size: 11px;
        margin-top: 2px;
        opacity: 0.7;
      }

      .card {
        border: 1px solid var(--border);
        border-radius: 12px;
        background: linear-gradient(180deg, color-mix(in srgb, var(--surface-strong) 95%, transparent), color-mix(in srgb, var(--surface-overlay) 93%, transparent));
        padding: 18px 18px 16px;
        display: none;
        margin-bottom: 14px;
        box-shadow: var(--shadow-card);
        position: relative;
        overflow: hidden;
        animation: cardIn 220ms ease;
      }

      .card::before {
        content: "";
        position: absolute;
        inset: 0 0 auto 0;
        height: 1px;
        background: linear-gradient(90deg, color-mix(in srgb, var(--accent) 60%, transparent), transparent 55%);
      }

      .card.active {
        display: block;
      }

      .provider-row,
      .footer {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
      }

      .provider-row {
        margin-bottom: 14px;
      }

      .provider-topline {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        margin-bottom: 8px;
        padding: 12px 14px;
        border-radius: 10px;
        background: color-mix(in srgb, var(--surface-alt) 90%, transparent);
        border: 1px solid color-mix(in srgb, var(--border) 88%, transparent);
        transition: border-color 140ms ease, transform 140ms ease, background 140ms ease;
      }

      .card:hover .provider-topline {
        border-color: color-mix(in srgb, var(--accent) 34%, var(--border));
        transform: translateY(-1px);
      }

      .provider {
        margin: 0;
        font-size: 16px;
        font-weight: 700;
        letter-spacing: -0.01em;
      }

      .meta,
      .headline,
      .footnote {
        color: var(--muted);
        font-size: 11px;
        line-height: 1.5;
        opacity: 0.78;
      }

      .headline {
        text-transform: uppercase;
        letter-spacing: 0.08em;
      }

      .pill {
        display: inline-block;
        padding: 4px 9px;
        border-radius: 999px;
        background: color-mix(in srgb, var(--accent) 70%, var(--badge-bg));
        color: var(--vscode-editor-background);
        font-size: 11px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        line-height: 1.2;
        vertical-align: middle;
        box-shadow: inset 0 -1px 0 rgba(0, 0, 0, 0.12);
      }

      .pill.provider-codex {
        background: color-mix(in srgb, var(--accent) 78%, var(--badge-bg));
      }

      .pill.provider-copilot {
        background: color-mix(in srgb, var(--link) 76%, var(--badge-bg));
      }

      .list {
        display: grid;
        gap: 8px;
      }

      .metric {
        border-bottom: 1px solid var(--border);
        padding: 10px 0;
      }

      .metric:last-child {
        border-bottom: 0;
      }

      .metric.chart {
        padding-top: 12px;
      }

      .metric-top {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        align-items: start;
      }

      .metric-label {
        font-weight: 500;
        font-size: 12px;
        line-height: 1.45;
      }

      .metric-value {
        color: var(--text);
        text-align: right;
        font-variant-numeric: tabular-nums;
        font-size: 13px;
        font-weight: 700;
        line-height: 1.4;
        letter-spacing: -0.01em;
      }

      .metric-inline {
        display: flex;
        align-items: center;
        gap: 6px;
        justify-content: flex-end;
      }

      .alert {
        color: var(--warning);
        font-size: 12px;
      }

      .progress-wrap {
        margin-top: 8px;
      }

      .progress {
        height: 7px;
        width: 100%;
        border-radius: 999px;
        background: color-mix(in srgb, var(--accent) 18%, transparent);
        overflow: hidden;
        box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.16);
      }

      .progress > span {
        display: block;
        height: 100%;
        border-radius: inherit;
        transform-origin: left center;
        animation: fillBar 380ms ease;
        box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.04) inset;
      }

      .progress.ok > span {
        background: var(--success);
      }

      .progress.warn > span {
        background: var(--warning);
      }

      .progress.danger > span {
        background: var(--error);
      }

      .note {
        font-size: 11px;
        color: var(--muted);
        margin-top: 6px;
        line-height: 1.45;
        opacity: 0.82;
      }

      .bars {
        display: flex;
        align-items: end;
        gap: 3px;
        height: 52px;
        margin-top: 10px;
        padding: 8px 0 0;
        border-top: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
      }

      .bar {
        flex: 1;
        min-width: 4px;
        border-radius: 3px 3px 0 0;
        background: color-mix(in srgb, var(--accent) 76%, transparent);
        opacity: 0.68;
        transition: opacity 140ms ease, transform 140ms ease;
      }

      .bar.recent {
        background: var(--accent);
        opacity: 1;
        box-shadow: 0 0 18px color-mix(in srgb, var(--accent) 22%, transparent);
      }

      .bar:hover,
      .executive-bar:hover {
        transform: translateY(-1px);
      }

      .footer {
        margin-top: 16px;
        padding-top: 12px;
        border-top: 1px solid var(--border);
        flex-wrap: wrap;
      }

      .footer-links a {
        color: var(--link);
        font-size: 11px;
        text-decoration: none;
        opacity: 0.82;
      }

      .footer-links a:hover {
        text-decoration: underline;
      }

      .mono {
        font-variant-numeric: tabular-nums;
      }

      @keyframes fillBar {
        from {
          transform: scaleX(0.15);
          opacity: 0.65;
        }
      }

      @keyframes cardIn {
        from {
          opacity: 0;
          transform: translateY(4px);
        }
      }

      @media (max-width: 820px) {
        .executive,
        .summary {
          grid-template-columns: 1fr 1fr;
        }

        .actions-row {
          display: block;
        }

        .quick-actions {
          margin-bottom: 12px;
        }
      }

      @media (max-width: 640px) {
        .executive,
        .summary {
          grid-template-columns: 1fr;
        }

        .header,
        .provider-row,
        .provider-topline,
        .footer {
          display: block;
        }

        .updated {
          margin-top: 8px;
        }
      }
    </style>
  </head>
  <body>
    <div class="shell">
      <div id="onboarding" class="banner onboarding">
        <div class="onboarding-title">What this panel does</div>
        <div class="onboarding-copy">OpenUsage Monitor reads the local OpenUsage app on your Mac and shows plan, limits, spend, and usage snapshots for tools like Codex and Copilot. Keep OpenUsage running to refresh data automatically.</div>
        <div class="banner-actions">
          <a class="link-button" href="https://www.openusage.ai" target="_blank" rel="noreferrer">OpenUsage website</a>
          <a class="link-button" href="http://127.0.0.1:6736/v1/usage" target="_blank" rel="noreferrer">Open local status</a>
          <button class="dismiss-button" type="button" id="dismiss-onboarding">Hide</button>
        </div>
      </div>

      <div class="header">
        <div>
          <h1 class="title">OpenUsage</h1>
          <p class="subtitle">Compact local usage view for your AI providers inside VS Code.</p>
        </div>
        <div class="updated">Updated ${updated}</div>
      </div>

      ${renderExecutiveSummary(state)}
      ${renderSummary(state)}

      <div class="actions-row">
        <div class="quick-actions">
          <a class="link-button" href="https://www.openusage.ai" target="_blank" rel="noreferrer">Apri Dashboard</a>
          <a class="link-button" href="http://127.0.0.1:6736/v1/usage" target="_blank" rel="noreferrer">Apri Status</a>
          <div class="view-switch" role="tablist" aria-label="View mode">
            <button type="button" data-view-mode="executive" class="active">Executive</button>
            <button type="button" data-view-mode="compact">Compact</button>
          </div>
        </div>
        ${tabs}
      </div>

      <div class="top-panel">
        ${body}
      </div>

      <div class="footer">
        <div class="footnote">Extension v${escapeHtml(state.extensionVersion)} · Next refresh <span id="next-refresh" class="mono" data-next-refresh-at="${escapeHtml(nextRefreshAt)}">${escapeHtml(nextRefreshAt ? formatRemainingUntil(new Date(nextRefreshAt)) : "pending")}</span></div>
        <div class="footer-links">
          <a href="https://github.com/robinebers/openusage" target="_blank" rel="noreferrer">GitHub</a>
          <a href="https://www.openusage.ai" target="_blank" rel="noreferrer">Website</a>
        </div>
      </div>
    </div>
    <script>
      const tabs = Array.from(document.querySelectorAll("[data-provider-tab]"));
      const cards = Array.from(document.querySelectorAll("[data-provider-card]"));
      const setActive = (providerId) => {
        tabs.forEach((tab) => {
          tab.classList.toggle("active", tab.dataset.providerTab === providerId);
        });
        cards.forEach((card) => {
          card.classList.toggle("active", card.dataset.providerCard === providerId);
        });
      };
      tabs.forEach((tab) => {
        tab.addEventListener("click", () => setActive(tab.dataset.providerTab));
      });
      setActive(${JSON.stringify(activeProviderId)});

      const onboardingKey = "openusage.onboarding.dismissed";
      const onboarding = document.getElementById("onboarding");
      const dismiss = document.getElementById("dismiss-onboarding");
      if (onboarding && !localStorage.getItem(onboardingKey)) {
        onboarding.classList.add("show");
      }
      dismiss?.addEventListener("click", () => {
        localStorage.setItem(onboardingKey, "1");
        onboarding?.classList.remove("show");
      });

      const nextRefresh = document.getElementById("next-refresh");
      const updateNextRefresh = () => {
        if (!nextRefresh) return;
        const iso = nextRefresh.dataset.nextRefreshAt;
        if (!iso) {
          nextRefresh.textContent = "pending";
          return;
        }
        const ms = new Date(iso).getTime() - Date.now();
        if (ms <= 0) {
          nextRefresh.textContent = "imminent";
          return;
        }
        const mins = Math.floor(ms / 60000);
        const hrs = Math.floor(mins / 60);
        const rem = mins % 60;
        nextRefresh.textContent = hrs > 0 ? "in " + hrs + "h " + rem + "m" : "in " + rem + "m";
      };
      updateNextRefresh();
      setInterval(updateNextRefresh, 30000);

      const viewButtons = Array.from(document.querySelectorAll("[data-view-mode]"));
      const executiveSections = Array.from(document.querySelectorAll("[data-section='executive']"));
      const compactSections = Array.from(document.querySelectorAll("[data-section='compact']"));
      const viewKey = "openusage.view.mode";
      const setView = (mode) => {
        const isExecutive = mode !== "compact";
        executiveSections.forEach((node) => node.classList.toggle("section-hidden", !isExecutive));
        compactSections.forEach((node) => node.classList.toggle("section-hidden", isExecutive));
        viewButtons.forEach((button) => button.classList.toggle("active", button.dataset.viewMode === mode));
        localStorage.setItem(viewKey, mode);
      };
      viewButtons.forEach((button) => {
        button.addEventListener("click", () => setView(button.dataset.viewMode || "executive"));
      });
      setView(localStorage.getItem(viewKey) || "executive");
    </script>
  </body>
</html>`;
}

function renderSummary(state: State): string {
  const primary = pickPrimaryProvider(state.snapshots);
  const today = primary?.lines.find(
    (line): line is TextLine => line.type === "text" && line.label.toLowerCase() === "today"
  );
  const primaryProgress = primary?.lines.find((line): line is ProgressLine => line.type === "progress");
  const providerCount = state.snapshots.length;
  const nextReset = primaryProgress?.resetsAt ? formatRemainingUntil(new Date(primaryProgress.resetsAt)) : "n/a";

  return `<section class="summary" data-section="compact">
    <div class="summary-item">
      <div class="summary-label">Primary provider</div>
      <div class="summary-value">${escapeHtml(primary?.displayName ?? "Waiting for data")}</div>
    </div>
    <div class="summary-item">
      <div class="summary-label">Plan</div>
      <div class="summary-value">${escapeHtml(primary?.plan ?? "Unknown")}</div>
    </div>
    <div class="summary-item">
      <div class="summary-label">Today</div>
      <div class="summary-value">${escapeHtml(today?.value ?? "n/a")}</div>
    </div>
    <div class="summary-item">
      <div class="summary-label">Providers</div>
      <div class="summary-value">${providerCount > 0 ? `${providerCount} connected` : "0 connected"}${primaryProgress?.resetsAt ? ` · reset in ${escapeHtml(nextReset)}` : ""}</div>
    </div>
  </section>`;
}

function renderExecutiveSummary(state: State): string {
  const primary = pickPrimaryProvider(state.snapshots);
  const today = primary?.lines.find(
    (line): line is TextLine => line.type === "text" && line.label.toLowerCase() === "today"
  );
  const yesterday = primary?.lines.find(
    (line): line is TextLine => line.type === "text" && line.label.toLowerCase() === "yesterday"
  );
  const trend = primary?.lines.find((line): line is BarChartLine => line.type === "barChart");
  const progress = primary?.lines.find((line): line is ProgressLine => line.type === "progress");
  const bars = trend
    ? renderExecutiveBars(trend.points)
    : `<div class="executive-bars"><div class="executive-bar recent" style="height:24px"></div></div>`;

  return `<section class="executive" data-section="executive">
    <div class="executive-card">
      <div class="executive-label">Executive View</div>
      <div class="executive-value">${escapeHtml(today?.value ?? primary?.displayName ?? "OpenUsage")}</div>
      <div class="executive-copy">${escapeHtml(primary ? `${primary.displayName}${primary.plan ? ` · ${primary.plan}` : ""} with live local usage, limits, and spend intelligence.` : "Waiting for live provider data from OpenUsage.")}</div>
      <div class="executive-meta">
        <span class="executive-chip">Primary ${escapeHtml(primary?.displayName ?? "n/a")}</span>
        <span class="executive-chip">Plan ${escapeHtml(primary?.plan ?? "Unknown")}</span>
        <span class="executive-chip">${escapeHtml(progress ? `${progress.label} ${formatPercent(progress.used, progress.limit)}` : "No active limit")}</span>
        <span class="executive-chip">${escapeHtml(yesterday ? `Yesterday ${yesterday.value}` : "Yesterday n/a")}</span>
      </div>
    </div>
    <div class="executive-card">
      <div class="executive-label">Usage Signal</div>
      <div class="executive-value">${escapeHtml(primary?.displayName ?? "Provider")} trend</div>
      <div class="executive-copy">${escapeHtml(today && yesterday ? `Today ${today.value} compared with ${yesterday.value} yesterday.` : "Recent activity at a glance, with the newest day highlighted for quicker scanning.")}</div>
      ${bars}
    </div>
  </section>`;
}

function renderProviderTabs(snapshots: ProviderSnapshot[]): string {
  const tabs = snapshots
    .map((snapshot) => {
      const today = snapshot.lines.find(
        (line): line is TextLine => line.type === "text" && line.label.toLowerCase() === "today"
      );

      return `<button class="provider-tab" type="button" data-provider-tab="${escapeHtml(snapshot.providerId)}">
        <div class="provider-tab-name">${escapeHtml(snapshot.displayName)}</div>
        <div class="provider-tab-plan">${escapeHtml(snapshot.plan ?? "No plan label")}${today ? ` · ${escapeHtml(today.value)}` : ""}</div>
      </button>`;
    })
    .join("");

  return `<div class="provider-tabs">${tabs}</div>`;
}

function renderExecutiveBars(points: BarChartPoint[]): string {
  if (points.length === 0) {
    return `<div class="executive-bars"><div class="executive-bar recent" style="height: 24px"></div></div>`;
  }

  const maxValue = Math.max(...points.map((point) => point.value), 0);
  const bars = points
    .slice(-18)
    .map((point, index, sliced) => {
      const height = maxValue === 0 ? 8 : Math.max(8, Math.round((point.value / maxValue) * 56));
      const isRecent = index === sliced.length - 1;
      const tooltip = `${point.label}: ${point.valueLabel ?? formatNumeric(point.value)}`;
      return `<div class="executive-bar ${isRecent ? "recent" : ""}" title="${escapeHtml(tooltip)}" style="height:${height}px"></div>`;
    })
    .join("");

  return `<div class="executive-bars">${bars}</div>`;
}

function renderProviderCard(snapshot: ProviderSnapshot): string {
  const plan = snapshot.plan ? `<span class="pill provider-${escapeHtml(snapshot.providerId)}">${escapeHtml(snapshot.plan)}</span>` : "";
  const fetchedAt = snapshot.fetchedAt ? new Date(snapshot.fetchedAt).toLocaleString() : "Unknown";
  const metrics = snapshot.lines.map((line) => renderMetric(line)).join("");
  const headline = buildProviderHeadline(snapshot);

  return `<section class="card" data-provider-card="${escapeHtml(snapshot.providerId)}">
    <div class="provider-row">
      <div>
        <h2 class="provider">${escapeHtml(snapshot.displayName)}</h2>
        <div class="meta">${escapeHtml(snapshot.plan ?? "No account label available")} · Snapshot ${escapeHtml(fetchedAt)}</div>
      </div>
      <div>${plan}</div>
    </div>
    <div class="provider-topline">
      <div class="headline">${escapeHtml(headline.label)}</div>
      <div class="metric-value">${escapeHtml(headline.value)}</div>
    </div>
    <div class="list">${metrics}</div>
  </section>`;
}

function renderMetric(line: MetricLine): string {
  if (line.type === "progress") {
    const percent = Math.max(0, Math.min(100, line.limit > 0 ? (line.used / line.limit) * 100 : 0));
    const remainingPercent = Math.max(0, 100 - percent);
    const isUrgent = remainingPercent <= 20;
    const detail = `${formatNumeric(line.used)} / ${formatNumeric(line.limit)}`;
    const rightText = isUrgent && line.resetsAt
      ? `Limit in ${formatRemainingUntil(new Date(line.resetsAt))}`
      : `${Math.round(percent)}% used`;
    const reset = line.resetsAt ? formatResetLabel(line.resetsAt) : "";
    const progressTone = percent >= 90 ? "danger" : percent >= 70 ? "warn" : "ok";

    return `<div class="metric">
      <div class="metric-top">
        <div class="metric-label">${escapeHtml(line.label)}</div>
        <div class="metric-inline">
          ${isUrgent ? `<span class="alert" aria-hidden="true">⚠</span>` : ""}
          <div class="metric-value">${escapeHtml(rightText)}</div>
        </div>
      </div>
      <div class="note">${escapeHtml(detail)}</div>
      <div class="progress-wrap">
        <div class="progress ${progressTone}"><span style="width: ${percent}%"></span></div>
      </div>
      ${reset ? `<div class="note">${escapeHtml(reset)}</div>` : ""}
    </div>`;
  }

  if (line.type === "text") {
    const reset = line.resetsAt ? formatResetLabel(line.resetsAt) : line.subtitle ?? "";

    return `<div class="metric">
      <div class="metric-top">
        <div class="metric-label">${escapeHtml(line.label)}</div>
        <div class="metric-value">${escapeHtml(line.value)}</div>
      </div>
      ${reset ? `<div class="note">${escapeHtml(reset)}</div>` : ""}
    </div>`;
  }

  if (line.type === "badge") {
    const subtitle = line.subtitle ?? "";

    return `<div class="metric">
      <div class="metric-top">
        <div class="metric-label">${escapeHtml(line.label)}</div>
        <div class="metric-value">${escapeHtml(line.text)}</div>
      </div>
      ${subtitle ? `<div class="note">${escapeHtml(subtitle)}</div>` : ""}
    </div>`;
  }

  const maxValue = Math.max(...line.points.map((point) => point.value), 0);
  const bars = line.points
    .map((point, index) => {
      const height = maxValue === 0 ? 4 : Math.max(4, Math.round((point.value / maxValue) * 44));
      const tooltip = `${point.label}: ${point.valueLabel ?? formatNumeric(point.value)}`;
      const isRecent = index === line.points.length - 1;
      return `<div class="bar ${isRecent ? "recent" : ""}" title="${escapeHtml(tooltip)}" style="height:${height}px"></div>`;
    })
    .join("");

  return `<div class="metric chart">
    <div class="metric-top">
      <div class="metric-label">${escapeHtml(line.label)}</div>
      <div class="metric-value">${line.points.length} days</div>
    </div>
    <div class="bars">${bars}</div>
    ${line.note ? `<div class="note">${escapeHtml(line.note)}</div>` : ""}
  </div>`;
}

function buildProviderHeadline(snapshot: ProviderSnapshot): { label: string; value: string } {
  const urgentProgress = snapshot.lines.find(
    (line): line is ProgressLine =>
      line.type === "progress" && Math.max(0, 100 - Math.round((line.used / Math.max(line.limit, 1)) * 100)) <= 20
  );
  if (urgentProgress?.resetsAt) {
    return {
      label: `${urgentProgress.label} needs attention`,
      value: `Limit in ${formatRemainingUntil(new Date(urgentProgress.resetsAt))}`
    };
  }

  const today = snapshot.lines.find(
    (line): line is TextLine => line.type === "text" && line.label.toLowerCase() === "today"
  );
  if (today) {
    return { label: "Today", value: today.value };
  }

  return { label: "Status", value: snapshot.plan ?? "Ready" };
}

function formatResetLabel(isoDate: string): string {
  const date = new Date(isoDate);
  return `Resets in ${formatRemainingUntil(date)} · ${date.toLocaleString()}`;
}

function formatRemainingUntil(date: Date): string {
  const diffMs = date.getTime() - Date.now();
  if (diffMs <= 0) {
    return "now";
  }

  const totalMinutes = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours <= 0) {
    return `${minutes}m`;
  }

  return `${hours}h ${minutes}m`;
}

function formatRelativeFromNow(date: Date): string {
  const diffMs = Date.now() - date.getTime();
  if (diffMs < 60000) {
    return "just now";
  }

  const totalMinutes = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours <= 0) {
    return `${totalMinutes}m ago`;
  }

  return `${hours}h ${minutes}m ago`;
}

function formatNumeric(value: number): string {
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits: value < 10 ? 1 : 0
  }).format(value);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getConfig(): {
  endpoint: string;
  primaryProvider: string;
  refreshIntervalSeconds: number;
  showPlanInStatusBar: boolean;
} {
  const config = vscode.workspace.getConfiguration("openusage");
  return {
    endpoint: config.get<string>("endpoint", "http://127.0.0.1:6736/v1/usage"),
    primaryProvider: config.get<string>("primaryProvider", "codex"),
    refreshIntervalSeconds: config.get<number>("refreshIntervalSeconds", 60),
    showPlanInStatusBar: config.get<boolean>("showPlanInStatusBar", true)
  };
}
