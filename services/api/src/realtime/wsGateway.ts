import { Server as HttpServer } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { SharedEventBus } from "./eventBus";
import { SharedDb } from "../db/store";

export function attachWsGateway(
  server: HttpServer,
  eventBus: SharedEventBus,
  db: SharedDb
): WebSocketServer {
  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", (socket: WebSocket) => {
    socket.send(
      JSON.stringify({
        type: "connection.ready",
        occurredAt: new Date().toISOString(),
        payload: {
          hint: "Fetch GET /api/demo/state on reconnect before applying new events",
          routeVersion: db.getState().routeVersion,
        },
      })
    );

    socket.on("message", (raw) => {
      try {
        const parsed = JSON.parse(raw.toString());
        if (parsed?.type === "ping") {
          socket.send(
            JSON.stringify({
              type: "pong",
              occurredAt: new Date().toISOString(),
            })
          );
        }
      } catch {
        // Ignoră mesajele invalide fără a închide socketul
      }
    });
  });

  eventBus.on("festival.event", (event) => {
    db.appendEvent(event);
    const serialized = JSON.stringify(event);

    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    });
  });

  return wss;
}
