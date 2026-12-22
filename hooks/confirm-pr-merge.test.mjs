// Run: node --test ~/.claude/hooks/confirm-pr-merge.test.mjs
// Each test pipes a PreToolUse Bash input into the hook and checks whether it asks for permission.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const hookPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'confirm-pr-merge.sh');

function run(command, cwd) {
  const input = JSON.stringify({ tool_name: 'Bash', cwd, tool_input: { command } });
  const result = spawnSync('bash', [hookPath], { input, encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout };
}

function withRepoOn(branch, check) {
  const repo = mkdtempSync(path.join(tmpdir(), 'confirm-push-'));
  try {
    assert.equal(spawnSync('git', ['init', '-q', '-b', branch, repo]).status, 0);
    check(repo);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}

function assertAsks(command, cwd) {
  const { status, stdout } = run(command, cwd);
  assert.equal(status, 0);
  const { hookEventName, permissionDecision } = JSON.parse(stdout).hookSpecificOutput;
  assert.equal(hookEventName, 'PreToolUse');
  assert.equal(permissionDecision, 'ask');
}

function assertAllows(command, cwd) {
  const { status, stdout } = run(command, cwd);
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

test('should ask on git push naming main or master as the destination', () => {
  assertAsks('git push origin main');
  assertAsks('git push -u origin master');
  assertAsks('git push origin HEAD:main');
  assertAsks('git push origin +feature:refs/heads/main');
  assertAsks('git push --force origin "main" 2>&1');
  assertAsks('cd /Users/me/repo && git -c a=b push origin main');
});

test('should ask on git push of every branch', () => {
  withRepoOn('feature', (repo) => {
    assertAsks('git push --all origin', repo);
    assertAsks('git push --mirror', repo);
  });
});

test('should ask on git push without a destination while on main', () => {
  withRepoOn('main', (repo) => {
    assertAsks('git push', repo);
    assertAsks('git push -u origin HEAD', repo);
    assertAsks('git commit -m "x" && git push origin 2>&1', repo);
    assertAsks(`git -C ${repo} push`);
    assertAsks(`cd ${repo} && git push`);
  });
});

test('should allow git push without a destination while on a feature branch', () => {
  withRepoOn('feature', (repo) => {
    assertAllows('git push', repo);
    assertAllows('git push -u origin HEAD', repo);
  });
});

test('should allow git push to a feature branch while on main', () => {
  withRepoOn('main', (repo) => {
    assertAllows('git push -u origin feature', repo);
    assertAllows('git push origin main:feature', repo);
    assertAllows('git push origin fix/main', repo);
    assertAllows('git push -o ci.skip origin feature', repo);
  });
});

test('should judge a branch name read by command substitution as the current branch', () => {
  const pushes = [
    'git push -u origin "$(git branch --show-current)"',
    'git push origin $(git rev-parse --abbrev-ref HEAD)',
    'git push origin `git symbolic-ref --short HEAD`',
  ];
  withRepoOn('main', (repo) => pushes.forEach((push) => assertAsks(push, repo)));
  withRepoOn('feature', (repo) => pushes.forEach((push) => assertAllows(push, repo)));
});

test('should ask on git push of a substituted commit to main', () => {
  withRepoOn('feature', (repo) => {
    assertAsks('git push origin $(git rev-parse HEAD):main', repo);
  });
});

test('should ask on a later git push from main after a push of a feature branch', () => {
  withRepoOn('feature', (repo) => {
    assertAsks('git commit -m "x" && git push -u origin feature && git checkout main && git merge feature && git push', repo);
  });
});

test('should ask on git push without a destination when the command may switch to main', () => {
  withRepoOn('feature', (repo) => {
    assertAsks('git checkout main && git merge feature && git push', repo);
    assertAsks('git switch main && git push origin HEAD', repo);
    assertAsks('git checkout -B main origin/main && git push', repo);
    assertAsks('git checkout -t origin/main && git push', repo);
    assertAsks('git checkout - && git push', repo);
    assertAsks('git checkout "$BASE" && git push', repo);
    assertAsks('git checkout main -- && git push', repo);
  });
});

test('should allow git push without a destination after a checkout that stays off main', () => {
  withRepoOn('feature', (repo) => {
    assertAllows('git checkout -b other main && git push -u origin HEAD', repo);
    assertAllows('git checkout main src/a.ts && git push', repo);
    assertAllows('git checkout main -- src/a.ts && git push', repo);
    assertAllows('git fetch origin main && git rebase origin/main && git push', repo);
  });
});

test('should ask on git push without a destination while on main even after creating a branch', () => {
  withRepoOn('main', (repo) => {
    assertAsks('git switch -c feature && git push', repo);
    assertAsks('git checkout feature -- a.txt && git push', repo);
  });
});

test('should allow git push naming the branch created in the same command', () => {
  withRepoOn('main', (repo) => {
    assertAllows('git switch -c feature && git push -u origin feature', repo);
  });
});

test('should ask on git push without a destination when the directory cannot be determined', () => {
  withRepoOn('feature', (repo) => {
    assertAsks('cd "$REPO" && git push', repo);
    assertAsks(`cd ${repo} && cd ${repo} && git push`, repo);
    assertAsks('git push && cd /tmp', repo);
    assertAsks('git -C "$REPO" push', repo);
    assertAsks('git --git-dir /x/.git push', repo);
    assertAsks('cd /nonexistent && git push', repo);
  });
});

test('should judge a push by the branch of the directory a leading cd enters', () => {
  const pushes = (repo) => [`cd ${repo}\ngit push`, `cd ${repo} || exit 1; git push`];
  withRepoOn('main', (repo) => pushes(repo).forEach((push) => assertAsks(push, tmpdir())));
  withRepoOn('feature', (repo) => pushes(repo).forEach((push) => assertAllows(push, tmpdir())));
});

test('should read a quoted directory with spaces', () => {
  withRepoOn('main', (repo) => {
    const spaced = path.join(repo, 'a b');
    mkdirSync(spaced);
    assertAsks(`cd "${spaced}" && git push`, tmpdir());
    assertAsks(`git -C '${spaced}' push`, tmpdir());
  });
  withRepoOn('feature', (repo) => {
    const spaced = path.join(repo, 'a b');
    mkdirSync(spaced);
    assertAllows(`cd "${spaced}" && git push`, tmpdir());
    assertAllows(`git -C '${spaced}' push`, tmpdir());
  });
});

test('should ask on git push to a variable that the command sets to main', () => {
  withRepoOn('feature', (repo) => {
    assertAsks('BRANCH=main; git push origin "$BRANCH"', repo);
    assertAsks('for b in dev main; do git push origin $b; done', repo);
    assertAsks('git push origin "HEAD:${BASE:-main}"', repo);
    assertAllows('BRANCH=$(git branch --show-current) && git push -u origin "$BRANCH"', repo);
  });
});

test('should ask on git push configured on the command line without a destination', () => {
  withRepoOn('feature', (repo) => {
    assertAsks('git -c push.default=matching push', repo);
  });
});

test('should ask on git push of a refspec that covers several branches', () => {
  withRepoOn('feature', (repo) => {
    assertAsks("git push origin 'refs/heads/*:refs/heads/*'", repo);
    assertAsks('git push origin :', repo);
  });
});

test('should ask on git push to main behind env options, quoted values or a line continuation', () => {
  assertAsks('env -u GIT_DIR git push origin main');
  assertAsks('GIT_SSH_COMMAND="ssh -i key" git push origin main');
  assertAsks('git -c user.name="A B" push origin main');
  withRepoOn('feature', (repo) => assertAsks('git push \\\n  origin main', repo));
  withRepoOn('main', (repo) => assertAsks('git push -o "a b" origin', repo));
});

test('should ask on a merge or a push to main that carries an unquoted command substitution', () => {
  withRepoOn('feature', (repo) => {
    assertAsks('GH_TOKEN=$(gh auth token) git push origin main', repo);
    assertAsks('git push origin $(git -C /repo rev-parse HEAD):main', repo);
    assertAsks('git push https://x:$(gh auth token)@github.com/o/r.git HEAD:main', repo);
    assertAsks('GH_TOKEN=$(gh auth token -u other) \\\n  gh pr merge 12', repo);
    assertAsks('OUT=$(git push origin main 2>&1)', repo);
    assertAllows('GH_TOKEN=$(gh auth token) git push origin feature', repo);
  });
});

test('should allow git push of tags only while on main', () => {
  withRepoOn('main', (repo) => {
    assertAllows('git push origin --tags', repo);
    assertAllows('git push origin refs/tags/v1', repo);
  });
});

test('should ignore a trailing comment and redirections of git push', () => {
  withRepoOn('main', (repo) => {
    assertAllows('git push origin feature # not main', repo);
    assertAllows('git push origin feature > main 2>&1', repo);
    assertAsks('git push origin # feature', repo);
    assertAsks('git push origin 2>/dev/null', repo);
  });
});

test('should allow git push to main quoted in a commit message', () => {
  assertAllows('git commit -m "git push origin main later"');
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
