import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  copyStaticDir,
  normalizeSiteUrl,
  stampCommitShaInHtml,
} from './stage-cloudflare-preview.mjs';

/**
 * Resolves Hugo's --baseURL from an optional root site origin URL.
 * Returns "<origin>/blog/" when siteUrl is provided, or "/blog/" otherwise.
 */
export function resolveHugoBaseUrl(siteUrl = '') {
  const normalized = normalizeSiteUrl(siteUrl);
  return normalized ? `${normalized}/blog/` : '/blog/';
}

/**
 * Generates a fallback root redirect HTML page sending visitors to /blog/.
 */
export function buildRootRedirectHtml() {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Redirecting...</title>
    <link rel="canonical" href="/blog/" />
    <meta http-equiv="refresh" content="0; url=/blog/" />
  </head>
  <body>
    <p>Redirecting to <a href="/blog/">/blog/</a>...</p>
  </body>
</html>
`;
}

function defaultBuildNodeApp(appSrc) {
  execFileSync('npm', ['ci'], { cwd: appSrc, stdio: 'inherit' });
  execFileSync('npm', ['run', 'build'], { cwd: appSrc, stdio: 'inherit' });
}

/**
 * Stages the full production site (Hugo blog under /blog/, all apps under /apps/,
 * root / -> /blog/ redirect, and optional /404.html) for Cloudflare Pages deployment.
 */
export function stageProduction({
  appsDir = path.resolve('apps'),
  blogPublicDir = path.resolve('blog/public'),
  outDir,
  manifestPath = '',
  commitSha = '',
  siteUrl = '',
  buildNodeApp = defaultBuildNodeApp,
} = {}) {
  if (!outDir) {
    throw new Error('outDir is required');
  }

  const normalizedSiteUrl = normalizeSiteUrl(siteUrl);
  const blogBaseUrl = resolveHugoBaseUrl(normalizedSiteUrl);

  const blogIndexPath = path.join(blogPublicDir, 'index.html');
  if (!fs.existsSync(blogPublicDir) || !fs.existsSync(blogIndexPath)) {
    throw new Error(
      `Expected built Hugo site with index.html at: ${blogPublicDir}`,
    );
  }

  const blogOutDir = path.join(outDir, 'blog');
  const appsOutDir = path.join(outDir, 'apps');

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(blogOutDir, { recursive: true });
  fs.mkdirSync(appsOutDir, { recursive: true });

  fs.cpSync(blogPublicDir, blogOutDir, { recursive: true });

  const blog404Src = path.join(blogPublicDir, '404.html');
  const has404 = fs.existsSync(blog404Src);
  if (has404) {
    fs.copyFileSync(blog404Src, path.join(outDir, '404.html'));
  }

  const appEntries = fs
    .readdirSync(appsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  const apps = [];

  for (const entry of appEntries) {
    const name = entry.name;
    const appSrc = path.join(appsDir, name);
    const appDest = path.join(appsOutDir, name);
    const hasPackageJson = fs.existsSync(path.join(appSrc, 'package.json'));

    if (hasPackageJson) {
      buildNodeApp(appSrc, name);
      const distDir = path.join(appSrc, 'dist');
      if (!fs.existsSync(distDir)) {
        throw new Error(`Expected build output directory missing: ${distDir}`);
      }
      fs.cpSync(distDir, appDest, { recursive: true });
      stampCommitShaInHtml(path.join(appDest, 'index.html'), commitSha);
      stampCommitShaInHtml(path.join(appDest, 'index.htm'), commitSha);
      if (!fs.existsSync(path.join(appDest, 'index.html'))) {
        throw new Error(`Missing index.html after staging Node app: ${name}`);
      }
      apps.push({ name, type: 'node', status: 'deployed' });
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
    if (!fs.existsSync(indexHtmlPath)) {
      throw new Error(`Missing index.html after staging static app: ${name}`);
    }
    apps.push({ name, type: 'static', status: 'deployed' });
  }

  fs.writeFileSync(path.join(outDir, '_redirects'), '/ /blog/ 302\n', 'utf8');
  fs.writeFileSync(path.join(outDir, 'index.html'), buildRootRedirectHtml(), 'utf8');

  const manifest = {
    commitSha: commitSha || null,
    siteUrl: normalizedSiteUrl || null,
    blogBaseUrl,
    deployedApps: apps.map((app) => app.name),
    apps,
    has404,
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
    blogPublicDir: path.resolve('blog/public'),
    outDir: '',
    manifestPath: '',
    commitSha: '',
    siteUrl: '',
    printHugoBaseUrl: false,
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
      case '--blog-dir':
        opts.blogPublicDir = path.resolve(next());
        break;
      case '--out':
        opts.outDir = path.resolve(next());
        break;
      case '--manifest':
        opts.manifestPath = path.resolve(next());
        break;
      case '--commit-sha':
        opts.commitSha = next();
        break;
      case '--site-url':
        opts.siteUrl = next();
        break;
      case '--print-hugo-base-url':
        opts.printHugoBaseUrl = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }

  if (!opts.printHugoBaseUrl && !opts.outDir) {
    throw new Error('Missing required option: --out <dir>');
  }

  return opts;
}

function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.printHugoBaseUrl) {
    console.log(resolveHugoBaseUrl(opts.siteUrl));
    return;
  }

  const manifest = stageProduction({
    appsDir: opts.appsDir,
    blogPublicDir: opts.blogPublicDir,
    outDir: opts.outDir,
    manifestPath: opts.manifestPath,
    commitSha: opts.commitSha,
    siteUrl: opts.siteUrl,
  });

  console.log(
    `Staged Hugo blog (${manifest.blogBaseUrl}) and ${manifest.deployedApps.length} app(s) into ${opts.outDir}.`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
