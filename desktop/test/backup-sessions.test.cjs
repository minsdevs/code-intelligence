'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { execFileSync, spawn } = require('node:child_process');
const { refuseOtherSessions, SESSION_WAIT_SECONDS } = require('../src/backup-sessions.cjs');
const { createBackupProductState } = require('../src/backup-product-state.cjs');
const { createBackupDatabaseControl } = require('../src/backup-database.cjs');
const { formatRestoreDiagnostic, restoreDiagnostic } = require('../src/startup-diagnostics.cjs');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

test('the guard waits for a bounded time, ignores only autovacuum and never ends a session itself', () => {
  const sql = refuseOtherSessions("datid='7'::oid", 'database is in use');
  assert(sql.includes("pg_catalog.pg_stat_activity where datid='7'::oid"));
  assert.match(sql, /pid<>pg_catalog\.pg_backend_pid\(\)/);
  assert.match(sql, /backend_type is distinct from 'autovacuum worker'/);
  // Inside one transaction pg_stat_activity keeps its first answer unless it is cleared.
  assert.match(sql, /pg_stat_clear_snapshot\(\)/);
  assert(sql.includes(`interval '${SESSION_WAIT_SECONDS} seconds'`)); assert(SESSION_WAIT_SECONDS <= 5);
  assert(sql.includes("raise exception 'database is in use'"));
  assert.doesNotMatch(sql, /pg_terminate_backend|pg_cancel_backend/);
});

test('the diagnostic line names these refusals instead of UNKNOWN', () => {
  for (const code of ['BACKUP_PRODUCT_STATE_SESSIONS', 'BACKUP_PRODUCT_STATE_ACTIVE_WORK', 'BACKUP_DATABASE_SESSIONS']) {
    assert.equal(formatRestoreDiagnostic(restoreDiagnostic('STAGE_DATABASE', { code })), `DESKTOP_RESTORE STAGE_DATABASE FAILED ${code}`);
  }
});

