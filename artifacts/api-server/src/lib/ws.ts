import type { Server as HttpServer } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { logger } from "./logger";

interface ClientSubscription {
  auctionIds: Set<number>;
  marketplace: boolean;
}

const clients = new Map<WebSocket, ClientSubscription>();
let wss: WebSocketServer | null = null;

export function attachWebSocketServer(server: HttpServer): void {
  if (wss) return;
  wss = new WebSocketServer({ server, path: "/api/ws" });

  wss.on("connection", (ws) => {
    clients.set(ws, { auctionIds: new Set(), marketplace: true });
    ws.send(
      JSON.stringify({
        type: "server_time",
        serverTime: new Date().toISOString(),
      }),
    );

    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          auctionId?: number;
        };
        const sub = clients.get(ws);
        if (!sub) return;
        if (msg.type === "subscribe" && typeof msg.auctionId === "number") {
          sub.auctionIds.add(msg.auctionId);
        } else if (
          msg.type === "unsubscribe" &&
          typeof msg.auctionId === "number"
        ) {
          sub.auctionIds.delete(msg.auctionId);
        } else if (msg.type === "subscribe_marketplace") {
          sub.marketplace = true;
        } else if (msg.type === "ping") {
          ws.send(
            JSON.stringify({
              type: "server_time",
              serverTime: new Date().toISOString(),
            }),
          );
        }
      } catch {
        // ignore malformed frames
      }
    });

    ws.on("close", () => {
      clients.delete(ws);
    });
  });

  logger.info("WebSocket server attached at /api/ws");
}

export function broadcastAuctionEvent(
  auctionId: number,
  payload: Record<string, unknown>,
): void {
  const data = JSON.stringify(payload);
  for (const [ws, sub] of clients.entries()) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    if (sub.auctionIds.has(auctionId) || sub.marketplace) {
      ws.send(data);
    }
  }
}
