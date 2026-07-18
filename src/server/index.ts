import { createServer } from "node:http";
import { createApplication } from "./app.js";

const port = Number(process.env.PORT ?? 3000);
const application = createApplication();
const server = createServer(application.app);
let shuttingDown = false;

server.listen(port, "0.0.0.0", () => {
  console.log(`Server is listening on http://0.0.0.0:${port}`);
});

async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, draining queues`);

  const forceExit = setTimeout(() => process.exit(1), 15_000);
  forceExit.unref();

  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
  await application.drain();
  clearTimeout(forceExit);
  process.exit(0);
}

process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));
