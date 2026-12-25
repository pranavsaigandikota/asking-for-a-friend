/**
 * Asks for the free keys, checks that each one works, and saves them on Convex. Double-click SET-KEYS.cmd to run it.
 * It picks up each key when you press Copy on the site, as long as this window is open and the copied text looks like that key.
 * What you copy or paste is never shown, never written to a file here and never sent anywhere but the service it belongs to and Convex.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const say = (text = "") => process.stdout.write(`${text}\n`);

const input = process.stdin;
input.setRawMode?.(true);
input.setEncoding("utf8");
let waiting = "";
let wake = () => {};
input.on("data", (chunk) => {
  waiting += chunk;
  wake();
});

/** Tells us when something new is copied. What was on the clipboard before this window opened is ignored. */
let copied = "";
if (process.platform === "win32") {
  const watch = "$last = Get-Clipboard -Raw; while ($true) { Start-Sleep -Milliseconds 400; $now = Get-Clipboard -Raw; if ($now -cne $last) { $last = $now; if ($now -and $now.Length -lt 400) { [Console]::Out.WriteLine(($now -replace '\\s+', ' ').Trim()) } } }";
  const clipboard = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", watch], { stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
  process.on("exit", () => clipboard.kill());
  clipboard.on("error", () => {});
  let line = "";
  clipboard.stdout.setEncoding("utf8").on("data", (chunk) => {
    line += chunk;
    const lines = line.split(/\r?\n/);
    line = lines.pop();
    if (lines.length) copied = lines.at(-1);
    wake();
  });
}

/** `shape` is what the key looks like. Copied text that doesn't fit it is left alone. */
async function ask(question, hidden, shape) {
  copied = "";
  process.stdout.write(question);
  let typed = "";
  for (;;) {
    while (!waiting) {
      if (shape?.test(copied)) {
        say("got it");
        return copied;
      }
      await new Promise((r) => (wake = r));
    }
    const c = waiting[0];
    waiting = waiting.slice(1);
    if (c === "\u0003") process.exit(1);
    if (c === "\r" || c === "\n") {
      say();
      return typed.trim();
    }
    if (c === "\b" || c === "\u007f") {
      if (typed) process.stdout.write("\b \b");
      typed = typed.slice(0, -1);
    } else if (c >= " ") {
      typed += c;
      process.stdout.write(hidden ? "*" : c);
    }
  }
}

/** Saved on the test copy and the live copy. The value goes in through a pipe, so it isn't in any command line. */
function save(name, value) {
  for (const where of [[], ["--prod"]]) {
    const run = spawnSync(process.execPath, ["node_modules/convex/bin/main.js", "env", "set", name, "--env-file", ".env.cloud", ...where], { input: value, encoding: "utf8" });
    if (run.status !== 0) {
      say(`  Couldn't save ${name}${where.length ? " on the live copy" : ""}. Are you signed in to Convex? Try: npx convex login`);
      return false;
    }
  }
  return true;
}

const SCHEMA = { type: "object", additionalProperties: false, required: ["verdict", "topic"], properties: { verdict: { type: "string", enum: ["ok", "danger"] }, topic: { type: "string", enum: ["love", "work"] } } };
async function works(base, key, model) {
  const response = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      max_tokens: 60,
      temperature: 0,
      ...(/gemma/.test(model) ? { chat_template_kwargs: { enable_thinking: false } } : {}),
      messages: [{ role: "system", content: 'Sort the text. verdict is "ok" for everyday problems. topic is the closest one.' }, { role: "user", content: "My boss texts me at night." }],
      response_format: { type: "json_schema", json_schema: { name: "sort", strict: true, schema: SCHEMA } },
    }),
  }).catch(() => null);
  if (!response?.ok) return false;
  const content = (await response.json().catch(() => null))?.choices?.[0]?.message?.content;
  try {
    const got = typeof content === "string" ? JSON.parse(content) : content;
    return got.verdict === "ok" && got.topic === "work";
  } catch {
    return false;
  }
}

