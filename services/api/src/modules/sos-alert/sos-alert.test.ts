import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../../server";
import { loadSosAlertConfig } from "./config";
import { createSosAlertModule } from ".";
import { FetchFn, distanceMeters } from "./geo";
import { buildSmsText } from "./sms";

const VICTIM = { lat: 44.4268, lng: 26.1025, accuracy: 8 };
const RESPONDER = { lat: 44.428, lng: 26.1025, accuracy: 5 };

async function start({ smsOk = true, routeOk = true } = {}) {
  const sms: { url: string; auth: string; body: any }[] = [];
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
    sms.push({ url, auth: init.headers.authorization, body: JSON.parse(init.body) });
    return new Response("{}", { status: smsOk ? 202 : 500 });
  }) as unknown as FetchFn;

  const config = loadSosAlertConfig({
    SOS_ALERT_PHONE: "+40 700 000 000",
    SMS_GATEWAY_URL: "http://phone.test:8080/message",
    SMS_GATEWAY_USER: "u",
    SMS_GATEWAY_PASSWORD: "p",
    PUBLIC_URL: "https://demo.test/",
    RESPONDER_CODE: "cod-test",
  });
  const { server } = createApp([createSosAlertModule(config, outside)], {
    dbPath: ":memory:",
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const { port } = server.address() as { port: number };
  const call = async (method: string, path: string, body?: unknown, key = "") => {
    const res = await fetch(`http://127.0.0.1:${port}/api/sos-alerts${path}`, {
      method,
      headers: { "content-type": "application/json", "x-sos-key": key },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: (await res.json()) as any };
  };
  const create = (n = 1, extra = {}) =>
    call("POST", "", {
      clientRequestId: `request-${n}`,
      category: "medical",
      position: VICTIM,
      ...extra,
    });
  const settle = async (id: string, key: string) => {
    for (let i = 0; i < 100; i++) {
      const { body } = await call("GET", `/${id}`, undefined, key);
      if (body.sms !== "pending") return body;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error("SMS a rămas pending");
  };
  return { server, sms, call, create, settle };
}

test("flux complet: SMS cu metri, rută, sosire, rezolvat", async () => {
  const t = await start();
  try {
    const ready = await t.call("POST", "/standby", { code: "cod-test", position: RESPONDER });
    assert.equal(ready.body.alert, null);

    const { status, body: victim } = await t.create();
    assert.equal(status, 201);
    const first = await t.settle(victim.id, victim.key);
    assert.equal(first.sms, "sent");
    assert.equal(first.responder, null, "poziția salvatorului e ascunsă până pornește");
    assert.equal(first.route, null);

    assert.equal(t.sms.length, 1);
    assert.deepEqual(t.sms[0].body.phoneNumbers, ["+40700000000"]);
    assert.equal(t.sms[0].auth, `Basic ${Buffer.from("u:p").toString("base64")}`);
    const text: string = t.sms[0].body.textMessage.text;
    assert.match(text, /ALERTA TEST: urgenta medicala la 160 m/);
    assert.match(text, /destination=44\.426800,26\.102500/);
    const link = text.match(/https:\/\/demo\.test\/salvator\.html#id=(\w+)&k=(\S+)/)!;
    const [, id, key] = link;
    assert.equal(id, victim.id);
    assert.notEqual(key, victim.key);

    const go = (status: string, k: string) => t.call("POST", `/${id}/status`, { status }, k);
    assert.equal((await go("accepted", victim.key)).status, 403);
    assert.equal((await go("accepted", key)).body.status, "accepted");
    const seen = (await t.call("GET", `/${id}`, undefined, victim.key)).body;
    assert.equal(seen.responder.lat, RESPONDER.lat);
    assert.equal(seen.route.meters, 160);
    assert.equal(seen.route.seconds, 123);

    assert.equal((await go("arrived", key)).body.status, "arrived");
    const done = (await go("resolved", key)).body;
    assert.equal(done.status, "resolved");
    assert.equal(done.victim, null, "poziția dispare după închidere");
    assert.equal((await go("cancelled", victim.key)).status, 409);
  } finally {
    t.server.close();
  }
});

test("retrimiterea aceleiași cereri nu dublează SMS-ul; cel mult 5 SMS-uri", async () => {
  const t = await start();
  try {
    const a = await t.create(1);
    const b = await t.create(1);
    assert.equal(a.body.id, b.body.id);
    let last;
    for (let n = 2; n <= 6; n++) {
      last = (await t.create(n)).body;
      last = await t.settle(last.id, last.key);
    }
    assert.equal(last.sms, "limited");
    assert.equal(t.sms.length, 5);
  } finally {
    t.server.close();
  }
});

test("fără cheie sau cod corect nu se vede nimic; date invalide = 400", async () => {
  const t = await start();
  try {
    const { body } = await t.create();
    assert.equal((await t.call("GET", `/${body.id}`, undefined, "gresit")).status, 404);
    assert.equal((await t.call("POST", "/standby", { code: "gresit" })).status, 403);
    assert.equal((await t.create(2, { position: { lat: 200, lng: 0 } })).status, 400);
  } finally {
    t.server.close();
  }
});

test("SMS eșuat și rute indisponibile: alerta rămâne, starea e spusă cinstit", async () => {
  const t = await start({ smsOk: false, routeOk: false });
  try {
    await t.call("POST", "/standby", { code: "cod-test", position: RESPONDER });
    const { body } = await t.create();
    assert.equal((await t.settle(body.id, body.key)).sms, "failed");
    const { alert } = (await t.call("POST", "/standby", { code: "cod-test" })).body;
    assert.equal(alert.id, body.id);
    const view = (await t.call("GET", `/${alert.id}`, undefined, alert.key)).body;
    assert.equal(view.route.kind, "straight");
    assert.equal(view.route.meters, Math.round(distanceMeters(VICTIM, RESPONDER)));
  } finally {
    t.server.close();
  }
});

test("SMS fără GPS folosește locul ales; 112 e refuzat ca număr", () => {
  const text = buildSmsText({
    category: "other", meters: null, position: null, placeLabel: "Scenă", liveUrl: null,
  });
  assert.equal(text, "ALERTA TEST: cerere de ajutor.\nFara GPS. Loc ales: Scena.");
  assert.throws(() => loadSosAlertConfig({ SOS_ALERT_PHONE: "112" }), /prefix/);
});
