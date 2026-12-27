const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const repo = path.join(__dirname, '..', '..');
const loopSource = path.join(repo, 'skills', 'wiki-research-loop', 'scripts', 'research-loop.js');
const tickSource = path.join(repo, 'scripts', 'research-tick.js');

// Stands in for dist/db/store.js. It keeps its rows in a JSON file, so a test can read them back.
// Every call reads the file and writes it back, so a change that another process makes in between is kept,
// and a seed that goes back to `pending` is claimed again, as in SQLite.
function storeSource(stateFile) {
  return `
    const fs = require('node:fs');
    const file = ${JSON.stringify(stateFile)};
    const load = () => JSON.parse(fs.readFileSync(file, 'utf8'));
    const change = edit => {
      const state = load();
      const result = edit(state);
      fs.writeFileSync(file, JSON.stringify(state));
      return result;
    };
    const seedsOf = (state, slug) => state.seeds.filter(seed => seed.wiki_slug === slug);
    const pendingOf = (state, slug) => seedsOf(state, slug).filter(seed => seed.status === 'pending');
    module.exports.createStore = () => ({
      // The tick counts a wiki's pending seeds, and reads the status of each of its seeds.
      // The loop puts a seed back in the queue, but only a seed that is still active.
      db: { prepare: () => ({
        get: slug => ({ n: pendingOf(load(), slug).length }),
        all: slug => seedsOf(load(), slug).map(seed => ({ id: seed.id, status: seed.status })),
        run: id => change(state => {
          const seed = state.seeds.find(seed => seed.id === id);
          if (seed.status === 'active') seed.status = 'pending';
        }),
      }) },
      listWikis: () => load().wikis,
      getWiki: slug => load().wikis.find(wiki => wiki.slug === slug),
      listWikiPages: () => [],
      claimPendingSeed: slug => change(state => {
        const seed = pendingOf(state, slug).sort((a, b) => a.depth - b.depth || a.id - b.id)[0];
        if (!seed) return undefined;
        seed.status = 'active';
        state.claims++;
        return { ...seed };
      }),
      setSeedStatus: (id, status) => change(state => { state.seeds.find(seed => seed.id === id).status = status; }),
      enqueueSeed: seed => change(state => {
        const row = { id: state.seeds.length + 1, status: 'pending', ...seed };
        state.seeds.push(row);
        return row;
      }),
      upsertWikiPage: page => change(state => {
        state.pages.push({ wiki: page.wiki_slug, path: page.rel_path });
        return { id: state.pages.length, ...page };
      }),
      close() {},
    });
  `;
}

// One usable claim with two capitalized terms, so the loop derives two follow-up seeds from it.
const CLAIM = `[{
  url: 'https://example.test/a', title: 'A', fetched_at: '2026-01-01T00:00:00.000Z',
  content: 'Alpha systems keep an episodic buffer that the Planner reads before every step.',
}]`;
// For a fetcher that stands in for another process: it gives seed 1 another status in the store.
const SET_SEED_1 = `
    const fs = require('node:fs');
    const stateFile = require('node:path').join(require('node:os').homedir(), '..', 'state.json');
    const setSeed1 = status => {
      const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      state.seeds.find(seed => seed.id === 1).status = status;
      fs.writeFileSync(stateFile, JSON.stringify(state));
    };`;
const fetcherSource = (usd, docs) =>
  `module.exports = { match: () => true, estimateCost: () => ({ usd: ${usd} }), fetch: async () => ${docs} };`;
