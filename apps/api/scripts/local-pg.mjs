#!/usr/bin/env node
/**
 * Local PostgreSQL using the native binaries shipped by the `embedded-postgres` package
 * (initdb / pg_ctl / postgres). Data lives in <repo>/.local-pg. Idempotent.
 *
 *   node scripts/local-pg.mjs start    # init if needed, create database, start server
 *   node scripts/local-pg.mjs status
 *   node scripts/local-pg.mjs stop
 *
 * Dev only. The password comes from LOCAL_PG_PASSWORD (default "postgres", matching .env.example).
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");
const dataDir = path.join(repoRoot, ".local-pg");
const logFile = path.join(repoRoot, ".local-pg.log");
const port = process.env.LOCAL_PG_PORT ?? "5432";
const dbName = process.env.LOCAL_PG_DB ?? "krikbuzz";
const password = process.env.LOCAL_PG_PASSWORD ?? "postgres";
const isWin = os.platform() === "win32";
const pgPlatform = isWin ? "windows" : os.platform();
const binDir = path.join(repoRoot, "node_modules", "@embedded-postgres", `${pgPlatform}-${os.arch()}`, "native", "bin");
const bin = (name) => path.join(binDir, isWin ? `${name}.exe` : name);

if (!fs.existsSync(bin("postgres"))) {
  console.error(`Native PostgreSQL binaries not found at ${binDir}. Run "npm install" at the repo root.`);
  process.exit(1);
}

const run = (file, args, opts = {}) => spawnSync(file, args, { encoding: "utf8", ...opts });

function status() {
  return run(bin("pg_ctl"), ["-D", dataDir, "status"]).status === 0;
}

function init() {
  if (fs.existsSync(path.join(dataDir, "PG_VERSION"))) return;
  const pwFile = path.join(os.tmpdir(), `krikbuzz-pw-${process.pid}`);
  fs.writeFileSync(pwFile, password, { mode: 0o600 });
  const r = run(bin("initdb"), ["-D", dataDir, "-U", "postgres", "-A", "scram-sha-256", "--pwfile", pwFile, "-E", "UTF8"]);
  fs.rmSync(pwFile, { force: true });
  if (r.status !== 0) throw new Error(`initdb failed: ${r.stderr || r.stdout}`);
  console.log("Initialised data directory", dataDir);
}

function ensureDatabase() {
  // Single-user mode needs no running server. It fails harmlessly if the database already exists.
  const r = run(bin("postgres"), ["--single", "-D", dataDir, "postgres"], { input: `CREATE DATABASE ${dbName};\n` });
  if (r.status === 0) console.log(`Created database ${dbName}`);
}

function start() {
  if (status()) {
    console.log(`PostgreSQL already running on 127.0.0.1:${port}`);
    return;
  }
  init();
  ensureDatabase();
  const pgOpts = isWin
    ? `-p ${port} -c listen_addresses=127.0.0.1`
    : `-p ${port} -k /tmp -c listen_addresses=127.0.0.1`;
  // Ignore stdio on pg_ctl start so Windows doesn't hold Node's spawnSync pipes open via postgres.exe.
  const r = run(bin("pg_ctl"), ["-D", dataDir, "-l", logFile, "-o", pgOpts, "-w", "start"], { stdio: "ignore" });
  if (r.status !== 0) {
    const tail = fs.existsSync(logFile) ? fs.readFileSync(logFile, "utf8").split("\n").slice(-20).join("\n") : "";
    throw new Error(`pg_ctl start failed (exit ${r.status}).${tail ? `\n${tail}` : ""}`);
  }
  console.log(`PostgreSQL started on 127.0.0.1:${port}, database ${dbName}`);
}

const cmd = process.argv[2] ?? "start";
if (cmd === "start") start();
else if (cmd === "status") console.log(status() ? "running" : "stopped");
else if (cmd === "stop") {
  const r = run(bin("pg_ctl"), ["-D", dataDir, "-m", "fast", "-w", "stop"]);
  console.log(r.status === 0 ? "stopped" : r.stderr || r.stdout);
} else {
  console.error(`Unknown command: ${cmd}`);
  process.exit(2);
}
