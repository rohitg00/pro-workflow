#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

const PRO_WORKFLOW_ROOT = path.resolve(__dirname, '..');
const STOP_FILE = path.join(os.homedir(), '.pro-workflow', 'STOP');
const LOOP_SCRIPT = path.join(PRO_WORKFLOW_ROOT, 'skills', 'wiki-research-loop', 'scripts', 'research-loop.js');
const TICK_LOG = path.join(os.homedir(), '.pro-workflow', 'tick.log');

function getStore() {
  const distPath = path.join(PRO_WORKFLOW_ROOT, 'dist', 'db', 'store.js');
  if (!fs.existsSync(distPath)) { console.error('build store first'); process.exit(1); }
  return require(distPath).createStore();
}

function appendLog(line) {
  fs.mkdirSync(path.dirname(TICK_LOG), { recursive: true });
  fs.appendFileSync(TICK_LOG, `[${new Date().toISOString()}] ${line}\n`);
}

function tick() {
  if (fs.existsSync(STOP_FILE)) { appendLog('skip: STOP file present'); return { skipped: 'stop' }; }
  // The loop's own reader of wiki.config.md, so the tick and the loop agree on which wikis are enabled.
  let readWikiConfig;
  try {
    ({ readWikiConfig } = require(LOOP_SCRIPT));
  } catch (e) {
    const reason = String(e.message).split('\n')[0];
    appendLog(`error: cannot load the loop script: ${reason}`);
    return { skipped: 'loop-script', error: reason };
  }
  const store = getStore();
  const targets = [];
  try {
    for (const w of store.listWikis()) {
      const cfg = readWikiConfig(w.root_path);
      const auto = cfg.auto_research || {};
      // A page limit of 0 pauses a wiki. The tick passes --max-pages 1, which would override that limit.
      if (auto.enabled !== true || auto.max_pages_per_run === 0) continue;
      const pending = store.db.prepare(`SELECT COUNT(*) AS n FROM wiki_seeds WHERE wiki_slug = ? AND status = 'pending'`).get(w.slug);
      if (pending && pending.n) targets.push(w);
    }
  } finally { store.close(); }

  if (!targets.length) { appendLog('skip: no opted-in wiki with pending seeds'); return { skipped: 'no-target' }; }

  // A wiki whose run fails, or whose own settings refuse the run, leaves its queue as it was.
  // The tick then goes on to the next wiki, so one such wiki does not hold up the ones behind it.
  let last;
  for (const target of targets) {
    last = runOnePage(target.slug);
    if (!last.refused) break;
  }
  return { ran: last.slug, exit: last.exit, error: last.error, signal: last.signal };
}

function runOnePage(slug) {
  appendLog(`tick: running ${slug}`);
  const r = spawnSync('node', [LOOP_SCRIPT, 'run', slug, '--max-pages', '1'], {
    encoding: 'utf8',
    timeout: 10 * 60 * 1000,
    killSignal: 'SIGKILL',
  });
  if (r.error) appendLog(`error: ${r.error.message}`);
  if (r.signal) appendLog(`signal: ${r.signal}`);
  // Say why a run stopped early, for example `halted=budget`: the exit code is 0 for that too.
  let halted = null;
  try { halted = JSON.parse(r.stdout).halted; } catch { /* the loop printed no stats */ }
  appendLog(`tick: ${slug} exit=${r.status}${halted ? ` halted=${halted}` : ''}`);
  if (r.stderr) appendLog(`stderr: ${r.stderr.slice(0, 500)}`);
  const refused = r.status !== 0 || halted === 'budget' || halted === 'private';
  return { slug, exit: r.status, error: r.error?.message, signal: r.signal, refused };
}

const result = tick();
console.log(JSON.stringify(result));
