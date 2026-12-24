import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const EXCLUDED_DIRS = new Set(['tests', 'doc', 'node_modules', '.git', '.github']);
const EXCLUDED_FILES = new Set(['README.md', 'serve.sh', 'AGENTS.md', '.DS_Store']);

/**
 * Extracts unique sorted app directory names from newline-separated repo-relative paths.
 * Ignores files directly under apps/ (such as apps/AGENTS.md or apps/serve.sh).
 */
export function parseChangedApps(changedFilesText = '') {
  const apps = new Set();
  for (const rawLine of String(changedFilesText).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = /^apps\/([^/]+)\/.+/.exec(line);
    if (!match) continue;
    const appName = match[1];
    if (appName.startsWith('.')) continue;
    apps.add(appName);
  }
  return Array.from(apps).sort();
}

/**
 * Returns true if a directory or file inside a static app should be excluded from deployment.
 */
export function shouldExcludeEntry(name, isDir) {
  if (isDir) {
    return EXCLUDED_DIRS.has(name) || name.startsWith('.');
  }
  if (EXCLUDED_FILES.has(name)) {
    return true;
  }
  return (
    name.endsWith('.test.js') ||
    name.endsWith('.spec.js') ||
    name.endsWith('.test.mjs') ||
    name.endsWith('.spec.mjs')
  );
}

function formatShortSha(commitSha) {
  return commitSha ? String(commitSha).trim().slice(0, 7) : '';
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Validates and normalizes a root site origin URL (e.g. "https://example.com").
 * Returns '' for empty input; throws if the URL has an unsupported protocol, path, query, or hash.
 */
export function normalizeSiteUrl(rawUrl = '') {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) {
    return '';
  }
  const withoutTrailingSlashes = trimmed.replace(/\/+$/, '');
  let parsed;
  try {
    parsed = new URL(withoutTrailingSlashes);
  } catch {
    throw new Error(
      `Invalid site URL "${trimmed}". Pass a root origin such as https://example.com (no path).`,
    );
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(
      `Invalid site URL "${trimmed}". Only http:// and https:// origins are supported (e.g. https://example.com).`,
    );
  }
  if (
    (parsed.pathname && parsed.pathname !== '/') ||
    parsed.search !== '' ||
    parsed.hash !== ''
  ) {
    throw new Error(
      `Invalid site URL "${trimmed}". Pass a root origin like https://example.com without a path, query string, or hash.`,
    );
  }
  return parsed.origin;
}

export function resolveProdAppsBaseUrl(repo = 'ankel/ankel.github.io', siteUrl = '') {
  const normalizedSiteUrl = normalizeSiteUrl(siteUrl);
  if (normalizedSiteUrl) {
    return `${normalizedSiteUrl}/apps/`;
  }
  const match = /^([^/]+)\/([^/]+)$/.exec(repo.trim());
  if (!match) {
    return 'https://ankel.github.io/apps/';
  }
  const [, owner, repoName] = match;
  if (repoName.toLowerCase() === `${owner.toLowerCase()}.github.io`) {
    return `https://${owner.toLowerCase()}.github.io/apps/`;
  }
  return `https://${owner.toLowerCase()}.github.io/${repoName}/apps/`;
}

