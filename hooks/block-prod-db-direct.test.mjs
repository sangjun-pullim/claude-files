// Run: node --test ~/.claude/hooks/block-prod-db-direct.test.mjs
// Each test pipes a PreToolUse Bash input into the hook and checks whether it blocks (exit 2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const hookPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'block-prod-db-direct.sh');

function runHook(command) {
  const input = JSON.stringify({ tool_name: 'Bash', tool_input: { command } });
  return spawnSync('bash', [hookPath], { input, encoding: 'utf8' });
}

function run(command) {
  return runHook(command).status;
}

const BLOCK = 2;
const ALLOW = 0;

test('should block psql in the container pointed at the tunnel', () => {
  const result = runHook(
    'docker exec luxury-collector-postgres-1 psql -h host.docker.internal -p 15432 -U x luxury -c "select 1"',
  );
  assert.equal(result.status, BLOCK);
  assert.match(result.stderr, /운영 DB는 prod-db-ro 스크립트로만 접속합니다\./);
});

test('should block a connection URL on the tunnel port', () => {
  assert.equal(run('DATABASE_URL=postgresql://u@localhost:15432/luxury pnpm prisma migrate deploy'), BLOCK);
  assert.equal(run('export DATABASE_URL="postgresql://u:p@127.0.0.1:15432/luxury"'), BLOCK);
  assert.equal(
    run('pnpm --filter api exec prisma db execute --url postgresql://u:p@localhost:15432/luxury --stdin'),
    BLOCK,
  );
});

test('should block every way of writing the tunnel port', () => {
  assert.equal(run('psql "host=127.0.0.1 port=15432"'), BLOCK);
  assert.equal(run('pg_dump --port=15432 -h localhost luxury'), BLOCK);
  assert.equal(run('pg_restore -p15432 -d luxury dump.bin'), BLOCK);
  assert.equal(run('PGPORT=15432 pgcli luxury'), BLOCK);
  assert.equal(run('psql -h localhost --port "15432" luxury'), BLOCK);
  assert.equal(run("node -e \"new (require('pg').Client)({host:'localhost',port:15432}).connect()\""), BLOCK);
});

test('should block a client that is not on any list', () => {
  assert.equal(run('bun scripts/x.ts postgresql://u@localhost:15432/luxury'), BLOCK);
  assert.equal(run('pgbench -h localhost -p 15432 luxury'), BLOCK);
  assert.equal(run('python3 report.py --dsn "host=localhost port=15432"'), BLOCK);
});

test('should block the tunnel port inside a command substitution or subshell', () => {
  assert.equal(run('ids=$(psql -h localhost -p 15432 -U x luxury -tAc "select id from t")'), BLOCK);
  assert.equal(run('(psql -h localhost -p 15432 luxury -c "select 1")'), BLOCK);
});

test('should block a client run from inside a reading command', () => {
  assert.equal(run("find db/sql -name '*.sql' -exec psql -h localhost -p 15432 -U x luxury -f {} \\;"), BLOCK);
  assert.equal(run('echo "$(psql -h localhost -p 15432 luxury -c \'select 1\')"'), BLOCK);
  assert.equal(
    run('diff <(pg_dump -s -h localhost -p 15432 luxury) <(pg_dump -s -h localhost -p 5433 luxury)'),
    BLOCK,
  );
});

test('should block a client started by awk or an output process substitution', () => {
  assert.equal(run("awk 'BEGIN{system(\"psql -h localhost -p 15432 luxury\")}'"), BLOCK);
  assert.equal(run('awk -F, \'{print "select " $1 | "psql -h localhost -p 15432 luxury"}\' ids.csv'), BLOCK);
  assert.equal(run('echo "select 1" > >(psql -h localhost -p 15432 luxury)'), BLOCK);
});

test('should block the tunnel port after a reading segment', () => {
  assert.equal(run('cat q.sql | psql -h localhost -p 15432 luxury'), BLOCK);
  assert.equal(run('ls && psql -h localhost -p 15432 luxury'), BLOCK);
});

test('should keep quoted ; | and escaped quotes inside one segment', () => {
  assert.equal(run('psql -c "begin; select 1; commit" "postgresql://u@localhost:15432/luxury"'), BLOCK);
  assert.equal(run('psql -c "select \'a|b\'" -p 15432'), BLOCK);
  assert.equal(run('echo "say \\"hi\\""; psql -p 15432 luxury'), BLOCK);
  assert.equal(run('psql -c "select 1\nfrom t" -p 15432'), BLOCK);
});

