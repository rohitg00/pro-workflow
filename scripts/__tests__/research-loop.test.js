const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const repo = path.join(__dirname, '..', '..');
const loopSource = path.join(repo, 'skills', 'wiki-research-loop', 'scripts', 'research-loop.js');
const tickSource = path.join(repo, 'scripts', 'research-tick.js');

// Stands in for dist/db/store.js. It keeps its rows in a JSON file, so a test can read them back,
// and a seed that goes back to `pending` is claimed again, as it is in SQLite.
function storeSource(stateFile) {
  return `
    const fs = require('node:fs');
    const file = ${JSON.stringify(stateFile)};
    module.exports.createStore = () => {
      const state = JSON.parse(fs.readFileSync(file, 'utf8'));
      const save = () => fs.writeFileSync(file, JSON.stringify(state));
      const pending = () => state.seeds.filter(seed => seed.status === 'pending');
      return {
        db: { prepare: () => ({ get: () => ({ n: pending().length }) }) },
        listWikis: () => [state.wiki],
        getWiki: () => state.wiki,
        listWikiPages: () => [],
        claimPendingSeed() {
          const seed = pending().sort((a, b) => a.depth - b.depth || a.id - b.id)[0];
          if (!seed) return undefined;
          seed.status = 'active';
          state.claims++;
          save();
          return { ...seed };
        },
        setSeedStatus(id, status) {
          state.seeds.find(seed => seed.id === id).status = status;
          save();
        },
        enqueueSeed(seed) {
          const row = { id: state.seeds.length + 1, status: 'pending', ...seed };
          state.seeds.push(row);
          save();
          return row;
        },
        upsertWikiPage(page) {
          state.pages.push(page.rel_path);
          save();
          return { id: state.pages.length, ...page };
        },
        close() {},
      };
    };
  `;
}

// One usable claim with two capitalized terms, so the loop derives two follow-up seeds from it.
const CLAIM = `[{
  url: 'https://example.test/a', title: 'A', fetched_at: '2026-01-01T00:00:00.000Z',
  content: 'Alpha systems keep an episodic buffer that the Planner reads before every step.',
}]`;
const fetcherSource = (usd, docs) =>
  `module.exports = { match: () => true, estimateCost: () => ({ usd: ${usd} }), fetch: async () => ${docs} };`;
const FETCHERS = {
  costly: fetcherSource(1, '[]'),
  cheap: fetcherSource(0.01, '[]'),
  talker: fetcherSource(0, CLAIM),
  priced: fetcherSource(0.1, CLAIM),
};

function fixture(t, configLines) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pro-workflow-loop-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const loopDir = path.join(root, 'skills', 'wiki-research-loop', 'scripts');
  const home = path.join(root, 'home');
  const wiki = path.join(root, 'wiki');
  const fetchers = path.join(home, '.pro-workflow', 'fetchers');
  const dist = path.join(root, 'dist', 'db');
  for (const dir of [loopDir, fetchers, dist, wiki, path.join(root, 'scripts')]) fs.mkdirSync(dir, { recursive: true });

  const loop = path.join(loopDir, 'research-loop.js');
  const tick = path.join(root, 'scripts', 'research-tick.js');
  fs.copyFileSync(loopSource, loop);
  fs.copyFileSync(tickSource, tick);
  for (const [name, source] of Object.entries(FETCHERS)) fs.writeFileSync(path.join(fetchers, `${name}.js`), source);

  const stateFile = path.join(root, 'state.json');
  fs.writeFileSync(stateFile, JSON.stringify({
    wiki: { slug: 'fixture', root_path: wiki },
    seeds: [{ id: 1, query: 'agent memory', depth: 0, parent_id: null, status: 'pending' }],
    pages: [],
    claims: 0,
  }));
  fs.writeFileSync(path.join(dist, 'store.js'), storeSource(stateFile));
  fs.writeFileSync(path.join(wiki, 'wiki.config.md'), ['---', 'slug: fixture', ...configLines, '---', ''].join('\n'));

  const baseEnv = {
    HOME: home, USERPROFILE: home,
    PATH: [path.dirname(process.execPath), process.env.PATH].join(path.delimiter),
  };
  const spawn = (script, args = [], env = {}) => spawnSync(process.execPath, [script, ...args], {
    env: { ...baseEnv, ...env }, encoding: 'utf8', timeout: 10000,
  });
  function run(script, args, env) {
    const result = spawn(script, args, env);
    // A run that never ends shows up here as ETIMEDOUT.
    const failure = result.error ? ` (${result.error.code})` : '';
    assert.equal(result.status, 0, `exit ${result.status}, signal ${result.signal}${failure}: ${result.stderr}`);
    return JSON.parse(result.stdout);
  }
  const researchArgs = args => ['run', 'fixture', ...args];
  return {
    wiki, loop,
    stopFile: path.join(home, '.pro-workflow', 'STOP'),
    research: (args = [], env) => run(loop, researchArgs(args), env),
    failingResearch: (args = [], env) => spawn(loop, researchArgs(args), env),
    tick: () => run(tick),
    tickLog: () => fs.readFileSync(path.join(home, '.pro-workflow', 'tick.log'), 'utf8'),
    state: () => JSON.parse(fs.readFileSync(stateFile, 'utf8')),
  };
}

