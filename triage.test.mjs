import assert from "node:assert/strict";
import { once } from "node:events";
import { performance } from "node:perf_hooks";
import { before, after, test } from "node:test";
import { server } from "./server.mjs";

let url;

before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = `http://127.0.0.1:${server.address().port}/api/triage`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

async function post(body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  return { status: response.status, body: await response.json() };
}

test("valid model output becomes a ready draft", async () => {
  assert.deepEqual(await post(JSON.stringify({ text: "Когда доставка?" })), {
    status: 200,
    body: {
      status: "ready",
      topic: "delivery",
      draft: "Спасибо за обращение. Уточним детали заявки.",
    },
  });
});

test("invalid input returns HTTP 400", async () => {
  for (const body of ["", "{", "null", "{}", '{"text":42}', '{"text":"   "}']) {
    assert.deepEqual(await post(body), {
      status: 400,
      body: { status: "invalid_input" },
    }, body);
  }
});

const reviewResponse = {
  status: 200,
  body: { status: "manual_review", topic: null, draft: null },
};

test("provider errors and invalid model output require manual review", async () => {
  for (const text of ["[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
    assert.deepEqual(await post(JSON.stringify({ text })), reviewResponse, text);
  }
});

test("slow provider requires manual review before the full provider delay", async () => {
  const start = performance.now();
  assert.deepEqual(await post('{"text":"[timeout]"}'), reviewResponse);
  const elapsed = Math.round(performance.now() - start);
  assert.ok(elapsed < 1_000, `Expected a timeout before the mock's 1200 ms delay, got ${elapsed} ms`);
});
