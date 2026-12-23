'use strict';

const http = require('node:http');

const SERVICE_NAME = 'jenkins-cicd-pipeline';
const VERSION = '1.0.0';

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

/**
 * Create the HTTP server without starting it, so tests can listen on an
 * ephemeral port. Zero dependencies: only node:http from the standard library.
 *
 * Routes:
 *   GET /              -> service info
 *   GET /health        -> health check (used by Docker HEALTHCHECK / smoke test)
 *   GET /api/greet     -> { "message": "Hello, world!" }
 *   GET /api/greet?name=Ganesh -> { "message": "Hello, Ganesh!" }
 *   anything else      -> 404 JSON
 */
function createServer() {
  return http.createServer((req, res) => {
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      sendJson(res, 400, { error: 'bad request' });
      return;
    }

    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' });
      return;
    }

    switch (url.pathname) {
      case '/':
        sendJson(res, 200, { service: SERVICE_NAME, version: VERSION, status: 'ok' });
        break;
      case '/health':
        sendJson(res, 200, { status: 'ok', service: SERVICE_NAME, version: VERSION });
        break;
      case '/api/greet': {
        const name = (url.searchParams.get('name') || 'world').trim() || 'world';
        sendJson(res, 200, { message: `Hello, ${name}!` });
        break;
      }
      default:
        sendJson(res, 404, { error: 'not found', path: url.pathname });
    }
  });
}

module.exports = { createServer, SERVICE_NAME, VERSION };
