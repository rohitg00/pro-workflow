#!/usr/bin/env node
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

function check(home) {
  // Allow only the path needed by the wiki's Bash scripts. In particular,
  // WIKI_ROOT, BASH_ENV and the user's guard overrides must not leak in.
  const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, TMPDIR: home };
  function run(script, args = [], payload, expected = 0) {
    const result = spawnSync(process.execPath, [path.join(root, script), ...args], {
      cwd: home, env, encoding: 'utf8', input: JSON.stringify(payload), timeout: 15000,
    });
    if (result.error) throw result.error;
    if (result.status !== expected) {
      const detail = result.stderr.match(/Error: .+/)?.[0] || result.stderr.trim().split('\n')[0];
      throw new Error(`${script} expected exit ${expected}, got ${result.signal || result.status}. ${detail}`);
    }
    return result;
  }

  // These are hook inputs, never shell commands.
  for (const [name, allowed, blocked] of [
    ['commit-validate', { command: 'git commit -m "fix: retry"' }, { command: 'git commit -m "retry"' }],
    ['git-blast-radius', { command: 'git status' }, { command: 'git reset --hard' }],
    ['secret-scan', { file_path: 'notes.md' }, { file_path: '.env' }],
  ]) {
    const script = 'scripts/' + name + '.js';
    run(script, [], { tool_input: allowed });
    run(script, [], { tool_input: blocked }, 2);
  }
  console.log('PASS  Commit, Git and secret guards accepted and blocked the expected inputs.');

  const rule = 'Reuse the idempotency key when retrying a payment.';
  const capture = run('scripts/learn-capture.js', [], { last_assistant_message: '[LEARN] Testing: ' + rule });
  // The hook exits successfully even on a failed write. Read back its data
  // from a different process and never initialize a replacement database.
  const dbPath = path.join(home, '.pro-workflow', 'data.db');
  assert.ok(fs.existsSync(dbPath), 'No database after capture. ' + capture.stderr.trim());
  const Database = require('better-sqlite3');
  const { searchLearnings } = require('../dist/search/fts.js');
  const db = new Database(dbPath, { readonly: true });
  try {
    assert.deepEqual(searchLearnings(db, 'idempotency').map(row => row.rule), [rule], 'Expected one saved rule');
    assert.deepEqual(searchLearnings(db, 'snowshoe'), [], 'Unexpected rule match');
  } finally {
    db.close();
  }
  console.log('PASS  Captured a rule, retrieved it by keyword and verified an unrelated query returned no results.');

  const builder = 'skills/wiki-builder/scripts/wiki-cli.js';
  const page = 'wiki/decisions/retry.md';
  fs.writeFileSync(path.join(home, 'retry.md'), '# Checkout\n\n' + rule);
  run(builder, ['init', 'demo', '--title', 'Checkout decisions', '--flavor', 'project']);
  run(builder, ['page', 'demo', page, '--from-file', 'retry.md']);
  function search(term) {
    const result = run('skills/wiki-query/scripts/query.js', ['search', term, '--wiki', 'demo', '--json']);
    return JSON.parse(result.stdout);
  }
  assert.deepEqual(search('idempotency').map(hit => hit.rel_path), [page], 'Expected one indexed wiki page');
  assert.deepEqual(search('snowshoe'), [], 'Unexpected wiki match');
  console.log('PASS  Created a wiki, indexed a page and verified matching and unrelated searches.');
}

try {
  for (const file of ['dist/db/store.js', 'dist/db/schema.sql', 'dist/search/fts.js']) {
    if (!fs.existsSync(path.join(root, file))) {
      throw new Error('Missing ' + file + '. Run npm ci and npm run build in the plugin directory.');
    }
  }
  const home = fs.mkdtempSync(path.resolve(os.tmpdir(), 'pro-workflow-check-'));
  try {
    check(home);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
} catch (error) {
  console.error('FAIL  ' + error.message);
  process.exitCode = 1;
}