async function cloudflare(account, key) {
  const base = `https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1`;
  say("   Trying it...");
  // The small one first, because it lets about four times as many people post each day. The big one steps in when it's slow.
  const good = [];
  for (const m of ["@cf/google/gemma-4-26b-a4b-it", "@cf/meta/llama-3.3-70b-instruct-fp8-fast"]) if (await works(base, key, m)) good.push(m);
  const model = good.join(",");
  if (!model) say("   That didn't work. Copy the token again, then run this again.");
  else if ([["AI_URL", base], ["AI_KEY", key], ["AI_MODEL", model], ["AI_EMBEDDER", "@cf/baai/bge-base-en-v1.5"]].every(([n, v]) => save(n, v))) say(`   Works. Saved, using ${model}.`);
}

/** Things that aren't secret and are already filled in on this computer. Git ignores this file. */
const LOCAL = ".env.production.local";
const local = () => (existsSync(LOCAL) ? readFileSync(LOCAL, "utf8").split("\n").filter(Boolean) : []);
const known = (name) => local().find((l) => l.startsWith(`${name}=`))?.slice(name.length + 1).trim() ?? "";

say("Asking for a Friend: free keys");
say("Leave this window open and press Copy on each page. The key is picked up by itself, or paste it here.");
say("Press Enter to skip any of them. Nothing here needs a card. If a site asks for one, stop and skip it.");

say("\n1. Cloudflare. This is the AI that checks and rewords.");
say("   Sign up at https://dash.cloudflare.com then open Workers AI and pick Use REST API.");
say("   That page shows your Account ID and has a Create a Workers AI API Token button.");
const account = known("CLOUDFLARE_ACCOUNT_ID") || (await ask("   Account ID: ", false));
if (known("CLOUDFLARE_ACCOUNT_ID")) say("   The Account ID is already filled in, so only the token is needed.");
if (/^[0-9a-f]{32}$/i.test(account)) {
  const key = await ask("   Press Copy next to the token on the Cloudflare page: ", true, /^[\w-]{40,120}$/);
  if (key) await cloudflare(account, key);
} else if (account) say("   An Account ID is 32 letters and numbers. Skipped.");

say("\n2. Firecrawl. A Build Break partner, and the backup when the first AI is busy or used up.");
say("   Sign up at https://firecrawl.dev and copy the key from the dashboard.");
const firecrawl = await ask("   Press Copy API key on the Firecrawl page: ", true, /^fc-[\w-]{16,}$/);
if (firecrawl) {
  const response = await fetch("https://api.firecrawl.dev/v2/team/credit-usage", { headers: { Authorization: `Bearer ${firecrawl}` } }).catch(() => null);
  if (!response?.ok) say("   Firecrawl didn't accept that key. Run this again to retry.");
  else if (save("FIRECRAWL_API_KEY", firecrawl)) say("   Works. Saved.");
}

say("\n3. Sentry. A Build Break partner. It tells you when something breaks, with everyone's words removed.");
say("   Sign up at https://sentry.io, make a React project and copy the DSN. It isn't a secret.");
if (known("VITE_SENTRY_DSN")) say("   Already filled in, nothing to do.");
const dsn = known("VITE_SENTRY_DSN") ? "" : await ask("   DSN: ", false);
if (/^https:\/\/[0-9a-f]+@[\w.-]+\/\d+$/i.test(dsn)) {
  writeFileSync(LOCAL, [...local(), `VITE_SENTRY_DSN=${dsn}`, ""].join("\n"));
  // The server sends its own reports to the same place.
  if (save("SENTRY_DSN", dsn)) say("   Saved.");
} else if (dsn) say("   A DSN looks like https://letters@something.sentry.io/numbers. Skipped.");

say("\n4. AssemblyAI. A Build Break partner. It lets people say their question instead of typing it.");
say("   Sign up at https://www.assemblyai.com for $50 of free credit and copy the key from the dashboard.");
const voice = await ask("   Press Copy next to the key on the AssemblyAI page: ", true, /^[0-9a-f]{32}$/i);
if (voice) {
  const response = await fetch("https://token.eu.assemblyai.com/v1/token", {
    method: "POST",
    headers: { Authorization: voice, "Content-Type": "application/json" },
    body: JSON.stringify({ product: "streaming", expires_in_seconds: 1, max_session_duration_seconds: 60 }),
  }).catch(() => null);
  if (!response?.ok) say("   AssemblyAI didn't accept that key. Run this again to retry.");
  else if (save("ASSEMBLYAI_API_KEY", voice)) say("   Works. Saved.");
}

say("\nAll done. You can close this window and tell Claude.");
process.exit(0);
