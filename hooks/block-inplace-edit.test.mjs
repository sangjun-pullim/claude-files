// Run: node --test ~/.claude/hooks/block-inplace-edit.test.mjs
// Each test pipes a PreToolUse Bash input into the hook and checks whether it blocks (exit 2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const hookPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'block-inplace-edit.sh');

function run(command) {
  const input = JSON.stringify({ tool_name: 'Bash', tool_input: { command } });
  return spawnSync('bash', [hookPath], { input, encoding: 'utf8' }).status;
}

const BLOCK = 2;
const ALLOW = 0;

test('should block BSD sed -i on a repo file', () => {
  assert.equal(run("sed -i '' 's/a/b/' src/app.ts"), BLOCK);
});

test('should block GNU sed -i with a backup suffix', () => {
  assert.equal(run("sed -i.bak 's/a/b/' src/app.ts"), BLOCK);
});

test('should block sed --in-place', () => {
  assert.equal(run("sed --in-place 's/a/b/' src/app.ts"), BLOCK);
});

test('should block perl -pi', () => {
  assert.equal(run("perl -pi -e 's/a/b/' src/app.ts"), BLOCK);
});

test('should block sed -i after cd and &&', () => {
  assert.equal(run("cd /Users/me/repo && sed -i '' 's/a/b/' docs/spec.md"), BLOCK);
});

test('should block sed -i run through find -exec or fd -x', () => {
  assert.equal(run("find src -name '*.ts' -exec sed -i '' 's/Old/New/g' {} +"), BLOCK);
  assert.equal(run("fd -e ts -x sed -i '' 's/a/b/'"), BLOCK);
});

test('should block sed -i run through fd --exec', () => {
  assert.equal(run("fd -e ts --exec sed -i '' 's/a/b/'"), BLOCK);
});

test('should block find -exec sed -i split across continuation lines', () => {
  assert.equal(run("find src -type f \\\n  -name '*.ts' -exec sed -i '' 's/Old/New/g' {} +"), BLOCK);
});

test('should block sed -i in a second chained -exec', () => {
  assert.equal(run("find . -type f -exec grep -q Old {} \\; -exec sed -i 's/Old/New/g' {} +"), BLOCK);
});

test('should block sed -i behind a wrapper inside -exec', () => {
  assert.equal(run("find . -name '*.ts' -exec env LC_ALL=C sed -i '' 's/a/b/' {} +"), BLOCK);
});

test('should block every command when jq is missing', () => {
  const input = JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'ls' } });
  const result = spawnSync('/bin/bash', [hookPath], { input, encoding: 'utf8', env: { PATH: '/nonexistent' } });
  assert.equal(result.status, BLOCK);
});

test('should block sed -i run through xargs with options', () => {
  assert.equal(run("grep -rl Old src | xargs -0 sed -i '' 's/Old/New/g'"), BLOCK);
  assert.equal(run("grep -rl Old src | xargs -I{} sed -i '' 's/Old/New/g' {}"), BLOCK);
});

test('should block gsed -i and perl -0pi', () => {
  assert.equal(run("gsed -i 's/a/b/' src/app.ts"), BLOCK);
  assert.equal(run("perl -0pi -e 's/a\\nb/c/' src/app.ts"), BLOCK);
});

test('should block when the /tmp path is a file list, not the edited file', () => {
  assert.equal(run("xargs sed -i '' 's/Old/New/g' < /private/tmp/claude-501/scratchpad/files.txt"), BLOCK);
  assert.equal(run("sed -i '' 's/a/b/' $(cat /tmp/files.txt)"), BLOCK);
});

test('should allow sed that writes to stdout or a new file', () => {
  assert.equal(run("sed 's/a/b/' src/app.ts > /Users/me/out.ts"), ALLOW);
});

test('should allow sed -n for reading', () => {
  assert.equal(run("sed -n '1,20p' src/app.ts"), ALLOW);
});

test('should allow sed -i mentioned inside a quoted argument', () => {
  assert.equal(run("git log -S'sed -i' -- CLAUDE.md"), ALLOW);
  assert.equal(run('git commit -m "replace sed -i usage with Edit"'), ALLOW);
});

test('should allow sed -i on a file under /tmp or /private/tmp', () => {
  assert.equal(run("sed -i '' 's/a/b/' /private/tmp/claude-501/scratchpad/plan.md"), ALLOW);
  assert.equal(run("sed -i 's/a/b/' /tmp/notes.txt"), ALLOW);
});

test('should allow perl with module or include flags that contain the letter i', () => {
  assert.equal(run("perl -MList::Util=sum -e 'print sum(1,2)'"), ALLOW);
  assert.equal(run("perl -Mstrict -e 'print 1'"), ALLOW);
  assert.equal(run('perl -Ilib script.pl'), ALLOW);
});

test('should allow input without a command', () => {
  const input = JSON.stringify({ tool_name: 'Read', tool_input: { file_path: 'a.ts' } });
  assert.equal(spawnSync('bash', [hookPath], { input, encoding: 'utf8' }).status, ALLOW);
});