const autoResearch = (...lines) => ['auto_research:', ...lines.map(line => `  ${line}`)];
const onePage = ['--max-pages', '1'];

test('a fetcher over the budget ends the run and returns its seed to the queue', t => {
  const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0.10', 'fetchers: [costly]'));
  const stats = files.research();
  assert.equal(stats.halted, 'budget');
  assert.equal(stats.pages, 0);
  assert.equal(stats.cost_usd, 0);
  const state = files.state();
  assert.equal(state.claims, 1);
  assert.equal(state.seeds[0].status, 'pending');
  const [log] = fs.readdirSync(path.join(files.wiki, 'logs'));
  assert.match(fs.readFileSync(path.join(files.wiki, 'logs', log), 'utf8'), /seed-1 fetcher=costly over budget/);
});

test('a run that goes over the budget after its first page keeps that page', t => {
  const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0.15', 'max_depth: 1', 'fetchers: [priced]'));
  const stats = files.research();
  assert.equal(stats.halted, 'budget');
  assert.equal(stats.pages, 1);
  assert.equal(stats.cost_usd, 0.1);
  const state = files.state();
  assert.equal(state.claims, 2);
  assert.deepEqual(state.seeds.map(seed => seed.status), ['done', 'pending', 'pending']);
});

test('a fetch that lands exactly on the budget still runs', t => {
  const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0.30', 'max_depth: 1', 'fetchers: [priced]'));
  const stats = files.research();
  assert.equal(stats.pages, 3);
  assert.equal(stats.halted, 'queue-empty');
});

test('a comment after a config value does not change the value', t => {
  const files = fixture(t, autoResearch('enabled: false        # set true to let the loop run', 'fetchers: [talker]'));
  assert.equal(files.research().halted, 'disabled');
  assert.equal(files.state().claims, 0);
  assert.deepEqual(files.tick(), { skipped: 'no-target' });
});

test('only the boolean true enables the loop', async t => {
  for (const [value, runs] of [['true', true], ['True   # on', true], ['yes', false], ['1', false], ['"true"', false]]) {
    await t.test(`enabled: ${value}`, t => {
      const files = fixture(t, autoResearch(`enabled: ${value}`, 'fetchers: [talker] # local only'));
      const stats = files.research(onePage);
      if (runs) assert.equal(stats.pages, 1);
      else assert.equal(stats.halted, 'disabled');
    });
  }
});

test('--force runs a wiki that is not enabled', t => {
  const files = fixture(t, autoResearch('enabled: false', 'fetchers: [talker]'));
  assert.equal(files.research(['--force', ...onePage]).pages, 1);
});

test('a comment or capitals in the private value do not change the privacy guard', async t => {
  for (const [value, isPrivate] of [
    ['true   # keep this wiki on this machine', true], ['True', true], ['"true"', true],
    ['false   # public sources are fine', false], ['FALSE', false],
  ]) {
    await t.test(`private: ${value}`, t => {
      const files = fixture(t, [`private: ${value}`, ...autoResearch('enabled: true', 'fetchers: [talker]')]);
      const stats = files.research(onePage);
      if (isPrivate) {
        assert.equal(stats.halted, 'private');
        assert.equal(files.state().claims, 0);
      } else assert.equal(stats.pages, 1);
    });
  }
});

