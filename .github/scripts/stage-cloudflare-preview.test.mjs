import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  parseChangedApps,
  shouldExcludeEntry,
  stagePreview,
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

describe('stage-cloudflare-preview', () => {
  it('parseChangedApps extracts unique sorted app names and ignores non-app paths', () => {
    const input = [
      'blog/content/post.md',
      'apps/AGENTS.md',
      'apps/serve.sh',
      '.github/workflows/preview-cloudflare-pages.yaml',
      'apps/pw-gen/app.js',
      'apps/astral-empire/assets/art/solar.jpg',
      'apps/pw-gen/index.html',
      'apps/decisions/index.html',
      '',
    ].join('\n');

    assert.deepEqual(parseChangedApps(input), [
      'astral-empire',
      'decisions',
      'pw-gen',
    ]);
  });

  it('shouldExcludeEntry excludes dev/test artifacts while keeping runtime assets', () => {
    // Directories
    assert.equal(shouldExcludeEntry('tests', true), true);
    assert.equal(shouldExcludeEntry('doc', true), true);
    assert.equal(shouldExcludeEntry('node_modules', true), true);
    assert.equal(shouldExcludeEntry('.git', true), true);
    assert.equal(shouldExcludeEntry('.github', true), true);
    assert.equal(shouldExcludeEntry('.hidden', true), true);
    assert.equal(shouldExcludeEntry('assets', true), false);

    // Files
    assert.equal(shouldExcludeEntry('engine.test.js', false), true);
    assert.equal(shouldExcludeEntry('widget.spec.js', false), true);
    assert.equal(shouldExcludeEntry('README.md', false), true);
    assert.equal(shouldExcludeEntry('serve.sh', false), true);
    assert.equal(shouldExcludeEntry('AGENTS.md', false), true);
    assert.equal(shouldExcludeEntry('.DS_Store', false), true);
    assert.equal(shouldExcludeEntry('index.html', false), false);
    assert.equal(shouldExcludeEntry('index.htm', false), false);
    assert.equal(shouldExcludeEntry('app.js', false), false);
    assert.equal(shouldExcludeEntry('style.css', false), false);
  });

  it('stagePreview stages static apps, duplicates index.htm, skips unchanged Node apps, and emits launcher/manifest', () => {
    const tmpRoot = makeTempDir('cf-preview-fixture-');
    try {
      const appsDir = path.join(tmpRoot, 'apps');
      const outDir = path.join(tmpRoot, 'out');
      const manifestPath = path.join(tmpRoot, 'manifest.json');

      // Static app with excluded files/dirs
      writeFile(path.join(appsDir, 'demo-static', 'index.html'), '<h1>Demo</h1><span>__COMMIT_SHA__</span>');
      writeFile(path.join(appsDir, 'demo-static', 'app.js'), 'console.log(1);');
      writeFile(path.join(appsDir, 'demo-static', 'engine.test.js'), 'test');
      writeFile(path.join(appsDir, 'demo-static', 'doc', 'spec.md'), 'spec');
      writeFile(path.join(appsDir, 'demo-static', 'tests', 'unit.js'), 'unit');
      writeFile(path.join(appsDir, 'demo-static', 'README.md'), 'readme');
      writeFile(path.join(appsDir, 'demo-static', 'serve.sh'), '#!/bin/sh');
      writeFile(path.join(appsDir, 'demo-static', 'assets', 'a.txt'), 'asset');

      // index.htm-only static app
      writeFile(path.join(appsDir, 'legacy-htm', 'index.htm'), '<h1>Legacy</h1>');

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

      // Static runtime files copied, excluded files/dirs omitted
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'demo-static', 'index.html')), true);
      const stagedDemoHtml = fs.readFileSync(path.join(outDir, 'apps', 'demo-static', 'index.html'), 'utf8');
      assert.equal(stagedDemoHtml.includes('1234567'), true);
      assert.equal(stagedDemoHtml.includes('__COMMIT_SHA__'), false);
      assert.equal(
        fs.readFileSync(path.join(appsDir, 'demo-static', 'index.html'), 'utf8').includes('__COMMIT_SHA__'),
        true,
      );
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'demo-static', 'app.js')), true);
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'demo-static', 'assets', 'a.txt')), true);
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'demo-static', 'engine.test.js')), false);
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'demo-static', 'doc')), false);
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'demo-static', 'tests')), false);
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'demo-static', 'README.md')), false);
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'demo-static', 'serve.sh')), false);

      // Omitted commitSha leaves placeholder untouched in staged HTML
      const outNoSha = path.join(tmpRoot, 'out-no-sha');
      stagePreview({
        appsDir,
        outDir: outNoSha,
        changedApps: [],
        buildAllNode: false,
      });
      assert.equal(
        fs.readFileSync(path.join(outNoSha, 'apps', 'demo-static', 'index.html'), 'utf8').includes('__COMMIT_SHA__'),
        true,
      );

      // index.htm duplicated to index.html
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'legacy-htm', 'index.htm')), true);
      assert.equal(
        fs.readFileSync(path.join(outDir, 'apps', 'legacy-htm', 'index.html'), 'utf8'),
        '<h1>Legacy</h1>',
      );

      // Unchanged Node app skipped
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'unchanged-node')), false);

      // _headers prevents indexing
      assert.equal(
        fs.readFileSync(path.join(outDir, '_headers'), 'utf8'),
        '/*\n  X-Robots-Tag: noindex, nofollow\n',
      );

      // Launcher HTML exists in both locations with expected links
      const rootHtml = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
      const appsHtml = fs.readFileSync(path.join(outDir, 'apps', 'index.html'), 'utf8');
      assert.equal(rootHtml, appsHtml);
      assert.match(rootHtml, /Changed in this PR/);
      assert.match(rootHtml, /PR #42/);
      assert.match(rootHtml, /1234567/);
      assert.match(rootHtml, /href="\/apps\/demo-static\/"/);
      assert.match(rootHtml, /href="\/apps\/legacy-htm\/"/);
      assert.match(
        rootHtml,
        /href="https:\/\/ankel\.github\.io\/apps\/unchanged-node\/"/,
      );
      assert.match(rootHtml, /unchanged · prod/);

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

  it('smoke-tests staging the real repository apps/ directory', () => {
    const tmpRoot = makeTempDir('cf-preview-repo-smoke-');
    try {
      const outDir = path.join(tmpRoot, 'out');
      const manifest = stagePreview({
        appsDir: path.join(REPO_ROOT, 'apps'),
        outDir,
        changedApps: [],
        commitSha: 'abcdef1234567890',
        buildAllNode: false,
      });

      assert.ok(manifest.deployedApps.includes('astral-empire'));
      assert.ok(manifest.deployedApps.includes('decisions'));
      assert.ok(manifest.deployedApps.includes('oakville-snow-globe'));
      assert.ok(manifest.deployedApps.includes('portfolio-rebalance'));
      assert.ok(manifest.deployedApps.includes('pw-gen'));
      assert.ok(manifest.deployedApps.includes('sleep-sound'));
      assert.deepEqual(manifest.skippedApps, ['wealth-simulator']);
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'sleep-sound', 'index.html')), true);
      const stagedAstralHtml = fs.readFileSync(path.join(outDir, 'apps', 'astral-empire', 'index.html'), 'utf8');
      assert.equal(stagedAstralHtml.includes('abcdef1'), true);
      assert.equal(stagedAstralHtml.includes('__COMMIT_SHA__'), false);
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'astral-empire', 'engine.test.js')), false);
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'astral-empire', 'doc')), false);
      assert.equal(
        fs.readFileSync(path.join(REPO_ROOT, 'apps', 'astral-empire', 'index.html'), 'utf8').includes('__COMMIT_SHA__'),
        true,
      );
      assert.equal(
        fs.existsSync(path.join(outDir, 'apps', 'oakville-snow-globe', 'globe-logic.test.js')),
        false,
      );
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'pw-gen', 'pw-gen.test.js')), false);
      assert.equal(fs.existsSync(path.join(outDir, '_headers')), true);
      assert.equal(fs.existsSync(path.join(outDir, 'index.html')), true);
      assert.equal(fs.existsSync(path.join(outDir, 'apps', 'index.html')), true);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
