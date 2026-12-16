import app from "./app";
import { logger } from "./lib/logger";
import { secret, transaction } from "./lib/store";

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

secret();
transaction(async()=>true).then(()=>app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
})).catch(()=>{
  logger.fatal("Secure database configuration could not be verified. Server not started.");
  process.exit(1);
});
