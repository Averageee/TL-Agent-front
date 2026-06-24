const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const env = { ...process.env };

if (env.Path && env.PATH) {
  delete env.PATH;
}

const out = fs.openSync(path.join(root, "vite-admin-dev.log"), "a");
const err = fs.openSync(path.join(root, "vite-admin-dev.err.log"), "a");

const viteBin = path.join(root, "node_modules", "vite", "bin", "vite.js");

const child = spawn(
  process.execPath,
  [viteBin, "--host", "127.0.0.1", "--port", "5174", "--strictPort", "--configLoader", "runner"],
  {
    cwd: root,
    detached: true,
    windowsHide: true,
    stdio: ["ignore", out, err],
    env
  }
);

child.unref();
console.log(child.pid);
