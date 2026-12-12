import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { join, resolve, normalize } from 'node:path';
import { run } from './process.mjs';

const require = createRequire(new URL('../../server/package.json', import.meta.url));
const { Client } = require('pg');
const POSTGRES_ZIP = 'https://get.enterprisedb.com/postgresql/postgresql-17.12-2-windows-x64-binaries.zip';
const POSTGRES_SHA256 = '520c8c6f19abb3b31fa83ec5e486e2f769eedd7593d94e60a7cda8a5bfb4df91';
const canonical = value => normalize(resolve(value)).toLowerCase();

async function postgresBin(root) {
  const runtime = join(root, '.local', 'postgres', 'runtime');
  const candidates = [process.env.FINANCIER_PG_BIN, join(runtime, 'bin'), join(runtime, 'pgsql', 'bin')].filter(Boolean);
  const installed = join(process.env.ProgramFiles ?? 'C:/Program Files', 'PostgreSQL');
  if (existsSync(installed)) for (const version of readdirSync(installed).sort().reverse()) candidates.push(join(installed, version, 'bin'));
  for (const candidate of candidates) if (existsSync(join(candidate, 'initdb.exe')) && existsSync(join(candidate, 'pg_ctl.exe'))) return candidate;
  mkdirSync(runtime, { recursive: true });
  const archive = join(root, '.local', 'postgres', 'postgresql-17.12.zip');
  if (!existsSync(archive)) {
    process.stdout.write('Downloading portable PostgreSQL 17 from EDB (first run only)...\n');
    const result = await run('curl.exe', ['--fail', '--location', '--connect-timeout', '15', '--max-time', '600', '--output', `${archive}.part`, POSTGRES_ZIP], { timeout: 620_000, capture: false });
    if (result.code !== 0) throw new Error('PostgreSQL download failed. Check Internet access, then run START-LOCAL again. A local binary directory can be set with FINANCIER_PG_BIN.');
    const { renameSync } = await import('node:fs');
    renameSync(`${archive}.part`, archive);
  }
  const hash = createHash('sha256').update(readFileSync(archive)).digest('hex');
  if (hash !== POSTGRES_SHA256) throw new Error('PostgreSQL ZIP checksum does not match the official EDB checksum. Do not extract it.');
  const unpack = await run('tar.exe', ['-xf', archive, '-C', runtime], { timeout: 180_000 });
  if (unpack.code !== 0 || !existsSync(join(runtime, 'pgsql', 'bin', 'initdb.exe'))) throw new Error('Could not extract PostgreSQL. Check disk space and Windows runtime libraries.');
  return join(runtime, 'pgsql', 'bin');
}

export async function startDatabase(root, settings) {
  const bin = await postgresBin(root);
  const directory = join(root, '.local', 'postgres', 'data');
  const log = join(root, '.local', 'postgres', 'postgres.log');
  const version = await run(join(bin, 'pg_ctl.exe'), ['--version']);
  const major = version.output.match(/PostgreSQL\) (\d+)/)?.[1];
  if (!major) throw new Error('Cannot run PostgreSQL binaries. Microsoft Visual C++ runtime may be missing.');
  if (existsSync(join(directory, 'PG_VERSION'))) {
    if (readFileSync(join(directory, 'PG_VERSION'), 'utf8').trim() !== major) throw new Error('Existing local database requires its original PostgreSQL major version. It has NOT been reset.');
  } else {
    if (existsSync(directory) && readdirSync(directory).length > 0) throw new Error('Local data directory is nonempty but has no PG_VERSION. Preserve it and inspect before retrying.');
    const passwordFile = join(root, '.local', 'postgres', 'init-password');
    writeFileSync(passwordFile, settings.adminPassword + '\n', { mode: 0o600 });
    try {
      const result = await run(join(bin, 'initdb.exe'), ['-D', directory, '-U', 'financier_admin', '--pwfile', passwordFile, '--auth=scram-sha-256', '--encoding=UTF8', '--locale=C'], { timeout: 120_000 });
      if (result.code !== 0) throw new Error('Could not initialize the dedicated PostgreSQL cluster. See .local/postgres and check file permissions.');
    } finally { if (existsSync(passwordFile)) unlinkSync(passwordFile); }
  }
  // Also repair an interrupted first run after initdb, without resetting the data directory.
  writeFileSync(join(directory, 'financier-local.conf'), "listen_addresses = '127.0.0.1'\nport = 55432\npassword_encryption = 'scram-sha-256'\n");
  const configFile = join(directory, 'postgresql.conf');
  if (!readFileSync(configFile, 'utf8').includes("include = 'financier-local.conf'")) {
    const { appendFileSync } = await import('node:fs');
    appendFileSync(configFile, "\ninclude = 'financier-local.conf'\n");
  }
  let started = false;
  const status = await run(join(bin, 'pg_ctl.exe'), ['-D', directory, 'status']);
  if (status.code !== 0) {
    const result = await run(join(bin, 'pg_ctl.exe'), ['-D', directory, '-l', log, '-w', '-t', '45', 'start'], { timeout: 60_000 });
    if (result.code !== 0) throw new Error('PostgreSQL could not start on loopback port 55432. Check .local/postgres/postgres.log.');
    started = true;
  }
  const stop = async () => { if (started) await run(join(bin, 'pg_ctl.exe'), ['-D', directory, '-w', '-t', '20', '-m', 'fast', 'stop'], { timeout: 25_000 }); };
  try {
    const admin = new Client({ host: '127.0.0.1', port: 55432, user: 'financier_admin', password: settings.adminPassword, database: 'postgres', connectionTimeoutMillis: 5000 });
    await admin.connect();
    try {
      const actual = await admin.query('SHOW data_directory');
      if (canonical(actual.rows[0].data_directory) !== canonical(directory)) throw new Error('Port 55432 belongs to a different PostgreSQL cluster. No schema changes were applied.');
      const role = await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', ['financier']);
      if (!role.rowCount) {
        const ddl = await admin.query("SELECT format('CREATE ROLE financier LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', $1::text) AS statement", [settings.databasePassword]);
        await admin.query(ddl.rows[0].statement);
      }
      const database = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', ['financier']);
      if (!database.rowCount) await admin.query('CREATE DATABASE financier OWNER financier');
    } finally { await admin.end(); }
    const app = new Client({ connectionString: settings.databaseUrl, connectionTimeoutMillis: 5000 });
    await app.connect();
    try {
      await app.query('CREATE TABLE IF NOT EXISTS financier_schema_migrations (version text PRIMARY KEY, checksum text NOT NULL)');
      const migration = readFileSync(join(root, 'server', 'migrations', '001_initial.sql'), 'utf8');
      const checksum = createHash('sha256').update(migration).digest('hex');
      const applied = await app.query('SELECT checksum FROM financier_schema_migrations WHERE version = $1', ['001_initial']);
      if (applied.rowCount && applied.rows[0].checksum !== checksum) throw new Error('An applied migration was modified. Data was preserved; add a new migration instead.');
      if (!applied.rowCount) { await app.query(migration); await app.query('INSERT INTO financier_schema_migrations(version,checksum) VALUES ($1,$2)', ['001_initial', checksum]); }
    } finally { await app.end(); }
    return { stop, major };
  } catch (error) { await stop(); throw error; }
}
