import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import WebSocket from "ws";
import { config as appConfig } from "../../core/config";
import { createApp } from "../../server";
import { CrewEngine, createSosModule } from ".";
import { loadSosConfig } from "./config";
import { FetchFn, distanceMeters } from "./geo";
import { buildSmsText } from "./sms";

const VICTIM = { lat: 44.4268, lng: 26.1025, accuracy: 8 };
const RESPONDER = { lat: 44.428, lng: 26.1025, accuracy: 5 };
const CREW = appConfig.tokens.crew;

/** Motor de echipaje fals, cu aceleași reguli (o misiune per SOS, echipaj ocupat = 409). */
function fakeCrew() {
  const missions = new Map<string, string>();
  const dispatched: unknown[] = [];
  const engine: CrewEngine = {
    teams: () => [
      { id: "med-1", label: "Medical 1", kind: "medical" },
      { id: "med-2", label: "Medical 2", kind: "medical" },
    ],
    nearestNode: () => "info",
    dispatch: (input) => {
      const current = missions.get(input.sosId);
      if (current) return { teamId: current };
      const teamId = input.teamId ?? "med-1";
      if ([...missions.values()].includes(teamId)) {
        throw Object.assign(new Error("echipaj ocupat"), { status: 409 });
      }
      missions.set(input.sosId, teamId);
      dispatched.push(input);
      return { teamId };
    },
    finish: (id) => {
      if (!missions.delete(id)) throw new Error("inexistentă");
    },
    reset: () => missions.clear(),
  };
  return { engine, missions, dispatched };
}