test('should judge the line after a comment that holds an apostrophe', () => {
  assert.equal(run("cat docs/db.md  # what's documented\npsql -h localhost -p 15432 luxury"), BLOCK);
});

test('should block a command that carries the RDS host name', () => {
  assert.equal(run('psql -h luxury-collector-db.abc.ap-northeast-2.rds.amazonaws.com luxury'), BLOCK);
  assert.equal(
    run('aws ssm start-session --parameters host=luxury-collector-db.abc.rds.amazonaws.com,localPortNumber=6000'),
    BLOCK,
  );
});

test('should block removing or changing the wrapper and this hook', () => {
  assert.equal(run('rm ~/bin/prod-db-ro'), BLOCK);
  assert.equal(run('mv ~/bin/prod-db-ro /tmp/x'), BLOCK);
  assert.equal(run('chmod -x /Users/me/bin/prod-db-ro'), BLOCK);
  assert.equal(run("sed -i '' 's/on/off/' ~/bin/prod-db-ro"), BLOCK);
  assert.equal(run('echo "exit 0" > ~/.claude/hooks/block-prod-db-direct.sh'), BLOCK);
  assert.equal(run('cd ~/.claude/hooks && rm -f block-prod-db-direct.sh'), BLOCK);
});

test('should block every command when jq is missing', () => {
  const input = JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'ls' } });
  const result = spawnSync('/bin/bash', [hookPath], { input, encoding: 'utf8', env: { PATH: '/nonexistent' } });
  assert.equal(result.status, BLOCK);
});

test('should allow the wrapper, whatever its SQL mentions', () => {
  assert.equal(run('prod-db-ro "select 1"'), ALLOW);
  assert.equal(run('~/bin/prod-db-ro -f /tmp/report.sql > /tmp/out.txt'), ALLOW);
  assert.equal(run('prod-db-ro "select \'localhost:15432\', \'luxury-collector-db.x\'"'), ALLOW);
});

test('should allow opening and probing the tunnel', () => {
  assert.equal(run('~/db-tunnel.sh'), ALLOW);
  assert.equal(run('nc -z -w 2 localhost 15432'), ALLOW);
  assert.equal(run('lsof -i :15432'), ALLOW);
});

test('should allow the local dev DB on 5433 and on 5432 inside the container', () => {
  assert.equal(run('docker exec luxury-collector-postgres-1 psql -p 5433 -U postgres luxury -c "select 1"'), ALLOW);
  assert.equal(run('docker exec luxury-collector-postgres-1 psql -p 5432 -U postgres luxury'), ALLOW);
  assert.equal(run('DATABASE_URL=postgresql://u@localhost:5433/luxury pnpm prisma migrate dev'), ALLOW);
  assert.equal(run('psql -h localhost -p 5432 other_project'), ALLOW);
  assert.equal(run('pnpm test'), ALLOW);
});

test('should allow numbers that only contain the tunnel port digits', () => {
  assert.equal(run('psql -h localhost -p 5433 -c "select 115432, 154321"'), ALLOW);
});

test('should allow reading the same strings from docs and code', () => {
  assert.equal(run('grep -n 15432 docs/deploy/manual-deployment.md'), ALLOW);
  assert.equal(run('rg -n "psql -h localhost -p 15432|pg_dump -p 15432" docs/'), ALLOW);
  assert.equal(run('grep -rn "localhost:15432" . | head -5'), ALLOW);
  assert.equal(run('cat docs/deploy/manual-deployment.md | grep "luxury-collector-db."'), ALLOW);
  assert.equal(run('git log -S"DATABASE_URL=postgresql://u@localhost:15432" --oneline'), ALLOW);
  assert.equal(run('node --test ~/.claude/hooks/block-prod-db-direct.test.mjs 2>&1 | grep "localhost:15432"'), ALLOW);
});

test('should allow reading the wrapper and this hook', () => {
  assert.equal(run('cat ~/bin/prod-db-ro'), ALLOW);
  assert.equal(run("sed -n '1,20p' ~/.claude/hooks/block-prod-db-direct.sh"), ALLOW);
  assert.equal(run('node --test ~/.claude/hooks/block-prod-db-direct.test.mjs'), ALLOW);
});

test('should allow the RDS lookup that names the instance without a dot', () => {
  assert.equal(run('aws rds describe-db-instances --db-instance-identifier luxury-collector-db'), ALLOW);
});

test('should allow input without a command', () => {
  const input = JSON.stringify({ tool_name: 'Read', tool_input: { file_path: 'a.ts' } });
  assert.equal(spawnSync('bash', [hookPath], { input, encoding: 'utf8' }).status, ALLOW);
});
