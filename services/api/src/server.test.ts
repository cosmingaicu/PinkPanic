import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import WebSocket from "ws";
import { createApp } from "./server";
import { config, loadConfig } from "./core/config";
import { RegisterModuleFn } from "./core/moduleContract";
import { registerExampleModule } from "./modules/_example/example.router";

const bearer = (role: keyof typeof config.tokens) => ({
  Authorization: `Bearer ${config.tokens[role]}`,
});

async function startTestServer(
  extraModules: RegisterModuleFn[] = [],
  dbPath = ":memory:"
) {
  const { server, db, eventBus } = createApp(
    [registerExampleModule, ...extraModules],
    { dbPath }
  );
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") {
    throw new Error("Could not determine test server port");
  }
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const wsUrl = `ws://127.0.0.1:${addr.port}/ws`;
  return { server, db, eventBus, baseUrl, wsUrl };
}

test("GET /health and GET /api/demo/state return initial state", async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = (await healthRes.json()) as { status: string };
    assert.equal(healthBody.status, "ok");

    const stateRes = await fetch(`${baseUrl}/api/demo/state`);
    assert.equal(stateRes.status, 200);
    const stateBody = (await stateRes.json()) as { routeVersion: number };
    assert.equal(stateBody.routeVersion, 1);
  } finally {
    server.close();
  }
});

test("POST /api/_example/ping publishes event and delivers over /ws", async () => {
  const { server, baseUrl, wsUrl } = await startTestServer();
  const ws = new WebSocket(wsUrl);

  await new Promise<void>((resolve, reject) => {
    ws.once("open", () => resolve());
    ws.once("error", reject);
  });

  const receivedMessages: unknown[] = [];
  ws.on("message", (data) => {
    receivedMessages.push(JSON.parse(data.toString()));
  });

  try {
    const res = await fetch(`${baseUrl}/api/_example/ping`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...bearer("operator"),
      },
      body: JSON.stringify({ note: "ws-check", simulated: true }),
    });

    assert.equal(res.status, 201);
    const body = (await res.json()) as {
      ok: boolean;
      event: { type: string; payload: { note: string } };
    };
    assert.equal(body.ok, true);
    assert.equal(body.event.type, "example.pinged");
    assert.equal(body.event.payload.note, "ws-check");

    await new Promise((r) => setTimeout(r, 100));
    assert.ok(receivedMessages.length >= 1, "Expected at least one WS message");
  } finally {
    ws.close();
    server.close();
  }
});

test("POST /api/demo/reset enforces roles", async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const forbiddenRes = await fetch(`${baseUrl}/api/demo/reset`, {
      method: "POST",
      headers: bearer("participant"),
    });
    assert.ok(
      forbiddenRes.status === 401 || forbiddenRes.status === 403,
      `Expected 401 or 403, got ${forbiddenRes.status}`
    );

    const allowedRes = await fetch(`${baseUrl}/api/demo/reset`, {
      method: "POST",
      headers: bearer("operator"),
    });
    assert.equal(allowedRes.status, 200);
    const body = (await allowedRes.json()) as {
      event: { type: string };
      state: { routeVersion: number };
    };
    assert.equal(body.event.type, "demo.reset");
    assert.equal(body.state.routeVersion, 1);
  } finally {
    server.close();
  }
});

test("updateState is visible in /api/demo/state and reset restores the seed", async () => {
  const { server, db, baseUrl } = await startTestServer();
  try {
    const avatars = db.collection("avatars");
    avatars.set("av-1", { nickname: "NOVA" });
    db.updateState({ routeVersion: 4, closedEdges: ["e4"] });

    const res = await fetch(`${baseUrl}/api/demo/state`);
    const body = (await res.json()) as {
      routeVersion: number;
      closedEdges: string[];
    };
    assert.equal(body.routeVersion, 4);
    assert.deepEqual(body.closedEdges, ["e4"]);

    db.resetDemoState();
    assert.equal(db.getState().routeVersion, 1);
    assert.deepEqual(db.getState().closedEdges, []);
    assert.deepEqual(avatars.list(), []);
  } finally {
    server.close();
  }
});

test("x-role header works only when explicitly enabled", async () => {
  const { server, baseUrl } = await startTestServer();
  const original = config.allowDevRoleHeader;
  const reset = () =>
    fetch(`${baseUrl}/api/demo/reset`, {
      method: "POST",
      headers: { "x-role": "operator" },
    });
  try {
    config.allowDevRoleHeader = false;
    assert.equal((await reset()).status, 401);
    config.allowDevRoleHeader = true;
    assert.equal((await reset()).status, 200);
  } finally {
    config.allowDevRoleHeader = original;
    server.close();
  }
});