async function start({ smsOk = true, routeOk = true, dbPath = ":memory:", gpsWaitMs = 300 } = {}) {
  const sms: { auth: string; body: any }[] = [];
  const outside = (async (url: string, init: any) => {
    if (url.includes("/route/")) {
      if (!routeOk) throw new Error("offline");
      return Response.json({
        routes: [
          {
            distance: 160.4,
            duration: 123,
            geometry: { coordinates: [[26.1025, 44.428], [26.1025, 44.4268]] },
          },
        ],
      });
    }
    sms.push({ auth: init.headers.authorization, body: JSON.parse(init.body) });
    return new Response("{}", { status: smsOk ? 202 : 500 });
  }) as unknown as FetchFn;

  const crew = fakeCrew();
  const config = loadSosConfig({
    SOS_ALERT_PHONE: "+40 700 000 000",
    SMS_GATEWAY_URL: "http://phone.test:8080/message",
    SMS_GATEWAY_USER: "u",
    SMS_GATEWAY_PASSWORD: "p",
    PUBLIC_URL: "https://demo.test/",
  });
  const { server, db } = createApp(
    [createSosModule(config, crew.engine, { fetchFn: outside, gpsWaitMs })],
    { dbPath }
  );
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const { port } = server.address() as { port: number };
  const call = async (
    method: string,
    url: string,
    body?: unknown,
    headers: Record<string, string> = {}
  ) => {
    const res = await fetch(`http://127.0.0.1:${port}${url}`, {
      method,
      headers: { "content-type": "application/json", ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: (await res.json()) as any };
  };
  return {
    server,
    db,
    port,
    sms,
    crew,
    call,
    create: (n: number, extra = {}) =>
      call("POST", "/api/sos", {
        clientRequestId: `req-${n}`,
        category: "medical",
        location: { nodeId: "info", label: "Info Point" },
        contactOk: true,
        reporterId: `dev-${n}`,
        simulated: true,
        ...extra,
      }),
    patch: (id: string, body: unknown, token = CREW) =>
      call("PATCH", `/api/sos/${id}`, body, { authorization: `Bearer ${token}` }),
    ping: (body: unknown, token = CREW) =>
      call("POST", "/api/sos-crew/ping", body, { authorization: `Bearer ${token}` }),
    live: (id: string, n: number, body = {}) =>
      call("POST", `/api/sos/${id}/live`, body, { "x-sos-key": `req-${n}` }),
  };
}

async function until(check: () => unknown) {
  for (let i = 0; i < 200; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("condiția nu s-a îndeplinit");
}

test("flux complet: creare, preluare, sosire, rezolvat, cu evenimente pe /ws", async () => {
  const t = await start();
  const ws = new WebSocket(`ws://127.0.0.1:${t.port}/ws`);
  const events: any[] = [];
  ws.on("message", (m) => events.push(JSON.parse(m.toString())));
  await new Promise<void>((r) => ws.once("open", () => r()));
  try {
    const { status, body: sos } = await t.create(1);
    assert.equal(status, 201);
    assert.equal(sos.status, "new");
    assert.equal(sos.category, "medical");

    const ack = await t.patch(sos.id, { status: "acknowledged" });
    assert.equal(ack.body.status, "acknowledged");
    const taken = await t.patch(sos.id, { status: "assigned", teamId: "med-2" });
    assert.equal(taken.body.assignedTeam, "med-2");
    assert.deepEqual(t.crew.dispatched, [
      { sosId: sos.id, category: "medical", nodeId: "info", teamId: "med-2" },
    ]);
    const other = await t.patch(sos.id, { status: "assigned", teamId: "med-1" });
    assert.equal(other.status, 409);

    assert.equal((await t.patch(sos.id, { status: "on_scene", teamId: "med-2" })).status, 200);
    assert.equal(t.crew.missions.size, 1);
    assert.equal((await t.patch(sos.id, { status: "resolved", teamId: "med-2" })).status, 200);
    assert.equal(t.crew.missions.size, 0, "echipajul e din nou liber");
    assert.equal((await t.call("GET", `/api/sos/${sos.id}`)).body.status, "resolved");
    assert.equal((await t.patch(sos.id, { status: "assigned" })).status, 409);

    await until(() => events.some((e) => e.payload?.status === "resolved"));
    const mine = events.filter((e) => e.type.startsWith("sos."));
    assert.equal(mine[0].type, "sos.created");
    assert.ok(mine[0].eventId && mine[0].festivalId && mine[0].schemaVersion === 1);
    assert.equal(mine[0].payload.id, sos.id);
    assert.doesNotMatch(JSON.stringify(mine), /req-1|Info Point/, "fără loc sau cheie pe /ws");
  } finally {
    ws.terminate();
    t.server.close();
  }
});

test("idempotent: același clientRequestId sau header dă 409 cu același id", async () => {
  const t = await start();
  try {
    const first = await t.create(1);
    const again = await t.create(1);
    assert.equal(again.status, 409);
    assert.equal(again.body.id, first.body.id);

    const body = { category: "other", location: { x: 10, y: 10 }, reporterId: "dev-x" };
    const h = { "idempotency-key": "doar-header" };
    const a = await t.call("POST", "/api/sos", body, h);
    const b = await t.call("POST", "/api/sos", body, h);
    assert.deepEqual([a.status, b.status], [201, 409]);
    assert.equal(a.body.id, b.body.id);
    assert.equal((await t.call("POST", "/api/sos", body)).status, 400);
    assert.equal((await t.create(3, { location: {} })).status, 400);
  } finally {
    t.server.close();
  }
});

test("limite pe reporterId: un SOS activ și trei la 15 minute", async () => {
  const t = await start();
  try {
    const same = { reporterId: "dev-glumet" };
    for (let n = 1; n <= 3; n++) {
      const { status, body } = await t.create(n, same);
      assert.equal(status, 201);
      const blocked = await t.create(100 + n, same);
      assert.equal(blocked.status, 429);
      assert.equal(blocked.body.id, undefined);
      await t.patch(body.id, { status: "cancelled", by: "reporter" }, appConfig.tokens.participant);
    }
    const fourth = await t.create(4, same);
    assert.equal(fourth.status, 429);
    assert.match(fourth.body.error, /15 minute/);
    assert.equal((await t.create(5)).status, 201, "alt telefon nu e afectat");
  } finally {
    t.server.close();
  }
});

test("roluri: doar echipajul și operatorul preiau; GPS-ul cere cheia", async () => {
  const t = await start();
  try {
    const { body: sos } = await t.create(1);
    const { participant } = appConfig.tokens;
    assert.equal((await t.patch(sos.id, { status: "assigned" }, participant)).status, 403);
    assert.equal((await t.patch(sos.id, { status: "assigned" }, "gresit")).status, 401);
    assert.equal((await t.ping({ teamId: "med-1" }, participant)).status, 403);
    assert.equal((await t.ping({ teamId: "nu-exista" })).status, 404);
    assert.equal((await t.live(sos.id, 99)).status, 403);
    assert.equal((await t.call("GET", "/api/sos/inexistent")).status, 404);
  } finally {
    t.server.close();
  }
});

test("GPS real: SMS cu metri și link, rută vizibilă după preluare, ștearsă la final", async () => {
  const t = await start({ gpsWaitMs: 2000 });
  try {
    await t.ping({ teamId: "med-1", position: RESPONDER });
    const { body: sos } = await t.create(1);
    const before = await t.live(sos.id, 1, { position: VICTIM });
    assert.equal(before.body.responder, null, "echipajul nu e vizibil până nu preia");

    await until(() => t.sms.length === 1);
    assert.deepEqual(t.sms[0].body.phoneNumbers, ["+40700000000"]);
    assert.equal(t.sms[0].auth, `Basic ${Buffer.from("u:p").toString("base64")}`);
    const text: string = t.sms[0].body.textMessage.text;
    assert.match(text, /ALERTA TEST: urgenta medicala la 160 m/);
    assert.ok(text.includes(`https://demo.test/echipaj.html#sos=${sos.id}`));
    assert.match(text, /destination=44\.426800,26\.102500/);
    await until(async () => (await t.call("GET", `/api/sos/${sos.id}`)).body.note);

    const inbox = (await t.ping({ teamId: "med-1" })).body.sos;
    assert.equal(inbox[0].location.label, "Info Point");
    assert.equal(inbox[0].live.route.seconds, 123);

    await t.patch(sos.id, { status: "assigned", teamId: "med-1" });
    const seen = (await t.live(sos.id, 1)).body;
    assert.equal(seen.responder.lat, RESPONDER.lat);
    assert.equal(seen.route.meters, 160);
    assert.deepEqual((await t.ping({ teamId: "med-2" })).body.sos, []);

    await t.patch(sos.id, { status: "cancelled" });
    assert.equal((await t.live(sos.id, 1, { position: VICTIM })).body.victim, null);
    const dump = JSON.stringify([t.db.getState(), t.db.collection("sos").list()]);
    assert.doesNotMatch(dump, /44\.42/, "GPS-ul nu ajunge în baza de date");
  } finally {
    t.server.close();
  }
});

test("SMS eșuat, fără GPS sau rute: SOS-ul rămâne valabil", async () => {
  const t = await start({ smsOk: false, routeOk: false, gpsWaitMs: 50 });
  try {
    const { body: sos } = await t.create(1);
    await until(() => t.sms.length === 1);
    assert.match(t.sms[0].body.textMessage.text, /Fara GPS\. Loc ales: Info Point/);
    assert.equal((await t.call("GET", `/api/sos/${sos.id}`)).body.status, "new");

    await t.ping({ teamId: "med-1", position: RESPONDER });
    await t.live(sos.id, 1, { position: VICTIM });
    let route: any;
    await until(async () => {
      route = (await t.ping({ teamId: "med-1" })).body.sos[0].live.route;
      return route;
    });
    assert.equal(route.kind, "straight");
    assert.equal(route.meters, Math.round(distanceMeters(VICTIM, RESPONDER)));
  } finally {
    t.server.close();
  }
});

test("SOS-urile supraviețuiesc unui restart, cu misiunea refăcută", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sos-"));
  const dbPath = path.join(dir, "t.db");
  const first = await start({ dbPath });
  const { body: sos } = await first.create(1);
  await first.patch(sos.id, { status: "assigned", teamId: "med-2" });
  await new Promise((r) => first.server.close(r));
  await until(() => first.sms.length === 1); // SMS-ul pornit înainte de oprire
  first.db.close();

  const second = await start({ dbPath });
  try {
    const { body } = await second.call("GET", `/api/sos/${sos.id}`);
    assert.equal(body.status, "assigned");
    assert.equal(second.crew.missions.get(sos.id), "med-2");
    assert.equal((await second.create(1)).status, 409);
  } finally {
    await new Promise((r) => second.server.close(r));
    second.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("112 e refuzat ca număr de SMS; textul rămâne fără diacritice", () => {
  assert.throws(() => loadSosConfig({ SOS_ALERT_PHONE: "112" }), /prefix/);
  const text = buildSmsText({
    category: "other", meters: null, position: null, placeLabel: "Scenă", liveUrl: null,
  });
  assert.equal(text, "ALERTA TEST: cerere de ajutor.\nFara GPS. Loc ales: Scena.");
});