const FETCHERS = {
  costly: fetcherSource(1, '[]'),
  cheap: fetcherSource(0.01, '[]'),
  dust: fetcherSource(1e-10, '[]'),
  talker: fetcherSource(0, CLAIM),
  priced: fetcherSource(0.1, CLAIM),
  // Estimates that are not a number of 0 or more, and one with no `usd` at all.
  stringy: fetcherSource('"0.5"', CLAIM),
  negative: fetcherSource(-1, CLAIM),
  nan: fetcherSource('NaN', CLAIM),
  unpriced: fetcherSource('undefined', CLAIM),
  picky: `module.exports = { match: () => false, estimateCost: () => ({ usd: 1 }), fetch: async () => { throw new Error('picky was called'); } };`,
  sleepy: `module.exports = { match: () => true, fetch: () => new Promise(resolve => setTimeout(() => resolve([]), 30000)) };`,
  offline: `module.exports = { match: () => true, estimateCost: () => ({ usd: 0.2 }), fetch: async () => { throw new Error('offline'); } };`,
  // Throws values that are not Error objects, from the price step and from the fetch.
  rude: `module.exports = { match: () => { throw null; }, fetch: async () => [] };`,
  curt: `module.exports = { match: () => true, fetch: async () => { throw undefined; } };`,
  chatty: `module.exports = { match: () => true, estimateCost: query => { console.log('pricing', query); return { usd: 1 }; }, fetch: async () => [] };`,
  // These two stand in for a manual run at the same time, which puts seed 1 back in the queue:
  // `meddler` while its fetch runs, `releaser` when the loop loads it, before the run claims a seed.
  meddler: `
    ${SET_SEED_1}
    module.exports = { match: () => true, estimateCost: () => ({ usd: 0.1 }), fetch: async () => { setSeed1('pending'); return []; } };`,
  releaser: `
    ${SET_SEED_1}
    setSeed1('pending');
    module.exports = { match: () => true, fetch: async () => ${CLAIM} };`,
  // These two stand in for a cancel command while the run prices seed 1: the seed is closed as failed.
  // The run then halts, the first on a fetcher fault and the second on the budget.
  cancelledFaulty: `
    ${SET_SEED_1}
    module.exports = { match: () => true, estimateCost: () => { setSeed1('failed'); return { usd: NaN }; }, fetch: async () => [] };`,
  cancelledCostly: `
    ${SET_SEED_1}
    module.exports = { match: () => true, estimateCost: () => { setSeed1('failed'); return { usd: 1 }; }, fetch: async () => [] };`,
  // Throws a value that has no message and cannot be made into text.
  bare: `module.exports = { match: () => { throw Object.create(null); }, fetch: async () => [] };`,
};

const frontmatter = (slug, lines) => ['---', `slug: ${slug}`, ...lines, '---', ''].join('\n');

