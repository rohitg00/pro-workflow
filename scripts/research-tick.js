#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

const PRO_WORKFLOW_ROOT = path.resolve(__dirname, '..');
const STOP_FILE = path.join(os.homedir(), '.pro-workflow', 'STOP');
const LOOP_SCRIPT = path.join(PRO_WORKFLOW_ROOT, 'skills', 'wiki-research-loop', 'scripts', 'research-loop.js');
const TICK_LOG = path.join(os.homedir(), '.pro-workflow', 'tick.log');
// How long one run may take before the tick kills it.
const RUN_LIMIT_MS = 10 * 60 * 1000;
// After a run that refused, the tick starts another wiki only while it has been going for less than this.
const TICK_LIMIT_MS = RUN_LIMIT_MS;

function getStore() {
  const distPath = path.join(PRO_WORKFLOW_ROOT, 'dist', 'db', 'store.js');
  if (!fs.existsSync(distPath)) { console.error('build store first'); process.exit(1); }
  return require(distPath).createStore();
}

function appendLog(line) {
  fs.mkdirSync(path.dirname(TICK_LOG), { recursive: true });
  fs.appendFileSync(TICK_LOG, `[${new Date().toISOString()}] ${line}\n`);
}

const firstLine = error => String(error.message).split('\n')[0];

function tick() {
  if (fs.existsSync(STOP_FILE)) { appendLog('skip: STOP file present'); return { skipped: 'stop' }; }
  // The loop's own reading of wiki.config.md, so the tick and the loop agree on which wikis are enabled or paused.
  let loop;
  try {
    loop = require(LOOP_SCRIPT);
  } catch (e) {
    const reason = firstLine(e);
    appendLog(`error: cannot load the loop script: ${reason}`);
    return { skipped: 'loop-script', error: reason };
  }

  const store = getStore();
  let queued;
  try {
    const pending = store.db.prepare(`SELECT COUNT(*) AS n FROM wiki_seeds WHERE wiki_slug = ? AND status = 'pending'`);
    queued = store.listWikis().filter(wiki => pending.get(wiki.slug)?.n);
  } finally { store.close(); }

  // A wiki's config is read just before its own run, and only when no wiki before it took the tick.
  // So a config that cannot be read keeps one wiki out, and a change to a config is seen up to the start of that run.
  let last;
  const refused = [];
  const started = Date.now();
  for (const wiki of queued) {
    if (!mayRun(wiki, loop)) continue;
    const before = seedStatuses(wiki.slug);
    // Checked last before the run, so that the reads above cannot carry a later run past the limit.
    if (last && Date.now() - started >= TICK_LIMIT_MS) {
      appendLog('tick: time limit reached, so no other wiki runs in this tick');
      break;
    }
    last = runOnePage(wiki.slug);
    // The tick goes on to the next wiki only when this one refused its run and took no seed out of its queue,
    // so that one such wiki does not hold up the ones behind it. A run like that fetched nothing.
    // Any other run has used the tick: it wrote a page, closed a seed, or had to be killed.
    if (!last.refused) break;
    // A seed is taken when it is out of the queue and its status is not what it was before the run.
    // By seed and status, not by count: a manual run at the same time can put one seed back while this run
    // closes another, or hand over a seed that it held.
    const tookSeed = [...seedStatuses(wiki.slug)].some(([id, status]) => status !== 'pending' && status !== before.get(id));
    if (tookSeed) {
      appendLog(`tick: ${wiki.slug} took a seed before its run stopped, so no other wiki runs in this tick`);
      break;
    }
    refused.push({ slug: last.slug, exit: last.exit, halted: last.halted });
  }
  if (!last) { appendLog('skip: no opted-in wiki with pending seeds'); return { skipped: 'no-target' }; }
  // `ran` is the last wiki the tick started. `refused` names every wiki whose run refused,
  // so the failure of one wiki stays in the output when a later wiki takes the tick.
  return { ran: last.slug, exit: last.exit, error: last.error, signal: last.signal, halted: last.halted, refused };
}

// Whether the tick may start a run for this wiki. A reason that the owner has to fix goes to the tick log.
function mayRun(wiki, { readWikiConfig, configuredPageLimit, isWholeLimit }) {
  let auto;
  try {
    auto = readWikiConfig(wiki.root_path).auto_research || {};
  } catch (e) {
    appendLog(`skip: ${wiki.slug}: cannot read wiki.config.md: ${firstLine(e)}`);
    return false;
  }
  if (auto.enabled !== true) return false;
  // The tick passes --max-pages 1, which replaces the wiki's own page limit. So the tick checks that limit here,
  // as the loop reads it: 0 pauses the wiki, and a value the loop would refuse keeps the wiki out.
  const pageLimit = configuredPageLimit(auto);
  if (pageLimit === 0) return false;
  if (!isWholeLimit(pageLimit)) {
    appendLog(`skip: ${wiki.slug}: max_pages_per_run in wiki.config.md is not a whole number of 0 or more`);
    return false;
  }
  return true;
}

// The status of each seed of a wiki, by id.
function seedStatuses(slug) {
  const store = getStore();
  try {
    const rows = store.db.prepare(`SELECT id, status FROM wiki_seeds WHERE wiki_slug = ?`).all(slug);
    return new Map(rows.map(row => [row.id, row.status]));
  } finally { store.close(); }
}

function runOnePage(slug) {
  appendLog(`tick: running ${slug}`);
  const r = spawnSync('node', [LOOP_SCRIPT, 'run', slug, '--max-pages', '1'], {
    encoding: 'utf8',
    timeout: RUN_LIMIT_MS,
    killSignal: 'SIGKILL',
  });
  if (r.error) appendLog(`error: ${r.error.message}`);
  if (r.signal) appendLog(`signal: ${r.signal}`);
  // Say why a run stopped early, for example `halted=budget`: the exit code is 0 for that too.
  let halted = null;
  try {
    // The loop prints its stats last, over several lines, so they start at the last line that holds only `{`.
    // A custom fetcher may have printed lines before them.
    const start = r.stdout.lastIndexOf('\n{\n');
    halted = JSON.parse(start === -1 ? r.stdout : r.stdout.slice(start + 1)).halted ?? null;
  } catch { /* the loop printed no stats */ }
  appendLog(`tick: ${slug} exit=${r.status}${halted ? ` halted=${halted}` : ''}`);
  if (r.stderr) appendLog(`stderr: ${r.stderr.slice(0, 500)}`);
  // A run refuses when it ends on its own with an error, or with a halt that the wiki's own settings cause.
  // A run that the tick killed at the time limit, or could not start, is no refusal: it may have been at work.
  const endedOnItsOwn = !r.error && !r.signal;
  const refused = endedOnItsOwn && (r.status !== 0 || ['budget', 'private', 'fetcher-error'].includes(halted));
  return { slug, exit: r.status, error: r.error?.message, signal: r.signal, halted, refused };
}

const result = tick();
console.log(JSON.stringify(result));
