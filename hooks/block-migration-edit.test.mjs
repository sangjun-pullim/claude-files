// Run: node --test ~/.claude/hooks/block-migration-edit.test.mjs
// Each test pipes a PreToolUse Write/Edit input into the hook against a fixture repo
// whose origin is a local bare repo, and checks whether it blocks (exit 2).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const hookPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'block-migration-edit.sh');

const BLOCK = 2;
const ALLOW = 0;

let root;
let work;
let featureClone;
let noUpstreamWorktree;
let localUpstreamWorktree;
let plain;

function git(cwd, ...args) {
  const result = spawnSync(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args],
    { cwd, encoding: 'utf8' },
  );
  assert.equal(result.status, 0, `git ${args.join(' ')} failed: ${result.stderr}`);
}

function writeFile(dir, relPath, content) {
  const filePath = path.join(dir, relPath);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
}

function run(toolName, filePath) {
  const input = JSON.stringify({ tool_name: toolName, tool_input: { file_path: filePath } });
  return spawnSync('bash', [hookPath], { input, encoding: 'utf8' }).status;
}

before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'block-migration-edit-'));
  const origin = path.join(root, 'origin.git');
  work = path.join(root, 'work');
  featureClone = path.join(root, 'feature');
  plain = path.join(root, 'plain');

  git(root, 'init', '--bare', '-b', 'main', origin);
  git(root, 'init', '-b', 'main', work);
  git(work, 'remote', 'add', 'origin', origin);
  writeFile(work, 'prisma/migrations/001_init/migration.sql', 'CREATE TABLE a (id int);\n');
  writeFile(work, 'prisma/schema.prisma', 'model A { id Int @id }\n');
  git(work, 'add', '.');
  git(work, 'commit', '-m', 'init');
  git(work, 'push', '-u', 'origin', 'main');
  writeFile(work, 'prisma/migrations/002_local/migration.sql', 'CREATE TABLE b (id int);\n');
  git(work, 'add', '.');
  git(work, 'commit', '-m', 'local only');

  git(root, 'clone', origin, featureClone);
  git(featureClone, 'switch', '-c', 'feature');

  noUpstreamWorktree = path.join(root, 'no-upstream');
  git(work, 'worktree', 'add', '-b', 'no-upstream', noUpstreamWorktree);
  localUpstreamWorktree = path.join(root, 'local-upstream');
  git(work, 'worktree', 'add', '--track', '-b', 'local-upstream', localUpstreamWorktree, 'main');

  writeFile(plain, 'migrations/x/migration.sql', 'CREATE TABLE c (id int);\n');
});

after(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

test('should block Edit of a migration that was pushed to the upstream branch', () => {
  assert.equal(run('Edit', path.join(work, 'prisma/migrations/001_init/migration.sql')), BLOCK);
});

test('should block Write of a migration that was pushed', () => {
  assert.equal(run('Write', path.join(work, 'prisma/migrations/001_init/migration.sql')), BLOCK);
});

test('should block when the migration exists on origin/HEAD but the current branch has no upstream', () => {
  assert.equal(run('Edit', path.join(featureClone, 'prisma/migrations/001_init/migration.sql')), BLOCK);
});

test('should block a pushed migration on a new branch with no upstream when origin/HEAD is missing', () => {
  assert.equal(run('Edit', path.join(noUpstreamWorktree, 'prisma/migrations/001_init/migration.sql')), BLOCK);
});

test('should allow an unpushed migration when the upstream is a local branch', () => {
  assert.equal(run('Edit', path.join(localUpstreamWorktree, 'prisma/migrations/002_local/migration.sql')), ALLOW);
});

test('should allow a committed migration that was never pushed', () => {
  assert.equal(run('Edit', path.join(work, 'prisma/migrations/002_local/migration.sql')), ALLOW);
});

test('should allow a migration file that does not exist yet', () => {
  assert.equal(run('Write', path.join(work, 'prisma/migrations/003_new/migration.sql')), ALLOW);
});

test('should allow a non-migration file in the same repo', () => {
  assert.equal(run('Edit', path.join(work, 'prisma/schema.prisma')), ALLOW);
});

test('should allow a migrations/x/migration.sql outside any git repo', () => {
  assert.equal(run('Edit', path.join(plain, 'migrations/x/migration.sql')), ALLOW);
});

test('should allow other tools', () => {
  assert.equal(run('Read', path.join(work, 'prisma/migrations/001_init/migration.sql')), ALLOW);
});

test('should block every Write/Edit when jq is missing', () => {
  const input = JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: path.join(plain, 'a.ts') } });
  const result = spawnSync('/bin/bash', [hookPath], { input, encoding: 'utf8', env: { PATH: '/nonexistent' } });
  assert.equal(result.status, BLOCK);
});