// One wiki named `fixture` with one pending seed. `others` adds wikis after it, each with one pending seed.
function fixture(t, configLines, others = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pro-workflow-loop-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const loopDir = path.join(root, 'skills', 'wiki-research-loop', 'scripts');
  const home = path.join(root, 'home');
  const fetchers = path.join(home, '.pro-workflow', 'fetchers');
  const dist = path.join(root, 'dist', 'db');
  for (const dir of [loopDir, fetchers, dist, path.join(root, 'scripts')]) fs.mkdirSync(dir, { recursive: true });

  const loop = path.join(loopDir, 'research-loop.js');
  const tick = path.join(root, 'scripts', 'research-tick.js');
  fs.copyFileSync(loopSource, loop);
  fs.copyFileSync(tickSource, tick);
  // Gives the copy of the tick script another value for one of its two time limits.
  const setTickLimit = (name, value) => {
    const source = fs.readFileSync(tick, 'utf8');
    const line = new RegExp(`^const ${name} = .*;$`, 'm');
    assert.match(source, line, `the tick script has no constant ${name}`);
    fs.writeFileSync(tick, source.replace(line, `const ${name} = ${value};`));
  };
  // The tick must kill a run that hangs before the 10 seconds below kill the tick.
  // A tick that is killed first leaves its run behind, and a run that hangs then never ends.
  setTickLimit('RUN_LIMIT_MS', 4000);
  for (const [name, source] of Object.entries(FETCHERS)) fs.writeFileSync(path.join(fetchers, `${name}.js`), source);

  const configs = { fixture: configLines, ...others };
  const wikis = Object.keys(configs).map(slug => ({ slug, root_path: path.join(root, 'wikis', slug) }));
  for (const wiki of wikis) {
    fs.mkdirSync(wiki.root_path, { recursive: true });
    fs.writeFileSync(path.join(wiki.root_path, 'wiki.config.md'), frontmatter(wiki.slug, configs[wiki.slug]));
  }
  const stateFile = path.join(root, 'state.json');
  fs.writeFileSync(stateFile, JSON.stringify({
    wikis,
    seeds: wikis.map((wiki, index) => ({
      id: index + 1, wiki_slug: wiki.slug, query: index ? `topic ${index + 1}` : 'agent memory',
      depth: 0, parent_id: null, status: 'pending',
    })),
    pages: [],
    claims: 0,
  }));
  fs.writeFileSync(path.join(dist, 'store.js'), storeSource(stateFile));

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
    loop,
    setTickLimit,
    editState(edit) {
      const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      edit(state);
      fs.writeFileSync(stateFile, JSON.stringify(state));
    },
    wikiFile: (slug, name) => path.join(root, 'wikis', slug, name),
    stopFile: path.join(home, '.pro-workflow', 'STOP'),
    research: (args = [], env) => run(loop, researchArgs(args), env),
    failingResearch: (args = [], env) => spawn(loop, researchArgs(args), env),
    tick: () => run(tick),
    tickLog: () => fs.readFileSync(path.join(home, '.pro-workflow', 'tick.log'), 'utf8'),
    runLog: () => {
      const logs = path.join(wikis[0].root_path, 'logs');
      return fs.readFileSync(path.join(logs, fs.readdirSync(logs)[0]), 'utf8');
    },
    state: () => JSON.parse(fs.readFileSync(stateFile, 'utf8')),
  };
}

const autoResearch = (...lines) => ['auto_research:', ...lines.map(line => `  ${line}`)];
const onePage = ['--max-pages', '1'];
const firstPage = { wiki: 'fixture', path: path.join('wiki', 'questions', 'agent-memory.md') };
// The page of the wiki that `others` adds behind the first one, and that wiki, healthy.
const secondPage = { wiki: 'second', path: path.join('wiki', 'questions', 'topic-2.md') };
const healthy = { second: autoResearch('enabled: true', 'fetchers: [talker]') };

