import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../mac-install.sh', import.meta.url));
const payload = 'fixture installer';
const digest = 'sha256:' + createHash('sha256').update(payload).digest('hex');
const repos = {
  stable: 'BDIH-Launcher', beta: 'BDIH-Launcher',
  staging: 'BDIH-Launcher-TestProduction', nightly: 'BDIH-Launcher-nightly',
};

test('macOS installer selects channels, verifies downloads and handles failures', { skip: process.platform !== 'darwin' }, () => {
  const root = mkdtempSync(path.join(tmpdir(), 'bdih-script-test-'));
  try {
    const bin = path.join(root, 'bin');
    mkdirSync(bin);
    writeFileSync(path.join(bin, 'curl'), `#!/usr/bin/env node
const fs = require('fs');
const args = process.argv.slice(2);
const url = args.find(a => a.startsWith('https://'));
const out = args[args.indexOf('-o') + 1];
if (url.includes('api.github.com')) {
  if (!url.includes('/' + process.env.EXPECT_REPO + '/releases?')) process.exit(22);
  fs.writeFileSync(out, fs.readFileSync(process.env.FIXTURE));
} else fs.writeFileSync(out, process.env.ARCHIVE ? fs.readFileSync(process.env.ARCHIVE) : 'fixture installer');
`, { mode: 0o755 });
    writeFileSync(path.join(bin, 'open'), '#!/bin/bash\nexit 99\n', { mode: 0o755 });
    const fixture = path.join(root, 'releases.json');
    function release(tag, repo, prerelease, date = '2026-10-01T00:00:00Z', extra = {}) {
      return { tag_name: tag, prerelease, published_at: date, assets: ['dmg', 'zip'].map(ext => ({
        name: `BDIH-Launcher-${tag}.${ext}`,
        browser_download_url: `https://github.com/Bob-Ddong-Iri-Hoyo/${repo}/releases/download/${tag}/installer.${ext}`,
        digest,
      })), ...extra };
    }
    function run(channel, releases, ...args) {
      writeFileSync(fixture, JSON.stringify(releases));
      return spawnSync('bash', [script, channel, '--download-only', '--output-dir', path.join(root, channel), ...args], {
        encoding: 'utf8', env: { ...process.env, PATH: bin + ':' + process.env.PATH, FIXTURE: fixture, EXPECT_REPO: repos[channel] },
      });
    }
    for (const channel of Object.keys(repos)) {
      const repo = repos[channel];
      const tag = { stable: 'v1.2.0', beta: 'v1.2.0-beta.10', staging: 'v1.2.0-rc.2', nightly: 'v1.2.0-nightly.20261023' }[channel];
      const selected = release(tag, repo, channel !== 'stable');
      const others = channel === 'stable' || channel === 'beta'
        ? [release('v1.2.0-beta.2', repo, true, '2026-10-22T00:00:00Z'), release('v1.1.0', repo, false)]
        : [release(tag + '.old', repo, true, '2026-09-01T00:00:00Z')];
      const releases = [release('v9.0.0', repo, false, undefined, { draft: true }), ...others, selected];
      const result = run(channel, releases, '--format', 'zip');
      assert.equal(result.status, 0, result.stderr);
      assert.equal(readFileSync(path.join(root, channel, `BDIH-Launcher-${tag}.zip`), 'utf8'), payload);
      assert.match(result.stdout, /SHA-256 verified/);
      assert.notEqual(run(channel, releases, '--format', 'zip').status, 0, 'must refuse overwrite');
    }
    assert.notEqual(run('stable', []).status, 0, 'empty channel must fail');
    const corrupt = release('v2.0.0', repos.stable, false);
    corrupt.assets[1].digest = 'sha256:' + '0'.repeat(64);
    assert.notEqual(run('stable', [corrupt]).status, 0, 'digest mismatch must fail');
    assert.deepEqual(readdirSync(path.join(root, 'stable')), ['BDIH-Launcher-v1.2.0.zip']);
    // Use a real ZIP and ditto, but install only into an isolated temporary directory.
    const app = path.join(root, 'source', 'BDIH Launcher.app');
    mkdirSync(path.join(app, 'Contents', 'MacOS'), { recursive: true });
    writeFileSync(path.join(app, 'Contents', 'Info.plist'), '<plist/>');
    writeFileSync(path.join(app, 'Contents', 'MacOS', 'launcher'), 'new app');
    const archive = path.join(root, 'app.zip');
    assert.equal(spawnSync('ditto', ['-c', '-k', '--keepParent', app, archive]).status, 0);
    const installRelease = release('v3.0.0', repos.stable, false);
    installRelease.assets[1].digest = 'sha256:' + createHash('sha256').update(readFileSync(archive)).digest('hex');
    writeFileSync(fixture, JSON.stringify([installRelease]));
    const installDir = path.join(root, 'Applications');
    mkdirSync(installDir);
    const installedApp = path.join(installDir, 'BDIH Launcher.app');
    function install() {
      return spawnSync('bash', [script, '--install-dir', installDir], {
        encoding: 'utf8', env: { ...process.env, PATH: bin + ':' + process.env.PATH,
          FIXTURE: fixture, EXPECT_REPO: repos.stable, ARCHIVE: archive },
      });
    }
    let result = install();
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Installed:/);
    assert.equal(readFileSync(path.join(installedApp, 'Contents', 'MacOS', 'launcher'), 'utf8'), 'new app');
    writeFileSync(path.join(installedApp, 'old-file'), 'old');
    result = install();
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(readdirSync(installedApp), ['Contents'], 'replacement must not merge old files');
    writeFileSync(path.join(installedApp, 'old-file'), 'keep on failure');
    writeFileSync(path.join(bin, 'mv'), `#!/bin/bash
case "$1" in
  */.bdih-install.*/"BDIH Launcher.app") exit 1 ;;
esac
exec /bin/mv "$@"
`, { mode: 0o755 });
    result = install();
    assert.notEqual(result.status, 0, 'replacement failure must be reported');
    assert.equal(readFileSync(path.join(installedApp, 'old-file'), 'utf8'), 'keep on failure');
    assert.deepEqual(readdirSync(installDir), ['BDIH Launcher.app'], 'staging directory must be cleaned');
    assert.notEqual(spawnSync('bash', [script, '--channel', 'invalid']).status, 0);
    assert.notEqual(spawnSync('bash', [script, '--output-dir']).status, 0);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
