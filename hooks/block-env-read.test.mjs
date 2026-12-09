// Run: node --test ~/.claude/hooks/block-env-read.test.mjs
// Each test pipes a PreToolUse Read/Grep/Bash input into the hook and checks whether it blocks (exit 2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const hookPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'block-env-read.sh');

function run(toolName, toolInput) {
  const input = JSON.stringify({ tool_name: toolName, tool_input: toolInput });
  return spawnSync('bash', [hookPath], { input, encoding: 'utf8' }).status;
}

const read = (filePath) => run('Read', { file_path: filePath });
const bash = (command) => run('Bash', { command });

const BLOCK = 2;
const ALLOW = 0;

test('should block Read of .env', () => {
  assert.equal(read('/repo/.env'), BLOCK);
});

test('should block Read of an environment-specific .env file', () => {
  assert.equal(read('/repo/.env.production'), BLOCK);
});

test('should block Read of .env in upper case', () => {
  assert.equal(read('/repo/.ENV'), BLOCK);
});

test('should block Read of an editor backup of .env', () => {
  assert.equal(read('/repo/.env~'), BLOCK);
});

test('should block Read of a file that only starts with a template name', () => {
  assert.equal(read('/repo/.env.example.local'), BLOCK);
});

test('should allow Read of .env templates', () => {
  assert.equal(read('/repo/.env.example'), ALLOW);
  assert.equal(read('/repo/.env.sample'), ALLOW);
  assert.equal(read('/repo/.env.template'), ALLOW);
});

test('should allow Read of an ordinary file', () => {
  assert.equal(read('/repo/src/app.ts'), ALLOW);
});

test('should block Grep with a .env path', () => {
  assert.equal(run('Grep', { pattern: 'KEY', path: '.env' }), BLOCK);
});

test('should block Bash commands that print a .env file', () => {
  assert.equal(bash('cat .env'), BLOCK);
  assert.equal(bash('grep KEY .env.production'), BLOCK);
  assert.equal(bash('cat .env.example.local'), BLOCK);
});

test('should allow Bash reading a .env template', () => {
  assert.equal(bash('cat .env.example'), ALLOW);
});

test('should allow Bash commands that do not print .env content', () => {
  assert.equal(bash('ls -la'), ALLOW);
  assert.equal(bash('git status'), ALLOW);
});

test('should allow Glob', () => {
  assert.equal(run('Glob', { pattern: '**/.env' }), ALLOW);
});
