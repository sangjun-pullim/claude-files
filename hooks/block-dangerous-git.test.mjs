// Run: node --test ~/.claude/hooks/block-dangerous-git.test.mjs
// Each test pipes a PreToolUse Bash input into the hook and checks whether it blocks (exit 2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const hookPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'block-dangerous-git.sh');

function run(command) {
  const input = JSON.stringify({ tool_name: 'Bash', tool_input: { command } });
  return spawnSync('bash', [hookPath], { input, encoding: 'utf8' }).status;
}

const BLOCK = 2;
const ALLOW = 0;

test('should block git reset --hard', () => {
  assert.equal(run('git reset --hard'), BLOCK);
});

test('should block git clean with a force flag in any combination', () => {
  assert.equal(run('git clean -f'), BLOCK);
  assert.equal(run('git clean -fd'), BLOCK);
  assert.equal(run('git clean -xdf'), BLOCK);
  assert.equal(run('git clean --force'), BLOCK);
});

test('should block git branch -D', () => {
  assert.equal(run('git branch -D x'), BLOCK);
});

test('should block git branch --delete --force in either order', () => {
  assert.equal(run('git branch --delete --force x'), BLOCK);
  assert.equal(run('git branch --force --delete x'), BLOCK);
});

test('should block git checkout that discards the whole tree', () => {
  assert.equal(run('git checkout -- .'), BLOCK);
  assert.equal(run('git checkout .'), BLOCK);
});

test('should block git restore of the tree or a directory', () => {
  assert.equal(run('git restore .'), BLOCK);
  assert.equal(run('git restore src/'), BLOCK);
});

test('should block git with -C before the subcommand', () => {
  assert.equal(run('git -C repo reset --hard'), BLOCK);
});

test('should block git called through a path', () => {
  assert.equal(run('/usr/bin/git reset --hard'), BLOCK);
});

test('should block git behind sudo', () => {
  assert.equal(run('sudo git clean -fd'), BLOCK);
});

test('should block git after cd and &&', () => {
  assert.equal(run('cd x && git reset --hard'), BLOCK);
});

test('should allow git status', () => {
  assert.equal(run('git status'), ALLOW);
});

test('should allow git reset --soft', () => {
  assert.equal(run('git reset --soft HEAD~1'), ALLOW);
});

test('should allow git checkout of a branch', () => {
  assert.equal(run('git checkout feature-branch'), ALLOW);
});

test('should allow git checkout -- of a single file', () => {
  assert.equal(run('git checkout -- src/app.ts'), ALLOW);
});

test('should allow a dangerous command quoted in a commit message', () => {
  assert.equal(run('git commit -m "undo git reset --hard"'), ALLOW);
});

test('should allow git branch -d', () => {
  assert.equal(run('git branch -d x'), ALLOW);
});

test('should allow input without a command', () => {
  const input = JSON.stringify({ tool_name: 'Read', tool_input: { file_path: 'a.ts' } });
  assert.equal(spawnSync('bash', [hookPath], { input, encoding: 'utf8' }).status, ALLOW);
});

test('should block every command when jq is missing', () => {
  const input = JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git status' } });
  const result = spawnSync('/bin/bash', [hookPath], { input, encoding: 'utf8', env: { PATH: '/nonexistent' } });
  assert.equal(result.status, BLOCK);
});
