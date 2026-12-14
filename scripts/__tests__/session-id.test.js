// The session hooks key their state by the session_id Claude Code sends on stdin (#126).
// Claude Code does not set CLAUDE_SESSION_ID, and process.ppid is the short-lived shell
// that runs one hook command, so falling back to it gave every call a different id.
const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SCRIPTS = path.join(__dirname, '..');
const SESSION = 'abc123';

function env(tmp) {
  const e = { ...process.env, TMPDIR: tmp, TMP: tmp, TEMP: tmp };
  delete e.CLAUDE_SESSION_ID;
  return e;
}

function run(scriptPath, tmp, payload = {}) {
  return spawnSync(process.execPath, [scriptPath], {
    input: JSON.stringify({ session_id: SESSION, cwd: tmp, ...payload }),
    env: env(tmp),
    cwd: tmp,
    encoding: 'utf8',
  });
}

// A copy of the scripts next to a stand-in dist/ store that records each session id it is given.
function withFakeStore(fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-sid-'));
  try {
    fs.mkdirSync(path.join(root, 'scripts', 'lib'), { recursive: true });
    for (const f of ['session-start.js', 'session-end.js', 'quality-gate.js']) {
      fs.copyFileSync(path.join(SCRIPTS, f), path.join(root, 'scripts', f));
    }
    fs.copyFileSync(path.join(SCRIPTS, 'lib', 'hook-input.js'), path.join(root, 'scripts', 'lib', 'hook-input.js'));
    const calls = path.join(root, 'calls.log');
    fs.mkdirSync(path.join(root, 'dist', 'db'), { recursive: true });
    fs.mkdirSync(path.join(root, 'dist', 'search'), { recursive: true });
    fs.writeFileSync(path.join(root, 'dist', 'db', 'store.js'), `
const fs = require('fs');
const log = (m, id) => fs.appendFileSync(${JSON.stringify(calls)}, m + ' ' + id + '\\n');
exports.createStore = () => ({
  db: {},
  startSession: (id) => log('start', id),
  getSession: (id) => { log('get', id); return { edit_count: 0, corrections_count: 0, prompts_count: 0 }; },
  endSession: (id) => log('end', id),
  updateSessionCounts: (id) => log('count', id),
  getRecentSessions: () => [],
  close: () => {},
});
`);
    fs.writeFileSync(path.join(root, 'dist', 'search', 'fts.js'), 'exports.getRecentLearnings = () => [];\n');
    fn(root, () => (fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8').trim().split('\n') : []));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

// quality-gate.js copied to a folder with no dist/, so it uses its temp-file fallback even
// after `npm run build`, when the repository's copy would open the built store instead.
function storelessQualityGate(root) {
  fs.mkdirSync(path.join(root, 'scripts', 'lib'), { recursive: true });
  fs.copyFileSync(path.join(SCRIPTS, 'quality-gate.js'), path.join(root, 'scripts', 'quality-gate.js'));
  fs.copyFileSync(path.join(SCRIPTS, 'lib', 'hook-input.js'), path.join(root, 'scripts', 'lib', 'hook-input.js'));
  return path.join(root, 'scripts', 'quality-gate.js');
}

test('session-start, quality-gate and session-end use the session_id from stdin', () => {
  withFakeStore((root, calls) => {
    for (const f of ['session-start.js', 'quality-gate.js', 'session-end.js']) {
      const r = run(path.join(root, 'scripts', f), root);
      assert.equal(r.status, 0, r.stderr);
    }
    const ids = calls().map((l) => l.split(' ')[1]);
    assert.ok(ids.length >= 3, `the store was used: ${calls().join(', ')}`);
    assert.deepEqual([...new Set(ids)], [SESSION], `every call used the stdin session id: ${calls().join(', ')}`);
  });
});

test('without a store, quality-gate counts edits for the same session across calls', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-sid-'));
  try {
    const gate = storelessQualityGate(tmp);
    for (let i = 0; i < 2; i++) assert.equal(run(gate, tmp).status, 0);
    const file = path.join(tmp, 'pro-workflow', `edit-count-${SESSION}`);
    assert.equal(fs.readFileSync(file, 'utf8').trim(), '2');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('tool-call-budget and read-before-write keep per-session state under the stdin session id', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-sid-'));
  try {
    for (let i = 0; i < 2; i++) {
      assert.equal(run(path.join(SCRIPTS, 'tool-call-budget.js'), tmp, { tool_name: 'Read' }).status, 0);
    }
    assert.equal(fs.readFileSync(path.join(tmp, 'pro-workflow', `tool-budget-${SESSION}`), 'utf8').trim(), '2');
    const target = path.join(tmp, 'a.txt');
    run(path.join(SCRIPTS, 'read-before-write.js'), tmp, { tool_name: 'Read', tool_input: { file_path: target } });
    assert.ok(fs.existsSync(path.join(tmp, 'pro-workflow', `reads-${SESSION}.json`)));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('a session_id with path characters cannot leave the temp directory', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-sid-'));
  try {
    const r = run(storelessQualityGate(tmp), tmp, { session_id: '../../evil' });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(fs.existsSync(path.join(tmp, 'pro-workflow', 'edit-count-evil')));
    assert.ok(!fs.existsSync(path.join(tmp, 'edit-count-evil')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