test('the cron tick runs one page of an enabled wiki', t => {
  const files = fixture(t, autoResearch('enabled: true # on', 'fetchers: [talker]'));
  const result = files.tick();
  assert.equal(result.ran, 'fixture');
  assert.equal(result.exit, 0);
  assert.deepEqual(files.state().pages, [path.join('wiki', 'questions', 'agent-memory.md')]);
});

test('the cron tick skips a wiki that is not enabled, is paused or has no pending seed', async t => {
  for (const line of ['enabled: yes', 'enabled: 1', 'enabled: "true"']) {
    await t.test(line, t => {
      const files = fixture(t, autoResearch(line, 'fetchers: [talker]'));
      assert.deepEqual(files.tick(), { skipped: 'no-target' });
      assert.equal(files.state().claims, 0);
    });
  }
  await t.test('max_pages_per_run: 0', t => {
    const files = fixture(t, autoResearch('enabled: true', 'max_pages_per_run: 0', 'fetchers: [talker]'));
    assert.deepEqual(files.tick(), { skipped: 'no-target' });
    assert.equal(files.state().claims, 0);
  });
  await t.test('no pending seed', t => {
    const files = fixture(t, autoResearch('enabled: true', 'max_depth: 0', 'fetchers: [talker]'));
    assert.equal(files.research(onePage).pages, 1);
    assert.deepEqual(files.tick(), { skipped: 'no-target' });
  });
});

test('the cron tick logs why a run stopped early', t => {
  const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0.10', 'fetchers: [costly]'));
  assert.equal(files.tick().exit, 0);
  assert.match(files.tickLog(), /tick: fixture exit=0 halted=budget/);
});

test('the cron tick reports a loop script that it cannot load, after it checked the STOP file', t => {
  const files = fixture(t, autoResearch('enabled: true', 'fetchers: [talker]'));
  fs.rmSync(files.loop);
  assert.equal(files.tick().skipped, 'loop-script');
  assert.match(files.tickLog(), /error: cannot load the loop script/);
  fs.writeFileSync(files.stopFile, '');
  assert.deepEqual(files.tick(), { skipped: 'stop' });
});

test('a zero limit in wiki.config.md is used, not replaced by the default', async t => {
  await t.test('max_pages_per_run: 0 writes no page', t => {
    const files = fixture(t, autoResearch('enabled: true', 'max_pages_per_run: 0', 'fetchers: [talker]'));
    assert.equal(files.research().pages, 0);
    assert.equal(files.state().claims, 0);
  });
  await t.test('max_depth: 0 queues no follow-up seed', t => {
    const files = fixture(t, autoResearch('enabled: true', 'max_depth: 0', 'fetchers: [talker]'));
    assert.equal(files.research(onePage).pages, 1);
    assert.equal(files.state().seeds.length, 1);
  });
  await t.test('max_depth: 1 queues the follow-up seeds of the first page', t => {
    const files = fixture(t, autoResearch('enabled: true', 'max_depth: 1', 'fetchers: [talker]'));
    assert.equal(files.research(onePage).pages, 1);
    assert.deepEqual(files.state().seeds.slice(1).map(seed => [seed.query, seed.depth]),
      [['Alpha in agent memory', 1], ['Planner in agent memory', 1]]);
  });
  await t.test('budget_usd: 0 stops at the first fetcher that reports a cost', t => {
    const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0', 'fetchers: [cheap]'));
    assert.equal(files.research().halted, 'budget');
  });
  await t.test('budget_usd: 0 still runs a fetcher that reports no cost', t => {
    const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0', 'fetchers: [talker]'));
    assert.equal(files.research(onePage).pages, 1);
  });
});

