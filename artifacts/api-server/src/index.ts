import http from "node:http";
import app from "./app";
import { logger } from "./lib/logger";
import { attachWebSocketServer } from "./lib/ws";
import { seedDatabaseIfEmpty } from "./lib/seed";
import { startSettlementWorker } from "./lib/settlement";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const server = http.createServer(app);
attachWebSocketServer(server);

async function bootstrap() {
  try {
    await seedDatabaseIfEmpty();
  } catch (err) {
    logger.error({ err }, "Failed during initial database seed");
  }

  startSettlementWorker();

  server.listen(port, () => {
    logger.info({ port }, "BidPulse API & WebSocket server listening");
  });
}

void bootstrap();
