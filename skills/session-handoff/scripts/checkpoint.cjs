const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function git(...args) {
  const bytes = execFileSync('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', ...args], {
    stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000, maxBuffer: 8 * 1024 * 1024,
    env: { ...process.env, GIT_NO_LAZY_FETCH: '1' },
  });
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function checkpoint() {
  const root = git('rev-parse', '--show-toplevel').replace(/\n$/, '');
  // Git can omit edits to assume-unchanged and skip-worktree paths, even outside cwd.
  if (/(^|\0)[a-zS] /.test(git('ls-files', '-v', '-z', '--', ':/'))) {
    throw new Error('incomplete index coverage');
  }
  const records = git('status', '--porcelain=v2', '-z', '--branch', '--no-ahead-behind',
    '--no-renames', '--untracked-files=all', '--ignore-submodules=none').split('\0');
  const hash = createHash('sha256').update(root).update('\0');
  let head, branch;
  let staged = 0, unstaged = 0, untracked = 0;
  let remaining = 64 * 1024 * 1024;

  function includeFile(name) {
    const file = path.join(root, name);
    const stat = fs.lstatSync(file);
    remaining -= stat.size;
    if (remaining < 0) throw new Error('size limit');
    if (stat.isSymbolicLink()) {
      hash.update('link').update(fs.readlinkSync(file, { encoding: 'buffer' })).update('\0');
    } else if (stat.isFile()) {
      const bytes = fs.readFileSync(file, { flag: fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW });
      hash.update(stat.mode & 0o111 ? 'executable' : 'file').update(createHash('sha256').update(bytes).digest());
    } else {
      throw new Error('unsupported entry');
    }
  }

  for (const record of records) {
    if (!record || record.startsWith('# branch.upstream ') || record.startsWith('# branch.ab ')) continue;
    hash.update(record).update('\0');
    if (record.startsWith('# branch.oid ')) {
      head = record.slice('# branch.oid '.length);
    } else if (record.startsWith('# branch.head ')) {
      branch = record.slice('# branch.head '.length);
    } else if (record.startsWith('? ')) {
      untracked++;
      includeFile(record.slice(2));
    } else {
      // Ordinary porcelain v2 entries include the staged blob ID. Only the worktree needs reading.
      const change = /^1 (.)(.) N\.\.\. (?:\S+ ){5}(.+)$/s.exec(record);
      if (!change) throw new Error('unmerged or submodule');
      const [, index, worktree, name] = change;
      if (index !== '.') staged++;
      if (worktree !== '.') {
        unstaged++;
        if (worktree !== 'D') includeFile(name);
      }
    }
  }
  if (!head || !branch) throw new Error('missing revision');
  return { head: head === '(initial)' ? null : head, staged, unstaged, untracked, fingerprint: hash.digest('hex') };
}

const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--check' || !/^[a-f0-9]{64}$/.test(args[1]))) {
  console.log(JSON.stringify({ state: 'unverified', reason: 'Usage: checkpoint.cjs [--check <64 hex digits>]' }));
  process.exitCode = 2;
} else {
  try {
    const current = checkpoint();
    const state = !args.length ? 'captured' : current.fingerprint === args[1] ? 'matched' : 'changed';
    console.log(JSON.stringify({ state, ...current }));
    if (state === 'changed') process.exitCode = 1;
  } catch {
    console.log(JSON.stringify({ state: 'unverified', reason: 'Incomplete Git snapshot. Inspect this checkout manually.' }));
    process.exitCode = 2;
  }
}