// OPT IN ONLY: CI_BACKUP_SESSIONS_PG_BIN names the bin directory of a PostgreSQL 16 installation.
// The test makes, starts and removes its own cluster and accepts no connection to another one.
test('actual PostgreSQL: autovacuum and a leaving session do not stop a restore, a staying one does',
  { skip: !process.env.CI_BACKUP_SESSIONS_PG_BIN, timeout: 120000 }, async t => {
    const bin = await fs.realpath(process.env.CI_BACKUP_SESSIONS_PG_BIN);
    const psqlPath = await fs.realpath(path.join(bin, 'psql'));
    const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'ci-sessions-')));
    const data = path.join(root, 'pg'), dataRoot = path.join(root, 'data'), password = crypto.randomBytes(18).toString('hex');
    await fs.mkdir(dataRoot, { mode: 0o700 });
    const pwfile = path.join(root, 'pw'); await fs.writeFile(pwfile, password, { mode: 0o600 });
    execFileSync(path.join(bin, 'initdb'), ['-D', data, '-U', 'codeintel', '--auth=scram-sha-256', `--pwfile=${pwfile}`, '--no-sync'],
      { stdio: 'ignore', env: { PATH: process.env.PATH, LC_ALL: 'C' } });
    const cert = path.join(data, 'server.crt'), key = path.join(data, 'server.key');
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=127.0.0.1',
      '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', key, '-out', cert], { stdio: 'ignore' });
    await fs.chmod(key, 0o600);
    const probe = net.createServer().listen(0, '127.0.0.1'); await once(probe, 'listening');
    const port = probe.address().port; probe.close(); await once(probe, 'close');
    const server = spawn(path.join(bin, 'postgres'), ['-D', data, '-p', String(port), '-c', 'listen_addresses=127.0.0.1',
      '-c', 'unix_socket_directories=', '-c', 'ssl=on', '-c', 'fsync=off', '-c', 'autovacuum_naptime=1s'],
    { stdio: 'ignore', env: { LC_ALL: 'C', TZ: 'UTC' } });
    const clients = new Set();
    t.after(async () => {
      for (const client of clients) client.kill('SIGKILL');
      if (server.exitCode === null && server.signalCode === null) { server.kill('SIGQUIT'); await once(server, 'exit'); }
      await fs.rm(root, { recursive: true, force: true });
    });
    const connection = { host: '127.0.0.1', port, user: 'codeintel' };
    const env = { PGPASSWORD: password, PGSSLMODE: 'verify-full', PGSSLROOTCERT: cert };
    const args = (database, text) => ['-X', '--no-password', '-qtA', '--set=ON_ERROR_STOP=1', '--host=127.0.0.1',
      `--port=${port}`, '--username=codeintel', `--dbname=${database}`, '-c', text];
    const sql = (database, text) => execFileSync(psqlPath, args(database, text), { env: { ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    for (let i = 0; ; i++) { try { sql('postgres', 'select 1'); break; } catch (error) { if (i > 100) throw error; await sleep(100); } }
    const others = database => Number(sql('postgres', `select count(*) from pg_stat_activity where datname='${database}' and backend_type='client backend'`));
    async function session(database, seconds) {
      const client = spawn(psqlPath, args(database, `select pg_sleep(${seconds})`), { env: { ...env }, stdio: 'ignore' });
      clients.add(client); client.once('exit', () => clients.delete(client));
      while (others(database) < 1) await sleep(20);
      return client;
    }
    const end = async client => { client.kill('SIGKILL'); while (Number(sql('postgres', "select count(*) from pg_stat_activity where query like 'select pg_sleep(%' and state='active' and pid<>pg_backend_pid()"))) {
      sql('postgres', "select pg_terminate_backend(pid) from pg_stat_activity where query like 'select pg_sleep(%' and pid<>pg_backend_pid()"); await sleep(50); } };

    sql('postgres', 'create database codeintel');
    sql('codeintel', `create table projects(id bigint primary key,source_type text,local_path text,clone_path text);
      create table analysis_jobs(status text);create table analysis_job_steps(status text);
      insert into projects values(1,'LOCAL','/old/path','/old/clone')`);
    const product = await createBackupProductState({ psqlPath, connection, env, expectedDataDirectory: data, ownedPostgres: server, dataRoot });
    t.after(() => product.close().catch(() => {}));
    const rebind = () => product.rebindClonePaths({ database: 'codeintel', confirmedGitProjectIds: [] });

    await t.test('a session that is leaving is waited for', async () => {
      await session('codeintel', 1.5); await rebind();
      assert.equal(sql('codeintel', 'select count(*) from projects where local_path is null and clone_path is null'), '1');
    });
    await t.test('a session that stays is refused by name and nothing changes', async () => {
      sql('codeintel', "update projects set local_path='/kept'");
      const client = await session('codeintel', 60);
      await assert.rejects(rebind(), { code: 'BACKUP_PRODUCT_STATE_SESSIONS' });
      await end(client); assert.equal(sql('codeintel', 'select local_path from projects'), '/kept');
    });
    await t.test('active work is refused by name', async () => {
      sql('codeintel', "insert into analysis_jobs values('RUNNING')");
      await assert.rejects(rebind(), { code: 'BACKUP_PRODUCT_STATE_ACTIVE_WORK' });
      sql('codeintel', 'delete from analysis_jobs');
    });
    const autovacuum = database => Number(sql('postgres', `select count(*) from pg_stat_activity where datname='${database}' and backend_type='autovacuum worker'`));
    async function busyAutovacuum(database) {
      // Only this table is vacuumed slowly, so that a worker comes soon and then stays.
      sql(database, `create table bulk with (autovacuum_vacuum_cost_delay=100,autovacuum_vacuum_cost_limit=1) as
        select g as id,repeat(md5(g::text),20) as body from generate_series(1,60000) g; delete from bulk where id%2=0`);
      for (let i = 0; autovacuum(database) < 1; i++) { assert(i < 300, 'autovacuum did not start'); await sleep(50); }
    }
    await t.test('an autovacuum worker does not stop it', async () => {
      await busyAutovacuum('codeintel');
      const started = Date.now(); await rebind();
      assert(Date.now() - started < 4000, 'it must not wait for the worker to end');
      assert(autovacuum('codeintel') >= 1, 'the worker must still have been there');
    });

    const control = await createBackupDatabaseControl({ psqlPath, connection, env, liveDatabase: 'codeintel' });
    t.after(() => control.close());
    await t.test('the database swap follows the same rule', async () => {
      const transactionId = crypto.randomUUID(), created = await control.createStage({ transactionId });
      const identity = { transactionId, liveOid: created.liveOid, stageOid: created.stageOid };
      const client = await session(created.stageDatabase, 60);
      await assert.rejects(control.swap(identity), { code: 'BACKUP_DATABASE_SESSIONS' });
      await end(client);
      assert.equal((await control.inspect(transactionId)).databases.codeintel.oid, created.liveOid);
      if (autovacuum('codeintel') < 1) sql('codeintel', 'delete from bulk where id%3=0');
      for (let i = 0; autovacuum('codeintel') < 1; i++) { assert(i < 300, 'autovacuum did not start'); await sleep(50); }
      await session(created.stageDatabase, 1);
      const swapped = await control.swap(identity);
      assert.equal(swapped.databases.codeintel.oid, created.stageOid);
    });
  });
