import { spawnSync } from "node:child_process";
import { randomBytes, randomInt } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const win = process.platform === "win32";
const bin = process.env.POSTGRES_BIN ?? (win ? "C:\\Program Files\\PostgreSQL\\19\\bin" : "");
const base = mkdtempSync(path.join(tmpdir(), "aurum-isolated-"));
const app = path.join(base, "app");
const data = path.join(base, "cluster");
const env = { NEXT_TELEMETRY_DISABLED: "1", CHECKPOINT_DISABLE: "1" };
for (const key of ["SystemRoot", "WINDIR", "PATH", "PATHEXT", "TEMP", "TMP", "USERPROFILE", "LOCALAPPDATA", "APPDATA", "ComSpec", "ProgramFiles", "HOME", "LANG"]) {
  if (process.env[key]) env[key] = process.env[key];
}
const port = String(randomInt(49152, 65000));
const db = "aurum_assessment_test_" + randomBytes(6).toString("hex");
const user = "aurum_tmp";
const password = randomBytes(32).toString("hex");
const pwFile = path.join(base, "init.pw");

function run(command, args, label, stdio = "ignore") {
  const result = spawnSync(command, args, { cwd: app, env, windowsHide: true, stdio });
  if (result.error || result.status !== 0) throw new Error(label + " failed in the disposable test environment.");
  console.log(label + " passed");
}
function postgres(name, args) {
  run(path.join(bin, name + (win ? ".exe" : "")), args, name);
}
function prisma(...args) {
  run(process.execPath, ["node_modules/prisma/build/index.js", ...args], "Prisma " + args.join(" "));
}

try {
  // Separate project root prevents Next and Prisma from auto-loading application environment files.
  mkdirSync(app);
  for (const name of ["src", "tests", "public", "prisma", "package.json", "package-lock.json", "tsconfig.json", "next.config.ts", "postcss.config.mjs"]) {
    const source = path.join(root, name);
    if (existsSync(source)) cpSync(source, path.join(app, name), { recursive: true, filter: f => !/^\.env/i.test(path.basename(f)) });
  }
  const modules = path.join(root, "node_modules");
  const target = path.join(app, "node_modules");
  if (win) {
    const copy = spawnSync("robocopy.exe", [modules, target, "/E", "/XJ", "/XF", ".env*", "/XD", ".cache", "/R:0", "/W:0", "/MT:8"], { env, stdio: "ignore", windowsHide: true });
    if (copy.error || copy.status === null || copy.status >= 8) throw new Error("Test dependency copy failed.");
  } else {
    cpSync(modules, target, { recursive: true, filter: f => !/^\.env/i.test(path.basename(f)) });
  }
  writeFileSync(pwFile, password, { flag: "wx", mode: 0o600 });
  try {
    postgres("initdb", ["-D", data, "-U", user, "--auth=scram-sha-256", "--pwfile=" + pwFile, "--encoding=UTF8", "--locale=C"]);
  } finally {
    unlinkSync(pwFile);
  }
  postgres("pg_ctl", ["-D", data, "-l", path.join(base, "server.log"), "-o", "-h 127.0.0.1 -p " + port, "-w", "start"]);
  const pid = readFileSync(path.join(data, "postmaster.pid"), "utf8").split(/\r?\n/);
  if (pid[3] !== port || realpathSync(pid[1]) !== realpathSync(data)) throw new Error("Cannot verify disposable cluster.");
  env.PGPASSWORD = password;
  postgres("createdb", ["-h", "127.0.0.1", "-p", port, "-U", user, db]);
  delete env.PGPASSWORD;
  env.DATABASE_URL = "postgresql://" + user + ":" + password + "@127.0.0.1:" + port + "/" + db;
  env.INTEGRATION_API_KEY = randomBytes(32).toString("hex");
  prisma("generate");
  prisma("migrate", "deploy");
  prisma("migrate", "status");
  run(process.execPath, ["--test", "tests/db/concurrency.test.mjs"], "HTTP integration", "inherit");
} finally {
  if (existsSync(path.join(data, "postmaster.pid"))) postgres("pg_ctl", ["-D", data, "-m", "fast", "-w", "stop"]);
  if (path.dirname(base) !== path.resolve(tmpdir()) || !/^aurum-isolated-[A-Za-z0-9]{6}$/.test(path.basename(base))) {
    throw new Error("Unexpected temporary folder; cleanup stopped.");
  }
  rmSync(base, { recursive: true, force: true, maxRetries: 4 });
}
