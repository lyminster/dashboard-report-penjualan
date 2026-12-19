import { spawn, spawnSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath } from "node:url";

process.env.DATABASE_URL ??= "postgresql://packrec:packrec@localhost:5434/dashboard_report_penjualan";

function runDocker() {
  const command = process.platform === "win32" ? "docker.exe" : "docker";
  const result = spawnSync(command, ["compose", "up", "-d", "postgres"], {
    cwd: process.cwd(),
    stdio: "inherit",
  });
  if (result.error) {
    throw new Error(`Docker tidak dapat dijalankan: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error("Gagal menyalakan PostgreSQL melalui Docker Compose.");
  }
}

async function prepareDatabase() {
  const { ensureDatabase } = await import("../lib-db.js");
  let lastError;
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    try {
      await ensureDatabase();
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
  throw new Error(`PostgreSQL belum siap: ${lastError?.message ?? "koneksi gagal"}`);
}

function startNext() {
  const nextBin = fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url));
  const child = spawn(process.execPath, [nextBin, "dev", "-p", "3001"], {
    cwd: process.cwd(),
    stdio: "inherit",
    env: process.env,
  });
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => child.kill(signal));
  }
  child.on("exit", (code) => process.exit(code ?? 0));
}

try {
  runDocker();
  await prepareDatabase();
  console.log("PostgreSQL siap. Menjalankan SalesPilot di http://localhost:3001");
  startNext();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
