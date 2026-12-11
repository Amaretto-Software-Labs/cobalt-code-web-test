import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { appendFile, mkdir, open, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

const repo = "Amaretto-Software-Labs/cobalt-code-web-test";
const branch = "qa/workstream-delivery-20261211";
const workflow = "449805823";
const targetPort = 18361;
const candidatePort = 18362;
const source = process.cwd();
const { WORKSTREAM_QA_STATE: state, WORKSTREAM_QA_BASELINE: baseline, DATABASE_URL, WORKSTREAM_QA_SMOKE_TOKEN: token } = process.env;
assert(state && baseline && DATABASE_URL && token, "Configure the private state, baseline checkout, QA database and smoke token.");
assert.equal(new URL(DATABASE_URL).hostname, "127.0.0.1", "Use the retained local QA database.");
assert.equal(new URL(DATABASE_URL).port, "63112");

const run = promisify(execFile);
const tool = async (command, args, options = {}) => (await run(command, args, { maxBuffer: 8 * 1024 * 1024, ...options })).stdout;
const gh = (...args) => tool("gh", args);
const git = (...args) => tool("git", args, { cwd: source });
const targetUrl = port => `http://127.0.0.1:${port}`;
const markers = port => fetch(targetUrl(port) + "/workstream-qa-revision.json").then(response => {
  assert(response.ok, `Retained revision route returned ${response.status}.`);
  return response.json();
});
const readJson = async file => JSON.parse(await readFile(file, "utf8"));
const currentPath = path.join(state, "current.json");

await mkdir(state, { recursive: true, mode: 0o700 });
const lock = await open(path.join(state, "watcher.pid"), "wx", 0o600);
await lock.writeFile(String(process.pid));
await lock.close();
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => {
  void unlink(path.join(state, "watcher.pid")).finally(() => process.exit(0));
});

async function writeReceipt(file, document) {
  const temporary = `${file}.tmp`;
  await writeFile(temporary, JSON.stringify(document, null, 2) + "\n", { mode: 0o600 });
  await rename(temporary, file);
}

async function start(cwd, port, log) {
  const fd = await open(log, "a", 0o600);
  try {
    const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1",
      "--port", String(port)], { cwd, env: applicationEnv, detached: true, stdio: ["ignore", fd.fd, fd.fd] });
    child.unref();
    return child.pid;
  } finally { await fd.close(); }
}

function stop(pid) {
  try { process.kill(pid, "SIGTERM"); } catch (error) { if (error.code !== "ESRCH") throw error; }
}

async function listener(port) {
  try {
    const output = await tool("lsof", ["-t", "-iTCP:" + port, "-sTCP:LISTEN"]);
    const pids = output.trim().split("\n");
    assert(pids.length === 1 && /^\d+$/.test(pids[0]), "Exactly one QA listener is required when the port is occupied.");
    return Number(pids[0]);
  } catch (error) {
    if (error.code === 1 && !error.stdout) return null;
    throw error;
  }
}

async function verifyOwner(current) {
  const pid = await listener(targetPort);
  assert(Number.isSafeInteger(pid) && pid > 0, "Exactly one retained target listener is required.");
  const output = await tool("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"]);
  assert.equal(output.split("\n").find(line => line.startsWith("n"))?.slice(1), current.cwd);
  assert.equal((await markers(targetPort)).revision, current.revision);
  return pid;
}

async function waitForPortRelease(port) {
  for (let attempt = 0; attempt < 30; attempt++) {
    if (!await listener(port)) return;
    await delay(200);
  }
  throw new Error(`The QA port ${port} remained occupied.`);
}

