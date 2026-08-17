// Diagnostic script: drives a headless Edge/Chrome via the DevTools protocol
// (no extra npm dependencies) to load the app, feed it a .nii.zip from Data/,
// and report the resulting page text and browser console output.
//
// Usage: node scripts/e2e-check.mjs [url] [file ...]

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const APP_URL = process.argv[2] ?? "http://localhost:3001";
const TEST_FILES = (process.argv.length > 3
  ? process.argv.slice(3)
  : readdirSync("Data").map((f) => "Data/" + f)
).map((f) => resolve(f));
const DEBUG_PORT = 9377;

const BROWSER_CANDIDATES = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
];

const browserPath = BROWSER_CANDIDATES.find((p) => existsSync(p));
if (!browserPath) {
  console.error("No Edge/Chrome installation found.");
  process.exit(1);
}
for (const f of TEST_FILES) {
  if (!existsSync(f)) {
    console.error("Test file not found:", f);
    process.exit(1);
  }
}

const profileDir = mkdtempSync(join(tmpdir(), "e2e-check-"));
const browser = spawn(browserPath, [
  "--headless=new",
  `--remote-debugging-port=${DEBUG_PORT}`,
  `--user-data-dir=${profileDir}`,
  "--no-first-run",
  "--no-default-browser-check",
  "--use-angle=swiftshader", // software WebGL so the 3D render works headless
  "about:blank",
]);

const cleanup = () => {
  try {
    browser.kill();
  } catch {}
  try {
    rmSync(profileDir, { recursive: true, force: true });
  } catch {}
};
process.on("exit", cleanup);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getWsUrl() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(250);
  }
  throw new Error("Could not connect to browser DevTools endpoint.");
}

const wsUrl = await getWsUrl();
const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => {
  ws.onopen = res;
  ws.onerror = rej;
});

let nextId = 1;
const pending = new Map();
const consoleLogs = [];

ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve: res, reject: rej } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) rej(new Error(msg.error.message));
    else res(msg.result);
  } else if (msg.method === "Runtime.consoleAPICalled") {
    const text = msg.params.args
      .map((a) => a.value ?? a.description ?? JSON.stringify(a.preview ?? a))
      .join(" ");
    consoleLogs.push(`[console.${msg.params.type}] ${text}`);
  } else if (msg.method === "Runtime.exceptionThrown") {
    const d = msg.params.exceptionDetails;
    consoleLogs.push(
      `[exception] ${d.text} ${d.exception?.description ?? ""}`.trim()
    );
  }
};

function send(method, params = {}) {
  const id = nextId++;
  return new Promise((res, rej) => {
    pending.set(id, { resolve: res, reject: rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function pageText() {
  const { result } = await send("Runtime.evaluate", {
    expression: "document.body.innerText",
    returnByValue: true,
  });
  return result.value;
}

await send("Runtime.enable");
await send("Page.enable");
await send("DOM.enable");

console.log(`Navigating to ${APP_URL} ...`);
await send("Page.navigate", { url: APP_URL });
await sleep(4000);

console.log("--- page text before file load ---");
console.log(await pageText());

// Locate the hidden file input and hand it the test file.
const evalRes = await send("Runtime.evaluate", {
  expression: "document.querySelector('input[type=file]')",
});
if (!evalRes.result.objectId) {
  console.error("File input not found on page!");
  process.exit(1);
}
console.log(`\nSetting files:\n  ${TEST_FILES.join("\n  ")}`);
await send("DOM.setFileInputFiles", {
  files: TEST_FILES,
  objectId: evalRes.result.objectId,
});

// Poll until the loading overlays clear (headless software WebGL is slow).
for (let i = 0; i < 60; i++) {
  await sleep(2000);
  const text = await pageText();
  if (!text.includes("Starting renderer") && !text.includes("Parsing")) break;
}

console.log("\n--- page text after file load ---");
console.log(await pageText());

console.log("\n--- browser console output ---");
console.log(consoleLogs.length ? consoleLogs.join("\n") : "(no console output)");

ws.close();
cleanup();
process.exit(0);
