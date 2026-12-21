'use strict';

// Loopback-only test fixture. No event storage, address logging or public lobby.
const { WebSocketServer, WebSocket } = require('ws');
const { verifyEvent } = require('nostr-tools/pure');
const origin = 'http://127.0.0.1:8045';
const kind = 24446;
function relay(port = 0) {
  const server = new WebSocketServer({
    host: '127.0.0.1', port, maxPayload: 16384,
    verifyClient: info => info.origin === origin
  });
  server.on('connection', socket => {
    socket.on('error', () => socket.terminate());
    socket.on('message', raw => {
      try {
        const [op, a, b] = JSON.parse(raw);
        if (op === 'REQ' && a === 'flight' && b.kinds?.[0] === kind &&
            /^[a-f0-9]{64}$/.test(b['#p']?.[0])) {
          socket.target = b['#p'][0];
          socket.send(JSON.stringify(['EOSE', a]));
          return;
        }
        if (op !== 'EVENT' || !socket.target || a.pubkey !== socket.target ||
            a.kind !== kind || a.tags[0][0] !== 'p' || !verifyEvent(a)) return socket.close(1008);
        for (const other of server.clients) {
          if (other.readyState !== WebSocket.OPEN || other.target !== a.tags[0][1]) continue;
          if (other.bufferedAmount > 65536) other.terminate();
          else other.send(JSON.stringify(['EVENT', 'flight', a]));
        }
        socket.send(JSON.stringify(['OK', a.id, true, '']));
      } catch { socket.close(1008); }
    });
  });
  return server;
}
module.exports = relay;
if (require.main === module) {
  relay(8046).on('listening', () => console.log('Test relay: ws://127.0.0.1:8046'));
}