function formatAppDisplayName(appName) {
  return appName
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/**
 * Generates the mobile-friendly dark glassmorphic launcher HTML for preview deployments.
 */
export function buildIndexHtml({
  apps = [],
  changedApps = [],
  prNumber = '',
  commitSha = '',
  repo = 'ankel/ankel.github.io',
  siteUrl = '',
  builtAt = new Date().toISOString(),
} = {}) {
  const changedSet = new Set(changedApps);
  const prodBaseUrl = resolveProdAppsBaseUrl(repo, siteUrl);
  const shortSha = formatShortSha(commitSha);

  const changedDeployedApps = apps.filter(
    (app) => app.status === 'deployed' && (app.changed || changedSet.has(app.name)),
  );

  const renderCard = (app, { highlight = false } = {}) => {
    const isDeployed = app.status === 'deployed';
    const isChanged = app.changed || changedSet.has(app.name);
    const title = escapeHtml(formatAppDisplayName(app.name));
    const slug = escapeHtml(app.name);
    const encodedName = encodeURIComponent(app.name);

    const href = isDeployed ? `/apps/${encodedName}/` : `${prodBaseUrl}${encodedName}/`;
    const externalAttrs = isDeployed ? '' : ' target="_blank" rel="noopener noreferrer"';

    const badgeText = isDeployed
      ? isChanged
        ? 'changed'
        : 'preview'
      : 'unchanged · prod';
    const badgeClass = isDeployed
      ? isChanged
        ? 'badge badge-changed'
        : 'badge badge-preview'
      : 'badge badge-prod';
    const cardClass = [
      'app-card',
      highlight || (isDeployed && isChanged) ? 'is-changed' : '',
      !isDeployed ? 'is-external' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return `          <a class="${cardClass}" href="${escapeHtml(href)}"${externalAttrs}>
            <div class="app-card-main">
              <span class="app-name">${title}</span>
              <span class="app-path">/apps/${slug}/</span>
            </div>
            <span class="${badgeClass}">${escapeHtml(badgeText)}</span>
          </a>`;
  };

  const metaParts = [];
  if (prNumber) {
    metaParts.push(`<span class="meta-pill">PR #${escapeHtml(prNumber)}</span>`);
  }
  if (shortSha) {
    metaParts.push(`<span class="meta-pill mono">${escapeHtml(shortSha)}</span>`);
  }
  if (builtAt) {
    const formattedTime = escapeHtml(String(builtAt).replace('T', ' ').replace(/\.\d+Z$/, ' UTC'));
    metaParts.push(`<span class="meta-pill">${formattedTime}</span>`);
  }

  const changedSection =
    changedDeployedApps.length > 0
      ? `      <section class="section" aria-labelledby="changed-heading">
        <h2 id="changed-heading" class="section-title">Changed in this PR</h2>
        <div class="card-grid">
${changedDeployedApps.map((app) => renderCard(app, { highlight: true })).join('\n')}
        </div>
      </section>

`
      : '';

  const allAppsContent =
    apps.length > 0
      ? apps.map((app) => renderCard(app)).join('\n')
      : '          <p class="empty-note">No apps found under <code>apps/</code>.</p>';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <meta name="robots" content="noindex, nofollow">
  <title>${prNumber ? `PR #${escapeHtml(prNumber)} · ` : ''}Apps Preview Launcher</title>
  <style>
    :root {
      --bg-page: radial-gradient(circle at top center, #1e293b 0%, #020617 100%);
      --card-glass-bg: rgba(255, 255, 255, 0.08);
      --card-glass-border: rgba(255, 255, 255, 0.16);
      --card-glass-shadow: 0 20px 48px rgba(0, 0, 0, 0.38);
      --text-main: #f8fafc;
      --text-muted: #94a3b8;
      --text-label: #cbd5e1;
      --primary: #3b82f6;
      --primary-soft: rgba(59, 130, 246, 0.22);
      --primary-border: rgba(96, 165, 250, 0.55);
      --success-soft: rgba(16, 185, 129, 0.18);
      --success-text: #6ee7b7;
      --success-border: rgba(52, 211, 153, 0.45);
      --prod-soft: rgba(148, 163, 184, 0.16);
      --prod-border: rgba(148, 163, 184, 0.32);
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    html, body {
      margin: 0;
      padding: 0;
      min-height: 100dvh;
      overflow-x: hidden;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      color: var(--text-main);
      background: #020617;
      background-image: var(--bg-page);
      -webkit-font-smoothing: antialiased;
    }

    .shell {
      min-height: 100dvh;
      display: flex;
      align-items: flex-start;
      justify-content: center;
      padding:
        max(16px, env(safe-area-inset-top))
        max(16px, env(safe-area-inset-right))
        max(24px, env(safe-area-inset-bottom))
        max(16px, env(safe-area-inset-left));
    }

    .panel {
      width: 100%;
      max-width: 720px;
      margin-top: 2vh;
      padding: 24px 20px;
      border-radius: 24px;
      background: var(--card-glass-bg);
      border: 1px solid var(--card-glass-border);
      box-shadow: var(--card-glass-shadow);
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
    }

    .header {
      margin-bottom: 22px;
    }

    .eyebrow {
      margin: 0 0 6px;
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #60a5fa;
    }

    h1 {
      margin: 0;
      font-size: clamp(1.375rem, 4vw, 1.85rem);
      font-weight: 700;
      line-height: 1.2;
      color: var(--text-main);
    }

    .subtitle {
      margin: 8px 0 0;
      font-size: 0.94rem;
      line-height: 1.5;
      color: var(--text-label);
    }

    .meta-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 14px;
    }

    .meta-pill {
      display: inline-flex;
      align-items: center;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      color: var(--text-label);
      background: rgba(15, 23, 42, 0.55);
      border: 1px solid rgba(148, 163, 184, 0.24);
    }

    .mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }

    .section + .section {
      margin-top: 24px;
    }

    .section-title {
      margin: 0 0 12px;
      font-size: 0.82rem;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .card-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 10px;
    }

    @media (min-width: 560px) {
      .panel {
        padding: 30px 28px;
      }

      .card-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    .app-card {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 52px;
      padding: 12px 14px;
      border-radius: 16px;
      text-decoration: none;
      color: inherit;
      background: rgba(15, 23, 42, 0.52);
      border: 1px solid rgba(255, 255, 255, 0.12);
      transition: transform 120ms ease, border-color 140ms ease, background-color 140ms ease;
    }

    .app-card:hover {
      background: rgba(30, 41, 59, 0.78);
      border-color: rgba(96, 165, 250, 0.45);
    }

    .app-card:active {
      transform: scale(0.97);
    }

    .app-card:focus-visible {
      outline: 2px solid #60a5fa;
      outline-offset: 2px;
    }

    .app-card.is-changed {
      background: rgba(37, 99, 235, 0.16);
      border-color: var(--primary-border);
    }

    .app-card.is-external {
      opacity: 0.9;
    }

    .app-card-main {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .app-name {
      font-size: 0.98rem;
      font-weight: 600;
      color: var(--text-main);
      overflow-wrap: anywhere;
    }

    .app-path {
      font-size: 0.76rem;
      color: var(--text-muted);
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      overflow-wrap: anywhere;
    }

    .badge {
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      padding: 4px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.02em;
      white-space: nowrap;
    }

    .badge-changed {
      color: #bfdbfe;
      background: var(--primary-soft);
      border: 1px solid var(--primary-border);
    }

    .badge-preview {
      color: var(--success-text);
      background: var(--success-soft);
      border: 1px solid var(--success-border);
    }

    .badge-prod {
      color: var(--text-label);
      background: var(--prod-soft);
      border: 1px solid var(--prod-border);
    }

    .empty-note {
      margin: 0;
      color: var(--text-muted);
      font-size: 0.92rem;
    }
  </style>
</head>
<body>
  <main class="shell">
    <section class="panel" aria-label="Cloudflare Pages PR preview launcher">
      <header class="header">
        <p class="eyebrow">Cloudflare Pages Preview</p>
        <h1>Apps Preview Launcher</h1>
        <p class="subtitle">Tap any app below to test this preview build on mobile or desktop. Unchanged Node/Vite apps link directly to production.</p>
${metaParts.length > 0 ? `        <div class="meta-row">${metaParts.join('')}</div>` : ''}
      </header>

${changedSection}      <section class="section" aria-labelledby="all-heading">
        <h2 id="all-heading" class="section-title">All Apps</h2>
        <div class="card-grid">
${allAppsContent}
        </div>
      </section>
    </section>
  </main>
</body>
</html>
`;
}

export function copyStaticDir(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const isDir = entry.isDirectory();
    if (shouldExcludeEntry(entry.name, isDir)) {
      continue;
    }
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (isDir) {
      copyStaticDir(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export const COMMIT_SHA_PLACEHOLDER = '__COMMIT_SHA__';

/**
 * Replaces __COMMIT_SHA__ placeholders in a staged HTML file with the 7-char short commit SHA.
 */
export function stampCommitShaInHtml(filePath, commitSha) {
  const shortSha = formatShortSha(commitSha);
  if (!shortSha || !fs.existsSync(filePath)) return false;
  const html = fs.readFileSync(filePath, 'utf8');
  if (!html.includes(COMMIT_SHA_PLACEHOLDER)) return false;
  fs.writeFileSync(
    filePath,
    html.replaceAll(COMMIT_SHA_PLACEHOLDER, escapeHtml(shortSha)),
    'utf8',
  );
  return true;
}

/**
 * Stages apps/ into outDir for Cloudflare Pages deployment, generating _headers,
 * launcher pages at /index.html and /apps/index.html, and an optional JSON manifest.
 */
export function stagePreview({
  appsDir = path.resolve('apps'),
  outDir,
  manifestPath = '',
  changedApps = [],
  prNumber = '',
  commitSha = '',
  repo = 'ankel/ankel.github.io',
  siteUrl = '',
  buildAllNode = false,
  builtAt = new Date().toISOString(),
} = {}) {
  if (!outDir) {
    throw new Error('outDir is required');
  }

  const changedList = Array.from(new Set(changedApps)).sort();
  const changedSet = new Set(changedList);
  const appsOutDir = path.join(outDir, 'apps');

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(appsOutDir, { recursive: true });

  const appEntries = fs
    .readdirSync(appsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  const apps = [];

  for (const entry of appEntries) {
    const name = entry.name;
    const appSrc = path.join(appsDir, name);
    const appDest = path.join(appsOutDir, name);
    const isChanged = changedSet.has(name);
    const hasPackageJson = fs.existsSync(path.join(appSrc, 'package.json'));

    if (hasPackageJson) {
      if (isChanged || buildAllNode) {
        execFileSync('npm', ['ci'], { cwd: appSrc, stdio: 'inherit' });
        execFileSync('npm', ['run', 'build'], { cwd: appSrc, stdio: 'inherit' });
        const distDir = path.join(appSrc, 'dist');
        if (!fs.existsSync(distDir)) {
          throw new Error(`Expected build output directory missing: ${distDir}`);
        }
        fs.cpSync(distDir, appDest, { recursive: true });
        stampCommitShaInHtml(path.join(appDest, 'index.html'), commitSha);
        stampCommitShaInHtml(path.join(appDest, 'index.htm'), commitSha);
        apps.push({ name, type: 'node', status: 'deployed', changed: isChanged });
      } else {
        apps.push({ name, type: 'node', status: 'skipped-unchanged', changed: false });
      }
      continue;
    }

    copyStaticDir(appSrc, appDest);
    const indexHtmlPath = path.join(appDest, 'index.html');
    const indexHtmPath = path.join(appDest, 'index.htm');
    if (!fs.existsSync(indexHtmlPath) && fs.existsSync(indexHtmPath)) {
      fs.copyFileSync(indexHtmPath, indexHtmlPath);
    }
    stampCommitShaInHtml(indexHtmlPath, commitSha);
    stampCommitShaInHtml(indexHtmPath, commitSha);
    apps.push({ name, type: 'static', status: 'deployed', changed: isChanged });
  }

  fs.writeFileSync(
    path.join(outDir, '_headers'),
    '/*\n  X-Robots-Tag: noindex, nofollow\n',
    'utf8',
  );

  const indexHtml = buildIndexHtml({
    apps,
    changedApps: changedList,
    prNumber,
    commitSha,
    repo,
    siteUrl,
    builtAt,
  });
  fs.writeFileSync(path.join(outDir, 'index.html'), indexHtml, 'utf8');
  fs.writeFileSync(path.join(appsOutDir, 'index.html'), indexHtml, 'utf8');

  const manifest = {
    prNumber: prNumber || null,
    commitSha: commitSha || null,
    changedApps: changedList,
    deployedApps: apps.filter((app) => app.status === 'deployed').map((app) => app.name),
    skippedApps: apps.filter((app) => app.status !== 'deployed').map((app) => app.name),
    apps,
  };

  if (manifestPath) {
    fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  }

  return manifest;
}

function parseCliArgs(argv) {
  const opts = {
    appsDir: path.resolve('apps'),
    outDir: '',
    manifestPath: '',
    changedFilesPath: '',
    prNumber: '',
    commitSha: '',
    repo: 'ankel/ankel.github.io',
    siteUrl: '',
    buildAllNode: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) {
        throw new Error(`Missing value for option: ${arg}`);
      }
      i += 1;
      return argv[i];
    };

    switch (arg) {
      case '--apps-dir':
        opts.appsDir = path.resolve(next());
        break;
      case '--out':
        opts.outDir = path.resolve(next());
        break;
      case '--manifest':
        opts.manifestPath = path.resolve(next());
        break;
      case '--changed-files':
        opts.changedFilesPath = path.resolve(next());
        break;
      case '--pr-number':
        opts.prNumber = next();
        break;
      case '--commit-sha':
        opts.commitSha = next();
        break;
      case '--repo':
        opts.repo = next();
        break;
      case '--site-url':
        opts.siteUrl = next();
        break;
      case '--build-all-node':
        opts.buildAllNode = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }

  if (!opts.outDir) {
    throw new Error('Missing required option: --out <dir>');
  }

  return opts;
}

function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const changedFilesText =
    opts.changedFilesPath && fs.existsSync(opts.changedFilesPath)
      ? fs.readFileSync(opts.changedFilesPath, 'utf8')
      : '';
  const changedApps = parseChangedApps(changedFilesText);

  const manifest = stagePreview({
    appsDir: opts.appsDir,
    outDir: opts.outDir,
    manifestPath: opts.manifestPath,
    changedApps,
    prNumber: opts.prNumber,
    commitSha: opts.commitSha,
    repo: opts.repo,
    siteUrl: opts.siteUrl,
    buildAllNode: opts.buildAllNode,
  });

  console.log(
    `Staged ${manifest.deployedApps.length} app(s) into ${opts.outDir} (${manifest.skippedApps.length} skipped unchanged Node app(s)).`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
