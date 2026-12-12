const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const check = path.resolve(__dirname, '..', 'check-local-workflow.js');

function sandbox(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'doctor test '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function run(dir, overrides = {}, script = check) {
  return spawnSync(process.execPath, [script], {
    cwd: dir, encoding: 'utf8',
    env: {
      PATH: process.env.PATH, TMPDIR: dir, HOME: dir, USERPROFILE: dir,
      CLAUDE_PROJECT_DIR: dir, WIKI_ROOT: dir, PRO_WORKFLOW_ALLOW_UNSAFE_GIT: '1',
      ...overrides,
    },
  });
}

test('doctor exercises the installed hooks and search CLIs in isolation', t => {
  const dir = sandbox(t);
  const result = run(dir);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /PASS  Commit/);
  assert.match(result.stdout, /PASS  Captured a rule/);
  assert.match(result.stdout, /PASS  Created a wiki/);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('doctor gives setup instructions for a missing build', t => {
  const dir = sandbox(t);
  const scripts = path.join(dir, 'scripts');
  fs.mkdirSync(scripts);
  const copy = path.join(scripts, path.basename(check));
  fs.copyFileSync(check, copy);
  const result = run(dir, {}, copy);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Missing dist\/db\/store.js.*npm ci.*npm run build/);
});

test('doctor fails and cleans up when wiki initialization cannot run Bash', t => {
  const dir = sandbox(t);
  const result = run(dir, { PATH: dir });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /wiki-cli\.js/);
  assert.match(result.stderr, /bash/);
  assert.doesNotMatch(result.stdout, /PASS  Created a wiki/);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('doctor reports a missing search CLI instead of passing an empty result', t => {
  const dir = sandbox(t);
  const root = path.resolve(__dirname, '..', '..');
  for (const name of ['scripts', 'skills']) fs.mkdirSync(path.join(dir, name));
  for (const dirName of ['node_modules', 'dist', 'skills/wiki-builder']) {
    fs.symlinkSync(path.join(root, dirName), path.join(dir, dirName), 'junction');
  }
  for (const file of ['check-local-workflow', 'commit-validate', 'secret-scan', 'git-blast-radius', 'learn-capture']) {
    const relative = path.join('scripts', file + '.js');
    fs.copyFileSync(path.join(root, relative), path.join(dir, relative));
  }
  const result = run(dir, {}, path.join(dir, 'scripts', path.basename(check)));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /wiki-query\/scripts\/query\.js/);
  assert.doesNotMatch(result.stdout, /PASS  Created a wiki/);
  assert.equal(fs.readdirSync(dir).some(file => file.startsWith('pro-workflow-check-')), false);
});
