import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  COMMIT_SHA_PLACEHOLDER,
  shouldExcludeEntry,
} from './stage-cloudflare-preview.mjs';
import {
  resolveHugoBaseUrl,
  stageProduction,
} from './stage-cloudflare-production.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content = '') {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function findExcludedEntries(dirPath, relBase = '') {
  const found = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const isDir = entry.isDirectory();
    const relPath = relBase ? `${relBase}/${entry.name}` : entry.name;
    if (shouldExcludeEntry(entry.name, isDir)) {
      found.push(relPath);
      continue;
    }
    if (isDir) {
      found.push(...findExcludedEntries(path.join(dirPath, entry.name), relPath));
    }
  }
  return found;
}

function copyRepoAppsWithoutBuildArtifacts(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') {
      continue;
    }
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyRepoAppsWithoutBuildArtifacts(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

describe('stage-cloudflare-production', () => {
  it('resolveHugoBaseUrl returns /blog/ by default, appends /blog/ to valid origins, and rejects invalid URLs', () => {
    assert.equal(resolveHugoBaseUrl(''), '/blog/');
    assert.equal(resolveHugoBaseUrl('   '), '/blog/');
    assert.equal(resolveHugoBaseUrl('https://example.com'), 'https://example.com/blog/');
    assert.equal(resolveHugoBaseUrl('https://example.com/'), 'https://example.com/blog/');
    assert.equal(resolveHugoBaseUrl('https://sub.example.com///'), 'https://sub.example.com/blog/');

    assert.throws(() => resolveHugoBaseUrl('example.com'), /root origin/i);
    assert.throws(() => resolveHugoBaseUrl('ftp://example.com'), /http:\/\/ and https:\/\//i);
    assert.throws(() => resolveHugoBaseUrl('https://example.com/blog'), /without a path/i);
    assert.throws(() => resolveHugoBaseUrl('https://example.com/?x=1'), /without a path/i);
    assert.throws(() => resolveHugoBaseUrl('https://example.com/#section'), /without a path/i);
  });

  it('stageProduction stages blog, 404.html, redirects, static apps, and Node apps without _headers', () => {
    const tmpRoot = makeTempDir('cf-prod-fixture-');
    try {
      const blogDir = path.join(tmpRoot, 'blog-public');
      const appsDir = path.join(tmpRoot, 'apps');
      const outDir = path.join(tmpRoot, 'out');
      const manifestPath = path.join(tmpRoot, 'manifest.json');

      writeFile(path.join(blogDir, 'index.html'), '<h1>Blog Home</h1>');
      writeFile(path.join(blogDir, '404.html'), '<h1>Not Found</h1>');
      writeFile(path.join(blogDir, 'p', 'hello', 'index.html'), '<p>Hello</p>');

      writeFile(path.join(appsDir, 'demo-static', 'index.html'), `<h1>Static</h1><span>${COMMIT_SHA_PLACEHOLDER}</span>`);
      writeFile(path.join(appsDir, 'demo-static', 'app.js'), 'console.log(1);');
      writeFile(path.join(appsDir, 'demo-static', 'app.test.js'), 'test');
      writeFile(path.join(appsDir, 'demo-static', 'README.md'), 'readme');
      writeFile(path.join(appsDir, 'demo-static', 'AGENTS.md'), 'agents');
      writeFile(path.join(appsDir, 'demo-static', 'serve.sh'), '#!/bin/sh');
      writeFile(path.join(appsDir, 'demo-static', 'doc', 'notes.md'), 'notes');
      writeFile(path.join(appsDir, 'demo-static', 'tests', 'suite.js'), 'suite');
      writeFile(path.join(appsDir, 'demo-static', '.hidden', 'secret.txt'), 'secret');
      writeFile(path.join(appsDir, 'demo-static', 'assets', 'nested', 'x.test.mjs'), 'test');

      const legacyHtmSrc = path.join(appsDir, 'legacy-htm', 'index.htm');
      writeFile(legacyHtmSrc, `<h1>Legacy</h1><span>${COMMIT_SHA_PLACEHOLDER}</span>`);

      writeFile(
        path.join(appsDir, 'demo-node', 'package.json'),
        JSON.stringify({ name: 'demo-node' }),
      );

      const builtApps = [];
      const manifest = stageProduction({
        appsDir,
        blogPublicDir: blogDir,
        outDir,
        manifestPath,
        commitSha: '1234567890abcdef',
        siteUrl: 'https://example.com/',
        buildNodeApp(appSrc, name) {
          builtApps.push(name);
          writeFile(
            path.join(appSrc, 'dist', 'index.html'),
            `<h1>Built Node</h1><span>${COMMIT_SHA_PLACEHOLDER}</span>`,
          );
          writeFile(path.join(appSrc, 'dist', 'assets', 'bundle.js'), 'console.log("ok");');
        },
      });

      // Blog, 404, root redirect, and absence of noindex _headers
      assert.equal(fs.readFileSync(path.join(outDir, 'blog', 'index.html'), 'utf8'), '<h1>Blog Home</h1>');
      assert.equal(fs.readFileSync(path.join(outDir, 'blog', 'p', 'hello', 'index.html'), 'utf8'), '<p>Hello</p>');
      assert.equal(fs.readFileSync(path.join(outDir, '404.html'), 'utf8'), '<h1>Not Found</h1>');
      assert.equal(fs.readFileSync(path.join(outDir, '_redirects'), 'utf8'), '/ /blog/ 302\n');
      assert.match(fs.readFileSync(path.join(outDir, 'index.html'), 'utf8'), /url=\/blog\//);
      assert.equal(fs.existsSync(path.join(outDir, '_headers')), false);

      // Static app exclusions & SHA stamping without mutating source
      const stagedStatic = fs.readFileSync(path.join(outDir, 'apps', 'demo-static', 'index.html'), 'utf8');
      assert.equal(stagedStatic, '<h1>Static</h1><span>1234567</span>');
      assert.equal(
        fs.readFileSync(path.join(appsDir, 'demo-static', 'index.html'), 'utf8').includes(COMMIT_SHA_PLACEHOLDER),
        true,
      );
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'demo-static', 'app.js')), true);
      assert.deepEqual(findExcludedEntries(path.join(outDir, 'apps', 'demo-static')), []);

      // index.htm duplicated to index.html and stamped
      const stagedLegacyHtm = fs.readFileSync(path.join(outDir, 'apps', 'legacy-htm', 'index.htm'), 'utf8');
      const stagedLegacyHtml = fs.readFileSync(path.join(outDir, 'apps', 'legacy-htm', 'index.html'), 'utf8');
      assert.equal(stagedLegacyHtm, '<h1>Legacy</h1><span>1234567</span>');
      assert.equal(stagedLegacyHtml, stagedLegacyHtm);
      assert.equal(fs.readFileSync(legacyHtmSrc, 'utf8').includes(COMMIT_SHA_PLACEHOLDER), true);

      // Node app built and dist copied + stamped
      assert.deepEqual(builtApps, ['demo-node']);
      assert.equal(
        fs.readFileSync(path.join(outDir, 'apps', 'demo-node', 'index.html'), 'utf8'),
        '<h1>Built Node</h1><span>1234567</span>',
      );
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'demo-node', 'assets', 'bundle.js')), true);

      // Manifest persisted accurately
      const diskManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      assert.deepEqual(diskManifest, manifest);
      assert.equal(manifest.siteUrl, 'https://example.com');
      assert.equal(manifest.blogBaseUrl, 'https://example.com/blog/');
      assert.equal(manifest.has404, true);
      assert.deepEqual(manifest.deployedApps, ['demo-node', 'demo-static', 'legacy-htm']);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('stageProduction fails clearly on missing blog output, missing Node dist, or missing app index.html', () => {
    const tmpRoot = makeTempDir('cf-prod-errors-');
    try {
      const appsDir = path.join(tmpRoot, 'apps');
      const blogDir = path.join(tmpRoot, 'blog-public');
      const outDir = path.join(tmpRoot, 'out');
      fs.mkdirSync(appsDir, { recursive: true });
      fs.mkdirSync(blogDir, { recursive: true });

      // Missing blog/public/index.html
      assert.throws(
        () => stageProduction({ appsDir, blogPublicDir: blogDir, outDir }),
        /Expected built Hugo site/i,
      );

      writeFile(path.join(blogDir, 'index.html'), '<h1>Blog</h1>');

      // Static app without index.html or index.htm
      writeFile(path.join(appsDir, 'broken-static', 'app.js'), 'console.log(1);');
      assert.throws(
        () => stageProduction({ appsDir, blogPublicDir: blogDir, outDir }),
        /Missing index\.html after staging static app: broken-static/i,
      );
      fs.rmSync(path.join(appsDir, 'broken-static'), { recursive: true, force: true });

      // Node app where buildNodeApp does not emit dist/
      writeFile(
        path.join(appsDir, 'broken-node', 'package.json'),
        JSON.stringify({ name: 'broken-node' }),
      );
      assert.throws(
        () =>
          stageProduction({
            appsDir,
            blogPublicDir: blogDir,
            outDir,
            buildNodeApp() {},
          }),
        /Expected build output directory missing/i,
      );
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('smoke-tests staging a temp copy of repository apps/ with stubbed Node builds', () => {
    const tmpRoot = makeTempDir('cf-prod-repo-smoke-');
    try {
      const blogDir = path.join(tmpRoot, 'blog-public');
      const appsCopyDir = path.join(tmpRoot, 'apps');
      const outDir = path.join(tmpRoot, 'out');
      const sha = 'abcdef1234567890';
      const shortSha = sha.slice(0, 7);

      writeFile(path.join(blogDir, 'index.html'), '<h1>Blog</h1>');
      copyRepoAppsWithoutBuildArtifacts(path.join(REPO_ROOT, 'apps'), appsCopyDir);

      const expectedApps = fs
        .readdirSync(appsCopyDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
        .map((entry) => entry.name)
        .sort();

      const builtNodeApps = [];
      const manifest = stageProduction({
        appsDir: appsCopyDir,
        blogPublicDir: blogDir,
        outDir,
        commitSha: sha,
        buildNodeApp(appSrc, name) {
          builtNodeApps.push(name);
          writeFile(path.join(appSrc, 'dist', 'index.html'), `<h1>${name}</h1>`);
        },
      });

      assert.deepEqual(manifest.deployedApps, expectedApps);
      assert.equal(manifest.has404, false);
      assert.equal(manifest.blogBaseUrl, '/blog/');
      assert.equal(fs.existsSync(path.join(outDir, '_headers')), false);
      assert.equal(builtNodeApps.includes('wealth-simulator'), true);

      for (const appName of expectedApps) {
        const stagedAppDir = path.join(outDir, 'apps', appName);
        assert.equal(fs.existsSync(path.join(stagedAppDir, 'index.html')), true, `Missing index.html for ${appName}`);
        assert.deepEqual(findExcludedEntries(stagedAppDir), [], `Excluded entries leaked for ${appName}`);
      }

      const astralSrc = fs.readFileSync(path.join(REPO_ROOT, 'apps', 'astral-empire', 'index.html'), 'utf8');
      const astralStaged = fs.readFileSync(path.join(outDir, 'apps', 'astral-empire', 'index.html'), 'utf8');
      assert.equal(astralSrc.includes(COMMIT_SHA_PLACEHOLDER), true);
      assert.equal(astralStaged.includes(COMMIT_SHA_PLACEHOLDER), false);
      assert.equal(astralStaged.includes(shortSha), true);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
