import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const stateDir = path.join(repoRoot, ".langgraph_api");
const stateFile = path.join(stateDir, "langgraph-dev.json");
const defaultPort = 54367;
const cliPath = path.join(
  repoRoot,
  "node_modules",
  "@langchain",
  "langgraph-cli",
  "dist",
  "cli",
  "cli.mjs"
);

function parsePreferredPort() {
  const fromPortEnv = Number.parseInt(process.env.LANGGRAPH_PORT ?? "", 10);
  if (Number.isInteger(fromPortEnv) && fromPortEnv > 0) {
    return fromPortEnv;
  }

  if (process.env.LANGGRAPH_API_URL) {
    try {
      const url = new URL(process.env.LANGGRAPH_API_URL);
      const fromUrl = Number.parseInt(url.port, 10);
      if (Number.isInteger(fromUrl) && fromUrl > 0) {
        return fromUrl;
      }
    } catch {
      // Ignore malformed URLs and fall back to the default port.
    }
  }

  return defaultPort;
}

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const server = net.createServer();

    server.unref();
    server.once("error", () => resolve(false));
    server.listen({ host: "127.0.0.1", port }, () => {
      server.close(() => resolve(true));
    });
  });
}

async function findPort(startPort, maxPort = startPort + 200) {
  for (let port = startPort; port <= maxPort; port += 1) {
    // Try the preferred port first, then walk upward until we find a free one.
    if (await isPortAvailable(port)) {
      return port;
    }
  }

  throw new Error(
    `Could not find a free port between ${startPort} and ${maxPort}.`
  );
}

async function writeStateFile(pid, port) {
  await fs.mkdir(stateDir, { recursive: true });
  await fs.writeFile(
    stateFile,
    JSON.stringify(
      {
        pid,
        port,
        url: `http://127.0.0.1:${port}`,
        startedAt: new Date().toISOString(),
      },
      null,
      2
    ) + "\n",
    "utf8"
  );
}

async function removeStateFileIfOwned(pid) {
  try {
    const raw = await fs.readFile(stateFile, "utf8");
    const current = JSON.parse(raw);

    if (current?.pid === pid) {
      await fs.unlink(stateFile);
    }
  } catch {
    // Ignore missing or stale files.
  }
}

const preferredPort = parsePreferredPort();
const port = await findPort(preferredPort);

const child = spawn(
  process.execPath,
  [
    cliPath,
    "dev",
    "--port",
    String(port),
    "--host",
    "127.0.0.1",
    "--config",
    "../../langgraph.json",
    "--no-browser",
  ],
  {
    cwd: path.join(repoRoot, "apps", "agents"),
    stdio: "inherit",
    env: process.env,
  }
);

child.once("spawn", () => {
  void writeStateFile(child.pid ?? 0, port).catch((error) => {
    console.warn("Failed to write LangGraph dev state file:", error);
  });
});

child.once("error", async (error) => {
  console.error("Failed to start LangGraph dev server:", error);
  await removeStateFileIfOwned(child.pid ?? 0);
  process.exit(1);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (!child.killed) {
      child.kill(signal);
    }
  });
}

child.once("exit", async (code, signal) => {
  await removeStateFileIfOwned(child.pid ?? 0);
  process.exit(code ?? (signal ? 1 : 0));
});
