import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  COMMIT_SHA_PLACEHOLDER,
  normalizeSiteUrl,
  parseChangedApps,
  shouldExcludeEntry,
  stagePreview,
  stampCommitShaInHtml,
} from './stage-cloudflare-preview.mjs';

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

describe('stage-cloudflare-preview', () => {
  it('parseChangedApps extracts unique sorted app names and ignores non-app or hidden paths', () => {
    const input = [
      'blog/content/post.md',
      'apps/AGENTS.md',
      'apps/serve.sh',
      'apps/.hidden/index.html',
      '.github/workflows/preview-cloudflare-pages.yaml',
      '  apps/pw-gen/app.js  ',
      'apps/astral-empire/assets/art/solar.jpg',
      'apps/pw-gen/index.html',
      'apps/decisions/index.html',
      '',
    ].join('\r\n');

    assert.deepEqual(parseChangedApps(input), [
      'astral-empire',
      'decisions',
      'pw-gen',
    ]);
  });

  it('shouldExcludeEntry excludes dev/test categories while keeping runtime assets', () => {
    assert.equal(shouldExcludeEntry('doc', true), true);
    assert.equal(shouldExcludeEntry('.hidden', true), true);
    assert.equal(shouldExcludeEntry('assets', true), false);

    assert.equal(shouldExcludeEntry('engine.test.js', false), true);
    assert.equal(shouldExcludeEntry('widget.spec.js', false), true);
    assert.equal(shouldExcludeEntry('helper.test.mjs', false), true);
    assert.equal(shouldExcludeEntry('helper.spec.mjs', false), true);
    assert.equal(shouldExcludeEntry('README.md', false), true);
    assert.equal(shouldExcludeEntry('index.html', false), false);
    assert.equal(shouldExcludeEntry('app.js', false), false);
  });

  it('stampCommitShaInHtml trims, replaces all, escapes HTML, and ignores empty or missing inputs', () => {
    const tmpRoot = makeTempDir('cf-preview-sha-');
    try {
      const multiPath = path.join(tmpRoot, 'multi.html');
      writeFile(multiPath, `<p>${COMMIT_SHA_PLACEHOLDER}</p><span>${COMMIT_SHA_PLACEHOLDER}</span>`);
      assert.equal(stampCommitShaInHtml(multiPath, '  1234567890  '), true);
      assert.equal(fs.readFileSync(multiPath, 'utf8'), '<p>1234567</p><span>1234567</span>');

      const escapePath = path.join(tmpRoot, 'escape.html');
      writeFile(escapePath, `<span>${COMMIT_SHA_PLACEHOLDER}</span>`);
      assert.equal(stampCommitShaInHtml(escapePath, '<a&b>cd'), true);
      assert.equal(fs.readFileSync(escapePath, 'utf8'), '<span>&lt;a&amp;b&gt;cd</span>');

      const blankPath = path.join(tmpRoot, 'blank.html');
      writeFile(blankPath, `<span>${COMMIT_SHA_PLACEHOLDER}</span>`);
      assert.equal(stampCommitShaInHtml(blankPath, '   '), false);
      assert.equal(stampCommitShaInHtml(blankPath, ''), false);
      assert.equal(fs.readFileSync(blankPath, 'utf8'), `<span>${COMMIT_SHA_PLACEHOLDER}</span>`);

      const noPlaceholderPath = path.join(tmpRoot, 'plain.html');
      writeFile(noPlaceholderPath, '<h1>Plain</h1>');
      assert.equal(stampCommitShaInHtml(noPlaceholderPath, '1234567'), false);
      assert.equal(stampCommitShaInHtml(path.join(tmpRoot, 'missing.html'), '1234567'), false);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('stagePreview stages static apps, excludes nested dev files, stamps index.htm, skips unchanged Node apps, and emits launcher/manifest', () => {
    const tmpRoot = makeTempDir('cf-preview-fixture-');
    try {
      const appsDir = path.join(tmpRoot, 'apps');
      const outDir = path.join(tmpRoot, 'out');
      const manifestPath = path.join(tmpRoot, 'manifest.json');

      // Static app with root and nested excluded files/dirs
      writeFile(path.join(appsDir, 'demo-static', 'index.html'), `<h1>Demo</h1><span>${COMMIT_SHA_PLACEHOLDER}</span>`);
      writeFile(path.join(appsDir, 'demo-static', 'app.js'), 'console.log(1);');
      writeFile(path.join(appsDir, 'demo-static', 'engine.test.js'), 'test');
      writeFile(path.join(appsDir, 'demo-static', 'doc', 'spec.md'), 'spec');
      writeFile(path.join(appsDir, 'demo-static', 'tests', 'unit.js'), 'unit');
      writeFile(path.join(appsDir, 'demo-static', 'README.md'), 'readme');
      writeFile(path.join(appsDir, 'demo-static', 'serve.sh'), '#!/bin/sh');
      writeFile(path.join(appsDir, 'demo-static', 'assets', 'a.txt'), 'asset');
      writeFile(path.join(appsDir, 'demo-static', 'assets', 'sub', 'foo.test.js'), 'test');
      writeFile(path.join(appsDir, 'demo-static', 'assets', 'sub', 'foo.test.mjs'), 'test');
      writeFile(path.join(appsDir, 'demo-static', 'assets', 'sub', 'doc', 'note.md'), 'note');
      writeFile(path.join(appsDir, 'demo-static', 'assets', 'sub', '.hidden', 'secret.txt'), 'secret');

      // index.htm-only static app containing commit SHA placeholder
      const legacyHtmSrc = path.join(appsDir, 'legacy-htm', 'index.htm');
      writeFile(legacyHtmSrc, `<h1>Legacy</h1><span>${COMMIT_SHA_PLACEHOLDER}</span>`);

      // Unchanged Node app (must not invoke npm)
      writeFile(
        path.join(appsDir, 'unchanged-node', 'package.json'),
        JSON.stringify({ name: 'unchanged-node', scripts: { build: 'exit 1' } }),
      );

      const manifest = stagePreview({
        appsDir,
        outDir,
        manifestPath,
        changedApps: ['demo-static'],
        prNumber: '42',
        commitSha: '1234567890abcdef',
        repo: 'ankel/ankel.github.io',
        buildAllNode: false,
        builtAt: '2026-12-19T20:00:00.000Z',
      });

      // Static runtime files copied, root & nested excluded files/dirs omitted
      const stagedDemoHtml = fs.readFileSync(path.join(outDir, 'apps', 'demo-static', 'index.html'), 'utf8');
      assert.equal(stagedDemoHtml.includes('1234567'), true);
      assert.equal(stagedDemoHtml.includes(COMMIT_SHA_PLACEHOLDER), false);
      assert.equal(
        fs.readFileSync(path.join(appsDir, 'demo-static', 'index.html'), 'utf8').includes(COMMIT_SHA_PLACEHOLDER),
        true,
      );
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'demo-static', 'app.js')), true);
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'demo-static', 'assets', 'a.txt')), true);
      assert.deepEqual(findExcludedEntries(path.join(outDir, 'apps', 'demo-static')), []);

      // Omitted commitSha leaves placeholder untouched in staged HTML
      const outNoSha = path.join(tmpRoot, 'out-no-sha');
      stagePreview({
        appsDir,
        outDir: outNoSha,
        changedApps: [],
        buildAllNode: false,
      });
      assert.equal(
        fs.readFileSync(path.join(outNoSha, 'apps', 'demo-static', 'index.html'), 'utf8').includes(COMMIT_SHA_PLACEHOLDER),
        true,
      );

      // index.htm duplicated to index.html and both stamped without mutating source
      const stagedLegacyHtm = fs.readFileSync(path.join(outDir, 'apps', 'legacy-htm', 'index.htm'), 'utf8');
      const stagedLegacyHtml = fs.readFileSync(path.join(outDir, 'apps', 'legacy-htm', 'index.html'), 'utf8');
      assert.equal(stagedLegacyHtm, '<h1>Legacy</h1><span>1234567</span>');
      assert.equal(stagedLegacyHtml, stagedLegacyHtm);
      assert.equal(fs.readFileSync(legacyHtmSrc, 'utf8').includes(COMMIT_SHA_PLACEHOLDER), true);

      // Unchanged Node app skipped
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'unchanged-node')), false);

      // _headers prevents indexing
      assert.equal(
        fs.readFileSync(path.join(outDir, '_headers'), 'utf8'),
        '/*\n  X-Robots-Tag: noindex, nofollow\n',
      );

      // Launcher HTML exists in both locations with expected links and metadata
      const rootHtml = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
      const appsHtml = fs.readFileSync(path.join(outDir, 'apps', 'index.html'), 'utf8');
      assert.equal(rootHtml, appsHtml);
      assert.match(rootHtml, /id="changed-heading"/);
      assert.match(rootHtml, /PR #42/);
      assert.match(rootHtml, /1234567/);
      assert.match(rootHtml, /href="\/apps\/demo-static\/"/);
      assert.match(rootHtml, /href="\/apps\/legacy-htm\/"/);
      assert.match(
        rootHtml,
        /href="https:\/\/ankel\.github\.io\/apps\/unchanged-node\/"/,
      );

      // Manifest JSON matches return value
      const diskManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      assert.deepEqual(diskManifest, manifest);
      assert.deepEqual(manifest.deployedApps, ['demo-static', 'legacy-htm']);
      assert.deepEqual(manifest.skippedApps, ['unchanged-node']);
      assert.deepEqual(manifest.changedApps, ['demo-static']);
      assert.equal(manifest.prNumber, '42');
      assert.equal(manifest.commitSha, '1234567890abcdef');
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('smoke-tests staging the real repository apps/ directory without excluded artifacts', () => {
    const tmpRoot = makeTempDir('cf-preview-repo-smoke-');
    try {
      const appsDir = path.join(REPO_ROOT, 'apps');
      const outDir = path.join(tmpRoot, 'out');
      const sha = 'abcdef1234567890';
      const shortSha = sha.slice(0, 7);

      const repoApps = fs
        .readdirSync(appsDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
        .map((entry) => entry.name)
        .sort();
      const expectedSkipped = repoApps.filter((name) =>
        fs.existsSync(path.join(appsDir, name, 'package.json')),
      );
      const expectedDeployed = repoApps.filter((name) => !expectedSkipped.includes(name));

      const manifest = stagePreview({
        appsDir,
        outDir,
        changedApps: [],
        commitSha: sha,
        buildAllNode: false,
      });

      assert.deepEqual(manifest.deployedApps, expectedDeployed);
      assert.deepEqual(manifest.skippedApps, expectedSkipped);

      let stampedCount = 0;
      for (const appName of expectedDeployed) {
        const stagedAppDir = path.join(outDir, 'apps', appName);
        assert.equal(fs.existsSync(path.join(stagedAppDir, 'index.html')), true, `Missing index.html for ${appName}`);
        assert.deepEqual(findExcludedEntries(stagedAppDir), [], `Excluded entries leaked for ${appName}`);

        for (const htmlFile of ['index.html', 'index.htm']) {
          const srcHtmlPath = path.join(appsDir, appName, htmlFile);
          if (!fs.existsSync(srcHtmlPath)) continue;
          const srcHtml = fs.readFileSync(srcHtmlPath, 'utf8');
          if (!srcHtml.includes(COMMIT_SHA_PLACEHOLDER)) continue;

          const stagedHtml = fs.readFileSync(path.join(stagedAppDir, htmlFile), 'utf8');
          assert.equal(stagedHtml.includes(shortSha), true, `Missing short SHA in staged ${appName}/${htmlFile}`);
          assert.equal(stagedHtml.includes(COMMIT_SHA_PLACEHOLDER), false, `Unstamped placeholder in ${appName}/${htmlFile}`);
          assert.equal(
            fs.readFileSync(srcHtmlPath, 'utf8').includes(COMMIT_SHA_PLACEHOLDER),
            true,
            `Source ${appName}/${htmlFile} must not be mutated`,
          );
          stampedCount += 1;
        }
      }

      assert.ok(stampedCount > 0, 'Expected at least one repo app HTML to exercise SHA stamping');
      assert.equal(fs.existsSync(path.join(outDir, '_headers')), true);
      assert.equal(fs.existsSync(path.join(outDir, 'index.html')), true);
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'index.html')), true);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('normalizeSiteUrl validates origins and rejects invalid schemes, paths, queries, or hashes', () => {
    assert.equal(normalizeSiteUrl(''), '');
    assert.equal(normalizeSiteUrl('   '), '');
    assert.equal(normalizeSiteUrl('https://example.com'), 'https://example.com');
    assert.equal(normalizeSiteUrl('https://example.com/'), 'https://example.com');
    assert.equal(normalizeSiteUrl('  http://localhost:8080///  '), 'http://localhost:8080');

    assert.throws(() => normalizeSiteUrl('example.com'), /root origin/i);
    assert.throws(() => normalizeSiteUrl('ftp://example.com'), /http:\/\/ and https:\/\//i);
    assert.throws(() => normalizeSiteUrl('https://example.com/blog'), /without a path/i);
    assert.throws(() => normalizeSiteUrl('https://example.com/?a=1'), /without a path/i);
    assert.throws(() => normalizeSiteUrl('https://example.com/#top'), /without a path/i);
  });

  it('stagePreview points unchanged Node apps at siteUrl when set and falls back to GitHub Pages when omitted', () => {
    const tmpRoot = makeTempDir('cf-preview-site-url-');
    try {
      const appsDir = path.join(tmpRoot, 'apps');
      writeFile(path.join(appsDir, 'demo-static', 'index.html'), '<h1>Static</h1>');
      writeFile(
        path.join(appsDir, 'unchanged-node', 'package.json'),
        JSON.stringify({ name: 'unchanged-node', scripts: { build: 'exit 1' } }),
      );

      const outCustom = path.join(tmpRoot, 'out-custom');
      stagePreview({
        appsDir,
        outDir: outCustom,
        siteUrl: 'https://example.com/',
        buildAllNode: false,
      });
      const customHtml = fs.readFileSync(path.join(outCustom, 'index.html'), 'utf8');
      assert.match(customHtml, /href="https:\/\/example\.com\/apps\/unchanged-node\/"/);
      assert.doesNotMatch(customHtml, /ankel\.github\.io\/apps\/unchanged-node/);

      const outDefault = path.join(tmpRoot, 'out-default');
      stagePreview({
        appsDir,
        outDir: outDefault,
        buildAllNode: false,
      });
      const defaultHtml = fs.readFileSync(path.join(outDefault, 'index.html'), 'utf8');
      assert.match(defaultHtml, /href="https:\/\/ankel\.github\.io\/apps\/unchanged-node\/"/);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