async function sha256(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

await mkdir(path.join(state, "home"), { recursive: true, mode: 0o700 });
const applicationEnv = {
  HOME: path.join(state, "home"),
  PATH: process.env.PATH,
  DATABASE_URL,
  PAPIER_AUTH_TOKENS: JSON.stringify({ [token]: "workstream-qa" }),
  NEXT_TELEMETRY_DISABLED: "1",
  NODE_ENV: "production",
};

async function smoke(cwd, port, request) {
  const output = await tool(process.execPath, ["scripts/workstream-qa-smoke.mjs"], {
    cwd,
    env: { ...applicationEnv, WORKSTREAM_QA_URL: targetUrl(port), WORKSTREAM_QA_SMOKE_TOKEN: token,
      WORKSTREAM_QA_ARCHIVE_HASH: request.archiveSha256, GITHUB_REPOSITORY: repo, GITHUB_SHA: request.revision,
      GITHUB_RUN_ID: request.runId, GITHUB_RUN_ATTEMPT: String(request.attempt) },
    timeout: 45_000,
  });
  const result = JSON.parse(output);
  assert.equal((await markers(port)).runId, request.runId, "The retained app must serve the exact run archive.");
  assert.equal(result.buildAttempt, request.buildAttempt);
  return result;
}

async function deploy(staged, request) {
  const release = path.join(staged, "release");
  await mkdir(release, { recursive: true, mode: 0o700 });
  const old = await readJson(currentPath).catch(error => {
    if (error.code === "ENOENT") return markers(targetPort).then(marker => ({ cwd: baseline, revision: marker.revision }));
    throw error;
  });
  await git("fetch", "--quiet", "origin", branch);
  await git("merge-base", "--is-ancestor", request.revision, "FETCH_HEAD");
  await git("merge-base", "--is-ancestor", old.revision, request.revision);
  const sourceTar = path.join(staged, "source.tar");
  await git("archive", "--format=tar", `--output=${sourceTar}`, request.revision);
  await tool("tar", ["-xf", sourceTar], { cwd: release });
  const artifact = path.join(staged, "artifact");
  await gh("run", "download", request.runId, "--repo", repo, "--name", `papier-${request.revision}`, "--dir", artifact);
  const archive = path.join(artifact, "papier.tar.gz");
  assert.equal(await sha256(archive), request.archiveSha256, "The hosted and pulled archive digests differ.");
  assert.equal((await readFile(path.join(artifact, "papier.sha256"), "utf8")).trim().split(/\s+/)[0], request.archiveSha256);
  const entries = (await tool("tar", ["-tzf", archive])).trim().split("\n");
  assert(entries.every(entry => /^(?:\.next|public)(?:\/|$)/.test(entry) && !entry.split("/").includes("..")));
  await tool("tar", ["-xzf", archive], { cwd: release });
  await tool("npm", ["ci", "--include=dev", "--ignore-scripts"], { cwd: release, env: applicationEnv, timeout: 180_000 });
  await tool("npm", ["run", "db:check"], { cwd: release, env: applicationEnv, timeout: 20_000 });
  assert.equal(await listener(candidatePort), null, "The QA candidate port is already in use.");
  const candidate = await start(release, candidatePort, path.join(staged, "candidate.log"));
  try {
    await smoke(release, candidatePort, request);
  } finally {
    stop(candidate);
    await waitForPortRelease(candidatePort);
  }

  stop(await verifyOwner(old));
  let active;
  try {
    await waitForPortRelease(targetPort);
    active = await start(release, targetPort, path.join(staged, "target.log"));
    const proof = await smoke(release, targetPort, request);
    await writeReceipt(currentPath, { cwd: release, revision: request.revision });
    return { ...proof, target: "cobalt-workstream-qa-20261211", targetUrl: targetUrl(targetPort) };
  } catch (error) {
    if (active) stop(active);
    await waitForPortRelease(targetPort);
    await start(old.cwd, targetPort, path.join(staged, "rollback.log"));
    for (let attempt = 0; ; attempt++) {
      try { await verifyOwner(old); break; }
      catch (rollbackError) { if (attempt === 29) throw rollbackError; await delay(500); }
    }
    throw error;
  }
}

async function processRun(workflowRun) {
  const runId = String(workflowRun.databaseId);
  const attempt = workflowRun.attempt;
  const revision = workflowRun.headSha;
  assert(/^\d+$/.test(runId) && Number.isSafeInteger(attempt) && attempt > 0 && /^[\da-f]{40}$/.test(revision));
  const statusContext = `cobalt-qa-retained/${runId}/${attempt}`;
  const staged = path.join(state, `${runId}-${attempt}`);
  const requestName = `papier-retained-request-${attempt}`;
  const artifacts = JSON.parse(await gh("api", `repos/${repo}/actions/runs/${runId}/artifacts`)).artifacts;
  if (!artifacts.some(artifact => artifact.name === requestName && !artifact.expired)) return;
  await mkdir(staged, { recursive: true, mode: 0o700 });
  const requestDir = path.join(staged, "request");
  const receipt = path.join(staged, "retained-proof.json");
  const posted = path.join(staged, "acknowledged");
  if (await readFile(posted).catch(() => null)) return;
  await gh("run", "download", runId, "--repo", repo, "--name", requestName, "--dir", requestDir);
  const request = await readJson(path.join(requestDir, "deployment-proof.json"));
  assert.equal(request.repository, repo);
  assert.equal(request.runId, runId);
  assert.equal(request.attempt, attempt);
  assert.equal(request.revision, revision);
  assert(/^[\da-f]{64}$/.test(request.archiveSha256));
  const existing = await readJson(receipt).catch(error => { if (error.code === "ENOENT") return null; throw error; });
  if (existing) {
    assert.equal(existing.archiveSha256, request.archiveSha256);
    assert.equal(existing.revision, request.revision);
    assert.equal((await markers(targetPort)).revision, request.revision);
  } else {
    await writeReceipt(receipt, await deploy(staged, request));
  }
  const status = JSON.parse(await gh("api", "--method", "POST", `repos/${repo}/statuses/${revision}`,
    "-f", "state=success", "-f", `context=${statusContext}`, "-f", `description=sha256:${request.archiveSha256}`,
    "-f", `target_url=https://github.com/${repo}/actions/runs/${runId}/attempts/${attempt}`));
  await writeReceipt(posted, { statusId: status.id, revision, runId, attempt, archiveSha256: request.archiveSha256 });
  console.log(`Retained QA verified ${revision} for run ${runId} attempt ${attempt}.`);
}

for (;;) {
  try {
    const runs = JSON.parse(await gh("run", "list", "--repo", repo, "--workflow", workflow, "--branch", branch,
      "--status", "in_progress", "--limit", "20", "--json", "databaseId,attempt,headSha,headBranch,event,createdAt"));
    for (const workflowRun of runs.reverse().filter(item => item.headBranch === branch &&
      ["push", "workflow_dispatch"].includes(item.event))) {
      try { await processRun(workflowRun); }
      catch (error) {
        // Child command errors can contain environment detail. Report only the program and exit status.
        console.error(`Retained QA retry for run ${workflowRun.databaseId}: ${error.code ?? error.name}`);
        await appendFile(path.join(state, "retry.log"), `${new Date().toISOString()} ${workflowRun.databaseId} ${error.cmd?.split(" ")[0] ?? error.message}\n`, { mode: 0o600 });
      }
    }
  } catch (error) { console.error(`Retained QA watch retry: ${error.code ?? error.name}`); }
  await delay(10_000);
}