test('a limit that is not a number stops the run before it claims a seed', async t => {
  for (const [name, config, args, message] of [
    ['budget_usd: $0.50', autoResearch('enabled: true', 'budget_usd: $0.50', 'fetchers: [costly]'), [], /not a number: budget/],
    ['--max-depth deep', autoResearch('enabled: true', 'fetchers: [talker]'), ['--max-depth', 'deep'], /not a number: max depth/],
    ['--max-pages with no value', autoResearch('enabled: true', 'fetchers: [talker]'), ['--max-pages'], /not a number: max pages/],
  ]) {
    await t.test(name, t => {
      const files = fixture(t, config);
      const result = files.failingResearch(args);
      assert.equal(result.status, 1);
      assert.match(result.stderr, message);
      assert.equal(files.state().claims, 0);
    });
  }
  await t.test('budget_usd: false falls back to the default budget', t => {
    const files = fixture(t, autoResearch('enabled: true', 'budget_usd: false', 'fetchers: [costly]'));
    assert.equal(files.research().halted, 'budget');
  });
});

test('each limit takes a flag first, then an env value, then wiki.config.md', async t => {
  await t.test('max pages', t => {
    const files = fixture(t, autoResearch('enabled: true', 'max_pages_per_run: 0', 'fetchers: [talker]'));
    assert.equal(files.research(['--max-pages', '0'], { WIKI_LOOP_MAX_PAGES: '1' }).pages, 0);
    assert.equal(files.research([], { WIKI_LOOP_MAX_PAGES: '1' }).pages, 1);
  });
  await t.test('max depth', t => {
    const followUps = (args, env) => {
      const files = fixture(t, autoResearch('enabled: true', 'max_depth: 3', 'fetchers: [talker]'));
      assert.equal(files.research([...args, ...onePage], env).pages, 1);
      return files.state().seeds.length - 1;
    };
    assert.equal(followUps(['--max-depth', '0'], { WIKI_LOOP_MAX_DEPTH: '1' }), 0);
    assert.equal(followUps([], { WIKI_LOOP_MAX_DEPTH: '0' }), 0);
    assert.equal(followUps([], {}), 2);
  });
  await t.test('budget, and an empty env value does not count', t => {
    const halted = (args, env) =>
      fixture(t, autoResearch('enabled: true', 'budget_usd: 0', 'fetchers: [costly]')).research(args, env).halted;
    assert.equal(halted(['--budget-usd', '5'], { WIKI_LOOP_BUDGET_USD: '0' }), 'queue-empty');
    assert.equal(halted([], { WIKI_LOOP_BUDGET_USD: '5' }), 'queue-empty');
    assert.equal(halted([], { WIKI_LOOP_BUDGET_USD: '' }), 'budget');
  });
});

test('readWikiConfig reads scalars, lists, comments and CRLF line ends', t => {
  // Read in a child process: a load of the loop script must never run its command line in this process.
  const readWikiConfig = dir => {
    const read = 'console.log(JSON.stringify(require(process.argv[1]).readWikiConfig(process.argv[2])))';
    const result = spawnSync(process.execPath, ['-e', read, loopSource, dir], { encoding: 'utf8', timeout: 10000 });
    assert.equal(result.status, 0, `exit ${result.status}, signal ${result.signal}: ${result.stderr}`);
    return JSON.parse(result.stdout);
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pro-workflow-config-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'wiki.config.md'), [
    '---',
    '# a comment line',
    'title: C# notes # the first # is part of the title',
    'quoted: "kept # whole" # comment',
    'private: FALSE',
    'auto_research: # the block starts here',
    '  enabled: true#not-a-comment',
    '  max_depth: 0 # no follow-ups',
    '  budget_usd: 0.25',
    '  fetchers: [web, arxiv] # two of three',
    '---',
    '',
    '# Body',
    'enabled: true',
  ].join('\r\n'));
  assert.deepEqual(readWikiConfig(dir), {
    title: 'C# notes',
    quoted: '"kept # whole"',
    private: false,
    auto_research: { enabled: 'true#not-a-comment', max_depth: 0, budget_usd: 0.25, fetchers: ['web', 'arxiv'] },
  });
  assert.deepEqual(readWikiConfig(path.join(dir, 'missing')), {});
});
