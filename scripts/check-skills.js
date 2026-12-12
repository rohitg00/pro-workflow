const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'skills');
const names = fs.readdirSync(source, { withFileTypes: true })
  .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
assert.ok(names.length, 'No local skills found');

const read = file => fs.readFileSync(file, 'utf8');
function install(folder, home, skill) {
  const stdout = execFileSync('skills', [
    'add', source, '--skill', skill, '--agent', 'codex', '--copy', '--yes', '--json',
  ], {
    cwd: folder, encoding: 'utf8', timeout: 60000, stdio: 'pipe',
    env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, DISABLE_TELEMETRY: '1' },
  });
  const results = JSON.parse(stdout);
  for (const row of results) assert.equal(row.status, 'installed', row.error || row.name);
  return results.map(row => row.name).sort();
}

const router = read(path.join(source, 'skill-router/SKILL.md'));
const entries = [...router.matchAll(/^- `([\w-]+)` `\[(human|auto)\]`/gm)];
assert.deepEqual(entries.map(m => m[1]).sort(), names, 'Skill router does not match the skill folders');
const commandList = router.split('## Plugin commands')[1];
assert.ok(commandList, 'Command index missing');
const commands = fs.readdirSync(path.join(root, 'commands')).filter(f => f.endsWith('.md')).map(f => f.slice(0, -3));
assert.deepEqual([...commandList.matchAll(/`([\w-]+)`/g)].map(m => m[1]).sort(), commands.sort(),
  'Command index does not match commands/');

const version = require('../package.json').version;
for (const host of ['.claude-plugin', '.cursor-plugin']) {
  const plugin = JSON.parse(read(path.join(root, host, 'plugin.json')));
  assert.equal(plugin.version, version, host + ' version differs from package.json');
  assert.ok([plugin.skills].flat().includes('./skills/'), host + ' must discover skills/');
}

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'workflow-catalog-'));
try {
  const project = path.join(home, 'project');
  fs.mkdirSync(project);
  assert.deepEqual(install(project, home, '*'), names, 'Installer skipped or renamed a skill');
  for (const [, name, expected] of entries) {
    const relative = path.join(name, 'SKILL.md');
    const text = read(path.join(project, '.agents/skills', relative));
    assert.equal(text, read(path.join(source, relative)), 'Unexpected installed contents for ' + name);
    const metadata = text.split(/^---\s*$/m)[1];
    const mode = /^user-invocable:\s*true\s*$/m.test(metadata) ? 'human' : 'auto';
    assert.equal(mode, expected, 'Invocation label differs for ' + name);
    for (const [, target] of text.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
      if (/^https?:/.test(target)) continue;
      const folder = path.join(project, '.agents/skills', name);
      const file = path.resolve(folder, decodeURIComponent(target));
      assert.ok(fs.existsSync(file), name + ' missing ' + target);
      assert.ok(fs.realpathSync(file).startsWith(fs.realpathSync(folder) + path.sep),
        name + ' relies on a file outside its folder: ' + target);
    }
  }
  console.log('Verified', names.length, 'installed skills and', commands.length, 'plugin commands.');
} finally {
  fs.rmSync(home, { recursive: true, force: true });
}