test("production config requires own tokens and ignores the x-role flag", () => {
  assert.throws(() => loadConfig({ NODE_ENV: "production" }));
  assert.throws(() =>
    loadConfig({
      NODE_ENV: "production",
      DEMO_TOKEN_PARTICIPANT: "a",
      DEMO_TOKEN_OPERATOR: "dev-operator-token",
      DEMO_TOKEN_DIRECTOR: "c",
      DEMO_TOKEN_CREW: "d",
    })
  );
  const prod = loadConfig({
    NODE_ENV: "production",
    ALLOW_DEV_ROLE_HEADER: "true",
    DEMO_TOKEN_PARTICIPANT: "a",
    DEMO_TOKEN_OPERATOR: "b",
    DEMO_TOKEN_DIRECTOR: "c",
    DEMO_TOKEN_CREW: "d",
  });
  assert.equal(prod.allowDevRoleHeader, false);
});

test("malformed JSON returns 400", async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/api/_example/ping`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...bearer("operator") },
      body: "{oops",
    });
    assert.equal(res.status, 400);
  } finally {
    server.close();
  }
});

test("a rejected async handler returns 500 and the server keeps running", async () => {
  const { server, baseUrl } = await startTestServer([
    ({ router }) => {
      router.get("/api/_test/async-error", async () => {
        throw new Error("boom");
      });
    },
  ]);
  try {
    const res = await fetch(`${baseUrl}/api/_test/async-error`);
    assert.equal(res.status, 500);
    assert.equal((await fetch(`${baseUrl}/health`)).status, 200);
  } finally {
    server.close();
  }
});

test("CORS allows every listed origin and no others", async () => {
  const original = config.corsOrigin;
  config.corsOrigin = loadConfig({
    CORS_ORIGIN: "http://mobile.test, http://command.test/",
  }).corsOrigin;
  const { server, baseUrl } = await startTestServer();
  const allowedOrigin = async (origin: string) =>
    (await fetch(`${baseUrl}/health`, { headers: { Origin: origin } })).headers.get(
      "access-control-allow-origin"
    );
  try {
    assert.equal(await allowedOrigin("http://mobile.test"), "http://mobile.test");
    assert.equal(await allowedOrigin("http://command.test"), "http://command.test");
    assert.equal(await allowedOrigin("http://evil.test"), null);
  } finally {
    config.corsOrigin = original;
    server.close();
  }
});

test("state, collections and events survive a restart; reset does too", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "festivalos-"));
  const dbPath = path.join(dir, "nested", "test.db");
  const open = async () => {
    const started = await startTestServer([], dbPath);
    const stop = async () => {
      await new Promise((resolve) => started.server.close(resolve));
      started.db.close();
    };
    return { ...started, stop };
  };

  try {
    const first = await open();
    first.db.updateState({ routeVersion: 4, closedEdges: ["e4"] });
    first.db.collection("avatars").set("av-1", { nickname: "NOVA" });
    first.db.collection("avatars").set("av-2", { nickname: "ECHO" });
    assert.equal(first.db.collection("avatars").delete("av-2"), true);
    const event = first.eventBus.publish({ type: "x.test", payload: {} });
    first.eventBus.publish({ eventId: event.eventId, type: "x.test", payload: {} });
    await first.stop();

    const second = await open();
    const res = await fetch(`${second.baseUrl}/api/demo/state`);
    const state = (await res.json()) as ReturnType<typeof second.db.getState>;
    assert.equal(state.routeVersion, 4);
    assert.deepEqual(state.closedEdges, ["e4"]);
    assert.deepEqual(state.recentEvents, [event]);
    assert.deepEqual(second.db.collection("avatars").list(), [
      { nickname: "NOVA" },
    ]);
    second.db.resetDemoState();
    await second.stop();

    const third = await open();
    assert.equal(third.db.getState().routeVersion, 1);
    assert.deepEqual(third.db.getState().recentEvents, []);
    assert.deepEqual(third.db.collection("avatars").list(), []);
    await third.stop();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("only the latest 100 events are kept", async () => {
  const { server, db, eventBus } = await startTestServer();
  try {
    for (let i = 0; i < 130; i++) {
      eventBus.publish({ eventId: `evt-${i}`, type: "x.test", payload: {} });
    }
    const events = db.getState().recentEvents;
    assert.equal(events.length, 100);
    assert.equal(events[0].eventId, "evt-30");
    assert.equal(events[99].eventId, "evt-129");
  } finally {
    server.close();
  }
});
