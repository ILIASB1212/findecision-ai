import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
const backend = spawn(
  process.platform === "win32"
    ? ".venv/Scripts/python.exe"
    : ".venv/bin/python",
  [
    "-u",
    "-m",
    "uvicorn",
    "server.main:app",
    "--host",
    "127.0.0.1",
    "--port",
    "8000",
    "--no-access-log",
  ],
  { stdio: "inherit" },
);
let web;
function stop() {
  web?.kill();
  backend.kill();
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
backend.once("exit", (code) => {
  web?.kill();
  process.exitCode = code ?? 0;
});
for (let attempt = 0; attempt < 120 && backend.exitCode === null; attempt++) {
  try {
    const response = await fetch("http://127.0.0.1:8000/api/health");
    if (response.ok) {
      web = spawn(process.execPath, ["node_modules/vite/bin/vite.js"], {
        stdio: "inherit",
      });
      web.once("exit", () => backend.kill());
      break;
    }
  } catch {
    /* Wait for the ASGI lifespan to start. */
  }
  await delay(500);
}
if (!web) {
  stop();
  throw new Error(
    "Backend startup failed. Check port 8000 and run uv pip sync requirements.lock.",
  );
}
