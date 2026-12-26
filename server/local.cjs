'use strict';

// Local two-seat test arena. Optional diagnostics never relay gameplay.
const http = require('node:http');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { randomUUID } = require('node:crypto');
const telemetry = require('./telemetry.cjs');
const tunnelTest = require.main === module && process.argv.includes('--ssh-test');
const address = tunnelTest ? '127.0.0.1:18045' : '127.0.0.1:8045';
const seats = new Map();
let duel;
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css',
  png: 'image/png', svg: 'image/svg+xml', mp3: 'audio/mpeg', webmanifest: 'application/manifest+json' };

function notify(res, data) {
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function enter(res, logging) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
  if (seats.size === 2) {
    notify(res, { type: 'full' });
    return res.end();
  }
  const token = randomUUID();
  if (!seats.size) duel = randomUUID();
  if (logging) telemetry.register(token, duel, seats.size + 1);
  seats.set(token, res);
  notify(res, { type: 'seat', token, slot: seats.size - 1 });
  res.on('close', () => {
    if (!seats.delete(token)) return;
    telemetry.retire(token);
    for (const [key, other] of seats) {
      telemetry.retire(key);
      notify(other, { type: 'left' });
      other.end();
    }
    seats.clear();
  });
  if (seats.size === 2) notify(seats.values().next().value, { type: 'offer' });
}

const server = http.createServer(async (req, res) => {
  const fail = code => res.writeHead(code).end();
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'self'; base-uri 'none'");
  if (req.headers.host !== address) return fail(403);
  if (req.headers.origin && req.headers.origin !== `http://${address}`) return fail(403);
  if (req.url === '/api/telemetry') {
    if (tunnelTest) return fail(403);
    if (req.headers['sec-fetch-site'] !== 'same-origin' || req.method !== 'POST') return fail(403);
    return telemetry.record(req, res, server.logDirectory);
  }
  if (req.url === '/api/flight' || req.url === '/api/flight?log=1') {
    if (req.headers['sec-fetch-site'] !== 'same-origin') return fail(403);
    if (req.method === 'GET') return enter(res, !tunnelTest && req.url.endsWith('?log=1'));
    if (req.method !== 'POST') return fail(405);
    const sender = seats.get(req.headers['x-seat']);
    if (!sender || seats.size !== 2) return fail(409);
    // Exactly one complete ICE description per seat, no trickling.
    if (sender.sdpSubmitted) return fail(409);
    sender.sdpSubmitted = true;
    let body = '';
    req.setEncoding('utf8');
    try {
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 32768) return fail(413);
      }
    } catch { return fail(400); }
    if (!seats.has(req.headers['x-seat'])) return fail(409);
    for (const other of seats.values()) {
      if (other !== sender) notify(other, { type: 'sdp', body });
    }
    return res.writeHead(204).end();
  }
  const file = req.url === '/' ? '/index.html' : req.url;
  if (req.method !== 'GET' || !/^\/(index\.html|privacy\.html|three\.min\.js|sw\.js|wilhelm\.mp3|tire-screech\.mp3|manifest\.webmanifest|audio\/gear\/[\w-]+\.mp3|js\/[\w-]+\.js|css\/\w+\.css|icons\/[\w-]+\.(png|svg))$/.test(file)) return fail(404);
  try {
    const data = await readFile(join(__dirname, '..', file));
    res.writeHead(200, { 'Content-Type': types[file.split('.').pop()], 'Cache-Control': 'no-store' });
    res.end(data);
  } catch { fail(404); }
});

module.exports = server;
server.maxConnections = 32;
server.maxHeadersCount = 64;
server.headersTimeout = 10000;
server.requestTimeout = 15000;
server.logDirectory = join(__dirname, 'telemetry');
if (require.main === module) {
  if (tunnelTest) {
    process.umask(0o077);
    server.listen('/socket/flight.sock', () => console.log('Private test socket ready'));
  } else {
    server.listen(8045, '127.0.0.1', () => console.log(`Dogfight '44: http://${address}/`));
  }
}
