import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

const baseUrl = process.env.WORKSTREAM_QA_URL;
const revision = process.env.GITHUB_SHA;
const token = process.env.WORKSTREAM_QA_SMOKE_TOKEN;
assert(baseUrl && revision && token, "Provide the QA URL, revision and smoke token.");

async function request(path, options) {
  const response = await fetch(new URL(path, baseUrl), options);
  assert(response.ok, `${path} returned HTTP ${response.status}.`);
  return response;
}

for (let failed = 0; ; failed++) {
  try {
    await request("/workstream-qa-revision.json");
    break;
  } catch (error) {
    if (failed === 59) throw error;
    await delay(500);
  }
}

const deployed = await (await request("/workstream-qa-revision.json")).json();
assert.equal(deployed.revision, revision);
assert.match(await (await request("/")).text(), /papier/i);
assert.equal((await (await request("/api/openapi")).json()).info.title, "Papier Notes API");

const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
const title = `QA revision ${revision}`;
const created = await request("/api/notes", { method: "POST", headers, body: JSON.stringify({ title, body: "Deployment smoke", color: "coral" }) });
assert.equal(created.status, 201);
const note = await created.json();
const notes = await (await request("/api/notes", { headers })).json();
assert(notes.items.some((item) => item.id === note.id && item.title === title), "The deployed API must persist a note.");

console.log(JSON.stringify({
  repository: process.env.GITHUB_REPOSITORY,
  revision,
  runId: process.env.GITHUB_RUN_ID,
  attempt: Number(process.env.GITHUB_RUN_ATTEMPT),
  buildAttempt: deployed.attempt,
  archiveSha256: process.env.WORKSTREAM_QA_ARCHIVE_HASH,
  verifiedAt: new Date().toISOString(),
  checks: ["exact deployed revision", "Papier web page", "OpenAPI response", "authenticated PostgreSQL note read/write"],
}, null, 2));
