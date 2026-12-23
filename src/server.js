'use strict';

const { createServer } = require('./app');

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '0.0.0.0';

const server = createServer();

server.listen(port, host, () => {
  console.log(`jenkins-cicd-pipeline listening on http://${host}:${port}`);
});

// Graceful shutdown so `docker stop` / Jenkins smoke-test cleanup is clean.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    console.log(`Received ${signal}, shutting down...`);
    server.close(() => process.exit(0));
    // Do not hang forever if a connection stays open.
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
