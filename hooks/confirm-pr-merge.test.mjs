// Run: node --test ~/.claude/hooks/confirm-pr-merge.test.mjs
// Each test pipes a PreToolUse Bash input into the hook and checks whether it asks for permission.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const hookPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'confirm-pr-merge.sh');

function run(command) {
  const input = JSON.stringify({ tool_name: 'Bash', tool_input: { command } });
  const result = spawnSync('bash', [hookPath], { input, encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout };
}

function assertAsks(command) {
  const { status, stdout } = run(command);
  assert.equal(status, 0);
  const { hookEventName, permissionDecision } = JSON.parse(stdout).hookSpecificOutput;
  assert.equal(hookEventName, 'PreToolUse');
  assert.equal(permissionDecision, 'ask');
}

function assertAllows(command) {
  const { status, stdout } = run(command);
  assert.equal(status, 0);
  assert.equal(stdout, '');
}

test('should ask on gh pr merge with a PR number', () => {
  assertAsks('gh pr merge 12');
});

test('should ask on gh pr merge --auto', () => {
  assertAsks('gh pr merge 12 --auto --squash');
});

test('should ask on gh pr merge --admin', () => {
  assertAsks('gh pr merge --admin 12');
});

test('should ask on gh pr merge --squash without a number', () => {
  assertAsks('gh pr merge --squash');
});

test('should ask on gh pr merge run through xargs with options', () => {
  assertAsks("gh pr list --json number --jq '.[].number' | xargs -I{} gh pr merge {} --squash");
  assertAsks('gh pr list --json number | xargs -n1 gh pr merge');
});

test('should ask on gh pr merge with -R before pr', () => {
  assertAsks('gh -R o/r pr merge 3');
});

test('should ask on gh pr merge with --repo before pr', () => {
  assertAsks('gh --repo o/r pr merge 3');
});

test('should ask on gh pr merge with --repo between pr and merge', () => {
  assertAsks('gh pr --repo o/r merge 3');
});

test('should ask on gh pr merge after cd and &&', () => {
  assertAsks('cd /Users/me/repo && gh pr merge 12');
});

test('should ask on gh pr merge behind an env assignment and a path prefix', () => {
  assertAsks('GH_TOKEN=x /opt/homebrew/bin/gh pr merge 12');
});

test('should ask on gh api PUT to a pull request merge endpoint', () => {
  assertAsks('gh api -X PUT repos/o/r/pulls/12/merge');
});

test('should ask on gh api POST to the repository merges endpoint', () => {
  assertAsks('gh api repos/o/r/merges -f base=main -f head=x');
});

test('should ask on gh api graphql with mergePullRequest', () => {
  assertAsks("gh api graphql -f query='mutation { mergePullRequest(input: {pullRequestId: \"X\"}) { clientMutationId } }'");
});

test('should ask on gh api graphql with enablePullRequestAutoMerge split across lines', () => {
  assertAsks("gh api graphql -f query='\nmutation {\n  enablePullRequestAutoMerge(input: {pullRequestId: \"X\"}) { clientMutationId }\n}'");
});

test('should ask on gh api graphql with enqueuePullRequest or mergeBranch', () => {
  assertAsks("gh api graphql -f query='mutation { enqueuePullRequest(input: {pullRequestId: \"X\"}) { clientMutationId } }'");
  assertAsks("gh api graphql -f query='mutation { mergeBranch(input: {repositoryId: \"R\", base: \"main\", head: \"x\"}) { clientMutationId } }'");
});

test('should allow gh api graphql with a read query', () => {
  assertAllows("gh api graphql -f query='{ viewer { login } }'");
});

test('should allow a merge mutation name outside gh api graphql', () => {
  assertAllows('rg -n mergePullRequest src');
});

test('should allow gh pr view asking for mergeable', () => {
  assertAllows('gh pr view 12 --json mergeable');
});

test('should allow gh pr list searching for merge', () => {
  assertAllows('gh pr list --search "merge conflict"');
});

test('should allow gh pr comment mentioning merge', () => {
  assertAllows('gh pr comment 12 --body "ready to merge"');
});

test('should allow gh pr create with merge in the title', () => {
  assertAllows('gh pr create --title "merge fix"');
});

test('should allow git merge', () => {
  assertAllows('git merge feature-branch');
});

test('should allow gh pr merge quoted in a commit message', () => {
  assertAllows('git commit -m "gh pr merge later"');
});

test('should allow gh pr merge quoted in echo', () => {
  assertAllows('echo "gh pr merge 12"');
});

test('should allow gh api reading a pull request', () => {
  assertAllows('gh api repos/o/r/pulls/12');
});

test('should allow input without a command', () => {
  const input = JSON.stringify({ tool_name: 'Bash', tool_input: { command: '' } });
  const result = spawnSync('bash', [hookPath], { input, encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
});

test('should block every command when jq is missing', () => {
  const input = JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'ls' } });
  const result = spawnSync('/bin/bash', [hookPath], { input, encoding: 'utf8', env: { PATH: '/nonexistent' } });
  assert.equal(result.status, 2);
});
