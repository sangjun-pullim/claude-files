// Run: node --test ~/.claude/hooks/block-env-commit.test.mjs
// Each test pipes a PreToolUse Bash input into the hook and checks whether it blocks (exit 2).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const hookPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'block-env-commit.sh');

const BLOCK = 2;
const ALLOW = 0;

let root;

function run(command, cwd) {
  const input = JSON.stringify({ tool_name: 'Bash', tool_input: { command } });
  return spawnSync('bash', [hookPath], { input, encoding: 'utf8', cwd }).status;
}

function makeRepo(name, files) {
  const dir = path.join(root, name);
  fs.mkdirSync(dir);
  const git = (...args) => {
    const result = spawnSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args],
      { cwd: dir, encoding: 'utf8' },
    );
    assert.equal(result.status, 0, `git ${args.join(' ')} failed: ${result.stderr}`);
  };
  git('init', '-b', 'main');
  for (const file of files) fs.writeFileSync(path.join(dir, file), 'X=1\n');
  git('add', ...files);
  git('commit', '-m', 'init');
  return dir;
}

before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'block-env-commit-'));
});

after(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

test('should block git add of .env', () => {
  assert.equal(run('git add .env'), BLOCK);
});

test('should block git add of .env.local', () => {
  assert.equal(run('git add .env.local'), BLOCK);
});

test('should block git add of .env after cd and &&', () => {
  assert.equal(run('cd x && git add .env'), BLOCK);
});

test('should block git add of a file that only starts with a template name', () => {
  assert.equal(run('git add .env.example.local'), BLOCK);
});

test('should allow git add of a .env template', () => {
  assert.equal(run('git add .env.example'), ALLOW);
});

test('should allow git add of an ordinary file', () => {
  assert.equal(run('git add src/app.ts'), ALLOW);
});

test('should allow git add of .env quoted in echo', () => {
  assert.equal(run('echo "git add .env"'), ALLOW);
});

test('should block git commit -a in a repo that tracks a .env file', () => {
  const repo = makeRepo('tracks-env', ['.env', 'app.ts']);
  assert.equal(run('git commit -am "x"', repo), BLOCK);
});

test('should allow git commit -a in a repo that tracks no .env file', () => {
  const repo = makeRepo('no-env', ['app.ts', '.env.example']);
  assert.equal(run('git commit -am "x"', repo), ALLOW);
});

test('should allow a non-Bash tool', () => {
  const input = JSON.stringify({ tool_name: 'Read', tool_input: { file_path: '.env' } });
  assert.equal(spawnSync('bash', [hookPath], { input, encoding: 'utf8' }).status, ALLOW);
});