test('a seed over the budget ends the run and goes back to the queue', t => {
  const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0.10', 'fetchers: [costly]'));
  const stats = files.research();
  assert.equal(stats.halted, 'budget');
  assert.equal(stats.pages, 0);
  assert.equal(stats.cost_usd, 0);
  const state = files.state();
  assert.equal(state.claims, 1);
  assert.equal(state.seeds[0].status, 'pending');
  assert.match(files.runLog(), /seed-1 over budget: needs 1, spent 0 of 0\.1, run halted/);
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

test('a seed that lands exactly on the budget still runs', t => {
  const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0.30', 'max_depth: 1', 'fetchers: [priced]'));
  const stats = files.research();
  assert.equal(stats.pages, 3);
  assert.equal(stats.halted, 'queue-empty');
});

test('no fetcher of a seed is paid for when the seed as a whole does not fit the budget', t => {
  // Each fetcher fits the budget alone, so a check per fetcher would pay for one of them,
  // whichever of the two files the loop loads first.
  const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0.105', 'fetchers: [priced, cheap]'));
  const stats = files.research();
  assert.equal(stats.halted, 'budget');
  assert.equal(stats.cost_usd, 0);
  assert.equal(files.state().seeds[0].status, 'pending');
  assert.doesNotMatch(files.runLog(), /hits=/);
});

test('the over-budget line of the run log rounds a float sum', t => {
  const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0.35', 'max_depth: 2', 'fetchers: [priced]'));
  const stats = files.research();
  assert.equal(stats.halted, 'budget');
  assert.equal(stats.pages, 3);
  assert.match(files.runLog(), /seed-4 over budget: needs 0\.1, spent 0\.3 of 0\.35, run halted/);
});

test('a fetcher that does not match the seed is not priced and not called', t => {
  const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0.50', 'max_depth: 0', 'fetchers: [picky, talker]'));
  const stats = files.research();
  assert.equal(stats.pages, 1);
  assert.equal(stats.cost_usd, 0);
  assert.doesNotMatch(files.runLog(), /picky/);
});

test('a fetch that throws adds no cost and does not stop the other fetchers', t => {
  const files = fixture(t, autoResearch('enabled: true', 'max_depth: 0', 'fetchers: [offline, talker]'));
  const stats = files.research();
  assert.equal(stats.pages, 1);
  assert.equal(stats.cost_usd, 0);
  assert.match(files.runLog(), /seed-1 fetcher=offline ERROR offline/);
});

test('three pages in a row with nothing new end the run as converged', t => {
  const files = fixture(t, autoResearch('enabled: true', 'fetchers: [talker]'));
  const stats = files.research(['--max-pages', '10']);
  assert.equal(stats.halted, 'converged');
  assert.equal(stats.pages, 4);
});

test('a fetcher whose estimate is not a number of 0 or more is left out of the seed', async t => {
  for (const [fetcher, shown] of [['stringy', "'0\\.5'"], ['negative', '-1'], ['nan', 'NaN']]) {
    await t.test(fetcher, t => {
      const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0.50', 'max_depth: 0', `fetchers: [${fetcher}, talker]`));
      const stats = files.research();
      assert.equal(stats.pages, 1);
      assert.equal(stats.cost_usd, 0);
      const log = files.runLog();
      assert.match(log, new RegExp(`seed-1 fetcher=${fetcher} ERROR estimateCost gave usd ${shown}, which is not a number of 0 or more`));
      assert.doesNotMatch(log, new RegExp(`fetcher=${fetcher} hits=`));
      assert.match(log, /fetcher=talker hits=1/);
    });
  }
  await t.test('two such fetchers do not get past the budget together', t => {
    const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0.50', 'fetchers: [stringy, nan]'));
    const stats = files.research();
    assert.equal(stats.pages, 0);
    assert.equal(stats.cost_usd, 0);
    assert.doesNotMatch(files.runLog(), /hits=/);
  });
  await t.test('a seed with no other fetcher goes back to the queue and the run ends', t => {
    const files = fixture(t, autoResearch('enabled: true', 'fetchers: [nan]'));
    const stats = files.research();
    assert.equal(stats.halted, 'fetcher-error');
    assert.equal(stats.pages, 0);
    const state = files.state();
    assert.equal(state.claims, 1);
    assert.equal(state.seeds[0].status, 'pending');
    assert.match(files.runLog(), /seed-1 no fetcher left to use, run halted/);
  });
  await t.test('a fetcher that throws a value that is not an Error is handled the same way', t => {
    const files = fixture(t, autoResearch('enabled: true', 'fetchers: [rude]'));
    assert.equal(files.research().halted, 'fetcher-error');
    assert.equal(files.state().seeds[0].status, 'pending');
    assert.match(files.runLog(), /seed-1 fetcher=rude ERROR null/);
  });
  await t.test('a thrown value that cannot be made into text is handled the same way', t => {
    const files = fixture(t, autoResearch('enabled: true', 'fetchers: [bare]'));
    assert.equal(files.research().halted, 'fetcher-error');
    assert.equal(files.state().seeds[0].status, 'pending');
    assert.match(files.runLog(), /seed-1 fetcher=bare ERROR a value that cannot be shown as text/);
  });
  await t.test('a fetch that throws such a value does not stop the other fetchers', t => {
    const files = fixture(t, autoResearch('enabled: true', 'max_depth: 0', 'fetchers: [curt, talker]'));
    assert.equal(files.research().pages, 1);
    assert.match(files.runLog(), /seed-1 fetcher=curt ERROR undefined/);
  });
  await t.test('a seed that no fetcher matches is still closed as failed', t => {
    const files = fixture(t, autoResearch('enabled: true', 'fetchers: [picky]'));
    const stats = files.research();
    assert.equal(stats.halted, 'queue-empty');
    assert.equal(files.state().seeds[0].status, 'failed');
  });
  await t.test('an estimate with no usd counts as free', t => {
    const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0', 'max_depth: 0', 'fetchers: [unpriced]'));
    const stats = files.research();
    assert.equal(stats.pages, 1);
    assert.equal(stats.cost_usd, 0);
    assert.match(files.runLog(), /fetcher=unpriced hits=1/);
  });
});

test('a seed that was cancelled during the run is not put back in the queue', async t => {
  for (const [fetcher, halted] of [['cancelledFaulty', 'fetcher-error'], ['cancelledCostly', 'budget']]) {
    await t.test(`a halt on ${halted}`, t => {
      const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0.10', `fetchers: [${fetcher}]`));
      assert.equal(files.research().halted, halted);
      assert.equal(files.state().seeds[0].status, 'failed');
    });
  }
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

test('--force runs a wiki that is not enabled, and the text false does not force', async t => {
  for (const [flag, runs] of [[['--force'], true], [['--force=true'], true], [['--force=false'], false], [['--force', 'false'], false]]) {
    await t.test(flag.join(' '), t => {
      const files = fixture(t, autoResearch('enabled: false', 'fetchers: [talker]'));
      const stats = files.research([...flag, ...onePage]);
      if (runs) assert.equal(stats.pages, 1);
      else assert.equal(stats.halted, 'disabled');
    });
  }
});

test('a flag takes its value after = as well as after a space', async t => {
  await t.test('--max-pages=1', t => {
    const files = fixture(t, autoResearch('enabled: true', 'fetchers: [talker]'));
    assert.equal(files.research(['--max-pages=1']).pages, 1);
  });
  await t.test('--budget-usd=5', t => {
    const files = fixture(t, autoResearch('enabled: true', 'fetchers: [costly]'));
    assert.equal(files.research().halted, 'budget');
    assert.equal(files.research(['--budget-usd=5']).cost_usd, 1);
  });
  await t.test('--budget-usd=2oops is refused like any other limit', t => {
    const files = fixture(t, autoResearch('enabled: true', 'fetchers: [talker]'));
    const result = files.failingResearch(['--budget-usd=2oops']);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /not a valid limit: budget\./);
    assert.equal(files.state().claims, 0);
  });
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
  assert.deepEqual(files.state().pages, [firstPage]);
});

test('the cron tick skips a wiki that is not enabled, is paused or has no pending seed', async t => {
  for (const line of ['enabled: yes', 'enabled: 1', 'enabled: "true"']) {
    await t.test(line, t => {
      const files = fixture(t, autoResearch(line, 'fetchers: [talker]'));
      assert.deepEqual(files.tick(), { skipped: 'no-target' });
      assert.equal(files.state().claims, 0);
    });
  }
  // Each of these is a page limit of 0 to the loop, so it is one to the tick too.
  for (const zero of ['0', '+0', '0.0']) {
    await t.test(`max_pages_per_run: ${zero}`, t => {
      const files = fixture(t, autoResearch('enabled: true', `max_pages_per_run: ${zero}`, 'fetchers: [talker]'));
      assert.deepEqual(files.tick(), { skipped: 'no-target' });
      assert.equal(files.research().pages, 0);
      assert.equal(files.state().claims, 0);
      assert.doesNotMatch(files.tickLog(), /max_pages_per_run/);
    });
  }
  await t.test('no pending seed', t => {
    const files = fixture(t, autoResearch('enabled: true', 'max_depth: 0', 'fetchers: [talker]'));
    assert.equal(files.research(onePage).pages, 1);
    assert.deepEqual(files.tick(), { skipped: 'no-target' });
  });
});

test('the cron tick goes on to the next wiki when a run fails or the wiki refuses it', async t => {
  for (const [name, firstWiki, logLine] of [
    ['a limit that is not a number', autoResearch('enabled: true', 'budget_usd: $0.50', 'fetchers: [talker]'), /tick: fixture exit=1/],
    ['a seed that never fits the budget', autoResearch('enabled: true', 'budget_usd: 0.10', 'fetchers: [costly]'), /tick: fixture exit=0 halted=budget/],
    ['a private wiki with a web fetcher', ['private: true', ...autoResearch('enabled: true', 'fetchers: [talker]')], /tick: fixture exit=0 halted=private/],
    ['a wiki whose only fetcher has no valid estimate', autoResearch('enabled: true', 'fetchers: [nan]'), /tick: fixture exit=0 halted=fetcher-error/],
  ]) {
    await t.test(name, t => {
      const files = fixture(t, firstWiki, healthy);
      const result = files.tick();
      assert.equal(result.ran, 'second');
      assert.equal(result.exit, 0);
      assert.deepEqual(result.refused.map(wiki => wiki.slug), ['fixture']);
      assert.match(files.tickLog(), logLine);
      const state = files.state();
      assert.deepEqual(state.pages, [secondPage]);
      assert.equal(state.seeds[0].status, 'pending');
    });
  }
  await t.test('when every wiki refuses, the output names each of them and no seed changes', t => {
    const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0.10', 'fetchers: [costly]'),
      { second: autoResearch('enabled: true', 'max_depth: deep', 'fetchers: [talker]') });
    const result = files.tick();
    assert.equal(result.ran, 'second');
    assert.equal(result.exit, 1);
    assert.equal(result.halted, null);
    assert.deepEqual(result.refused, [
      { slug: 'fixture', exit: 0, halted: 'budget' },
      { slug: 'second', exit: 1, halted: null },
    ]);
    const state = files.state();
    assert.deepEqual(state.pages, []);
    assert.deepEqual(state.seeds.map(seed => seed.status), ['pending', 'pending']);
  });
  await t.test('a fetcher that prints to stdout does not hide the halt reason', t => {
    const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0.10', 'fetchers: [chatty]'), healthy);
    assert.equal(files.tick().ran, 'second');
    assert.match(files.tickLog(), /tick: fixture exit=0 halted=budget/);
    assert.deepEqual(files.state().pages, [secondPage]);
  });
  await t.test('a run that closes its seed without a page ends the tick', t => {
    const files = fixture(t, autoResearch('enabled: true', 'fetchers: [cheap]'), healthy);
    const result = files.tick();
    assert.equal(result.ran, 'fixture');
    assert.equal(result.halted, 'queue-empty');
    assert.deepEqual(result.refused, []);
    assert.deepEqual(files.state().pages, []);
  });
  await t.test('a wiki that wrote its page ends the tick', t => {
    const files = fixture(t, autoResearch('enabled: true', 'fetchers: [talker]'), healthy);
    const result = files.tick();
    assert.equal(result.ran, 'fixture');
    assert.deepEqual(result.refused, []);
    assert.deepEqual(files.state().pages, [firstPage]);
  });
});

test('the cron tick keeps out a wiki whose own page limit the loop would refuse', async t => {
  for (const value of ['"0"', '2.5', 'lots', '-1']) {
    await t.test(`max_pages_per_run: ${value}`, t => {
      const files = fixture(t, autoResearch('enabled: true', `max_pages_per_run: ${value}`, 'fetchers: [talker]'), healthy);
      assert.match(files.failingResearch().stderr, /not a valid limit: max pages\./);
      assert.equal(files.tick().ran, 'second');
      const log = files.tickLog();
      assert.match(log, /skip: fixture: max_pages_per_run in wiki\.config\.md is not a whole number of 0 or more/);
      assert.doesNotMatch(log, /tick: running fixture/);
      const state = files.state();
      assert.deepEqual(state.pages, [secondPage]);
      assert.equal(state.seeds[0].status, 'pending');
    });
  }
});

test('the cron tick keeps out only the wiki whose config it cannot read', async t => {
  const config = healthy.second;
  // A directory in place of the file: a read of it fails for every user, root included.
  const breakConfig = (files, slug) => {
    fs.rmSync(files.wikiFile(slug, 'wiki.config.md'));
    fs.mkdirSync(files.wikiFile(slug, 'wiki.config.md'));
  };
  await t.test('the first wiki', t => {
    const files = fixture(t, config, healthy);
    breakConfig(files, 'fixture');
    assert.equal(files.tick().ran, 'second');
    assert.match(files.tickLog(), /skip: fixture: cannot read wiki\.config\.md: \S/);
    assert.deepEqual(files.state().pages, [secondPage]);
  });
  await t.test('a wiki behind the one that takes the tick is not read', t => {
    const files = fixture(t, config, healthy);
    breakConfig(files, 'second');
    assert.equal(files.tick().ran, 'fixture');
    assert.doesNotMatch(files.tickLog(), /cannot read/);
    assert.deepEqual(files.state().pages, [firstPage]);
  });
  await t.test('the only wiki', t => {
    const files = fixture(t, config);
    breakConfig(files, 'fixture');
    assert.deepEqual(files.tick(), { skipped: 'no-target' });
    assert.match(files.tickLog(), /skip: fixture: cannot read wiki\.config\.md: \S/);
    assert.equal(files.state().claims, 0);
  });
});

test('the cron tick ends with a run that took a seed, even when that run failed', t => {
  const files = fixture(t, healthy.second, healthy);
  // A file where the loop makes its `derived` folder: the run writes its page, closes the seed, then fails.
  fs.writeFileSync(files.wikiFile('fixture', 'derived'), '');
  const result = files.tick();
  assert.equal(result.ran, 'fixture');
  assert.equal(result.exit, 1);
  assert.match(files.tickLog(), /tick: fixture took a seed before its run stopped, so no other wiki runs in this tick/);
  const state = files.state();
  assert.deepEqual(state.pages, [firstPage]);
  assert.deepEqual(state.seeds.slice(0, 2).map(seed => seed.status), ['done', 'pending']);
});

test('the cron tick ends with a run that it had to kill at the time limit', t => {
  const files = fixture(t, autoResearch('enabled: true', 'fetchers: [sleepy]'), healthy);
  files.setTickLimit('RUN_LIMIT_MS', 1500);
  const result = files.tick();
  assert.equal(result.ran, 'fixture');
  assert.equal(result.signal, 'SIGKILL');
  const state = files.state();
  assert.deepEqual(state.pages, []);
  assert.equal(state.seeds[1].status, 'pending');
});

test('the cron tick starts no other wiki once its time is up', t => {
  const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0.10', 'fetchers: [costly]'), healthy);
  files.setTickLimit('TICK_LIMIT_MS', 0);
  const result = files.tick();
  assert.equal(result.ran, 'fixture');
  assert.deepEqual(result.refused.map(wiki => wiki.slug), ['fixture']);
  assert.match(files.tickLog(), /tick: time limit reached, so no other wiki runs in this tick/);
  assert.deepEqual(files.state().pages, []);
});

test('the cron tick sees the seed a run took when another seed went back to the queue meanwhile', t => {
  const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0.15', 'max_depth: 0', 'fetchers: [meddler]'), healthy);
  // Seed 1 is active, as a manual run would hold it, and seed 3 waits. The run closes seed 3 while seed 1 goes
  // back to the queue, then halts on the budget at seed 1. As many seeds are out of the queue as before.
  files.editState(state => {
    state.seeds[0].status = 'active';
    state.seeds.push({ id: 3, wiki_slug: 'fixture', query: 'other topic', depth: 0, parent_id: null, status: 'pending' });
  });
  const result = files.tick();
  assert.equal(result.ran, 'fixture');
  assert.equal(result.halted, 'budget');
  assert.match(files.tickLog(), /tick: fixture took a seed before its run stopped, so no other wiki runs in this tick/);
  const state = files.state();
  assert.deepEqual(state.seeds.map(seed => seed.status), ['pending', 'pending', 'failed']);
  assert.deepEqual(state.pages, []);
});

test('the cron tick sees a seed that was active before the run and that the run then closed', t => {
  const files = fixture(t, autoResearch('enabled: true', 'fetchers: [releaser]'), healthy);
  // Seed 1 is active, as a manual run would hold it, and goes back to the queue as the run starts.
  // The run takes it, writes its page and then fails on its stats file. No new seed is out of the queue.
  files.editState(state => {
    state.seeds[0].status = 'active';
    state.seeds.push({ id: 3, wiki_slug: 'fixture', query: 'other topic', depth: 0, parent_id: null, status: 'pending' });
  });
  fs.writeFileSync(files.wikiFile('fixture', 'derived'), '');
  const result = files.tick();
  assert.equal(result.ran, 'fixture');
  assert.equal(result.exit, 1);
  assert.match(files.tickLog(), /tick: fixture took a seed before its run stopped, so no other wiki runs in this tick/);
  const state = files.state();
  assert.deepEqual(state.pages, [firstPage]);
  assert.deepEqual(state.seeds.slice(0, 3).map(seed => seed.status), ['done', 'pending', 'pending']);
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
  for (const fetcher of ['cheap', 'dust']) {
    await t.test(`budget_usd: 0 stops before a seed whose fetcher reports a cost (${fetcher})`, t => {
      const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0', `fetchers: [${fetcher}]`));
      assert.equal(files.research().halted, 'budget');
    });
  }
  await t.test('budget_usd: 0 still runs a fetcher that reports no cost', t => {
    const files = fixture(t, autoResearch('enabled: true', 'budget_usd: 0', 'fetchers: [talker]'));
    assert.equal(files.research(onePage).pages, 1);
  });
});

test('a limit that is not a whole value of 0 or more stops the run before it claims a seed', async t => {
  const config = (...lines) => autoResearch('enabled: true', ...lines, 'fetchers: [talker]');
  for (const [name, lines, args, message] of [
    ['budget_usd: $0.50', config('budget_usd: $0.50'), [], /not a valid limit: budget\./],
    ['budget_usd: 0.5oops', config('budget_usd: 0.5oops'), [], /not a valid limit: budget\./],
    ['--budget-usd -1', config(), ['--budget-usd', '-1'], /not a valid limit: budget\./],
    ['--max-depth deep', config(), ['--max-depth', 'deep'], /not a valid limit: max depth\./],
    ['--max-depth -1', config(), ['--max-depth', '-1'], /not a valid limit: max depth\./],
    ['--max-pages 2oops', config(), ['--max-pages', '2oops'], /not a valid limit: max pages\./],
    ['--max-pages -1', config(), ['--max-pages', '-1'], /not a valid limit: max pages\./],
    ['max_depth: 1.5', config('max_depth: 1.5'), [], /not a valid limit: max depth\./],
    ['--max-pages with no value', config(), ['--max-pages'], /not a valid limit: max pages\./],
    ['max_pages_per_run: 2.5', config('max_pages_per_run: 2.5'), [], /not a valid limit: max pages\./],
    ['two at once', config('max_depth: deep'), ['--max-pages', 'many'], /not a valid limit: max pages, max depth\./],
  ]) {
    await t.test(name, t => {
      const files = fixture(t, lines);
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
  await t.test('3.0 and 1e0 are whole numbers', t => {
    const files = fixture(t, autoResearch('enabled: true', 'max_depth: 3.0', 'fetchers: [talker]'));
    assert.equal(files.research(['--max-pages', '1e0']).pages, 1);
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
