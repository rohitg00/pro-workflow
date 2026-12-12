const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const helper = path.resolve(__dirname, '../../skills/session-handoff/scripts/checkpoint.cjs');

function fixture(t) {
  const cwd = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-')));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const env = {
    ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(cwd),
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: os.devNull,
  };
  const git = (...args) => execFileSync('git', args, { cwd, env });
  const write = (name, value) => fs.writeFileSync(path.join(cwd, name), value);
  function run(expectedState, ...args) {
    const result = spawnSync(process.execPath, [helper, ...args], { cwd, env, encoding: 'utf8' });
    assert.equal(result.stderr, '');
    assert.equal(result.status, { captured: 0, matched: 0, changed: 1, unverified: 2 }[expectedState]);
    const report = JSON.parse(result.stdout);
    assert.equal(report.state, expectedState);
    return report;
  }
  function init() {
    if (!fs.existsSync(path.join(cwd, '.git'))) git('init', '-q', '-b', 'main');
    write('a', 'base');
    git('add', 'a');
    git('-c', 'user.name=Example', '-c', 'user.email=test@example.org', 'commit', '-qm', 'initial');
  }
  return { cwd, git, init, write, run };
}

test('outside Git and malformed comparisons cannot claim a match or run text', t => {
  const { run, cwd, init } = fixture(t);
  assert.equal(run('unverified').fingerprint, undefined);
  init();
  run('unverified', '--check');
  run('unverified', '--check', '$(touch should-not-exist)');
  assert.equal(fs.existsSync(path.join(cwd, 'should-not-exist')), false);
});

test('distinguishes checkout, branch, commit and detached or unborn HEAD', t => {
  const { git, run, init } = fixture(t);
  git('init', '-q', '-b', 'main');
  assert.equal(run('captured').head, null);
  init();
  const { head, fingerprint } = run('captured');
  assert.match(fingerprint, /^[0-9a-f]{64}$/);
  run('matched', '--check', fingerprint);
  git('switch', '--quiet', '-c', 'other');
  assert.equal(run('changed', '--check', fingerprint).head, head);
  git('switch', '--quiet', '--detach', head);
  run('changed', '--check', fingerprint);
  git('switch', '--quiet', 'main');
  git('-c', 'user.name=Example', '-c', 'user.email=test@example.org', 'commit', '-qm', 'next', '--allow-empty');
  assert.notEqual(run('changed', '--check', fingerprint).head, head);
  const copy = fixture(t);
  git('clone', '--quiet', '.', copy.cwd);
  const current = run('captured');
  assert.equal(copy.run('changed', '--check', current.fingerprint).head, current.head);
});

test('detects same-status edits in both the index and worktree without refreshing the index', t => {
  const { cwd, init, write, git, run } = fixture(t);
  init();
  write('a', 'stage one');
  git('add', 'a');
  write('a', 'local one');
  const index = path.join(cwd, '.git/index');
  const prior = fs.readFileSync(index);
  const first = run('captured');
  assert.equal(first.staged, 1);
  assert.equal(first.unstaged, 1);
  assert.deepEqual(fs.readFileSync(index), prior);
  write('a', 'local two');
  run('changed', '--check', first.fingerprint);
  write('a', 'stage two');
  git('add', 'a');
  write('a', 'local one');
  run('changed', '--check', first.fingerprint);
});

test('untracked contents count, ignored files do not and reports omit names and remotes', t => {
  const { init, git, write, run } = fixture(t);
  init();
  git('remote', 'add', 'origin', 'https://example.org/private-repo');
  write('.git/info/exclude', 'ignored\n');
  const name = process.platform === 'win32' ? 'private draft' : 'private\ndraft';
  write(name, 'unpublished');
  const report = run('captured');
  assert.equal(report.untracked, 1);
  assert.doesNotMatch(JSON.stringify(report), /private|unpublished|example\.org/);
  write('ignored', 'ignored change');
  run('matched', '--check', report.fingerprint);
  write(name, 'replacement');
  run('changed', '--check', report.fingerprint);
});

test('an untracked nested repository leaves the state unverified', t => {
  const { init, git, run } = fixture(t);
  init();
  git('init', '--quiet', 'nested');
  assert.equal(run('unverified').fingerprint, undefined);
});

test('a large untracked file cannot produce a partial match', t => {
  const { cwd, init, write, run } = fixture(t);
  init();
  const clean = run('captured');
  write('large', '');
  fs.truncateSync(path.join(cwd, 'large'), 64 * 1024 * 1024 + 1);
  assert.equal(run('unverified', '--check', clean.fingerprint).fingerprint, undefined);
});

test('executable bits and symlink targets affect untracked state without following links', {
  skip: process.platform === 'win32',
}, t => {
  const { cwd, init, write, run } = fixture(t);
  init();
  write('script', 'echo ok');
  const before = run('captured');
  fs.chmodSync(path.join(cwd, 'script'), 0o755);
  run('changed', '--check', before.fingerprint);
  const link = path.join(cwd, 'link');
  fs.symlinkSync('absent', link);
  const first = run('captured');
  fs.unlinkSync(link);
  fs.symlinkSync('other', link);
  run('changed', '--check', first.fingerprint);
});

test('changes hidden by index flags cannot produce a match', t => {
  for (const flag of ['--assume-unchanged', '--skip-worktree']) {
    const { git, init, write, run } = fixture(t);
    init();
    const { fingerprint } = run('captured');
    git('update-index', flag, 'a');
    write('a', 'edited despite flag');
    assert.equal(run('unverified', '--check', fingerprint).fingerprint, undefined);
  }
});
