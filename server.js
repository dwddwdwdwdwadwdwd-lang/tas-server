// TAS multiplayer server: passes messages between players, so nobody sees anyone's IP.
const http = require('http');
const { WebSocketServer } = require('ws');
const rooms = new Map();
const web = http.createServer((q, r) => r.end('TAS server is running'));
const wss = new WebSocketServer({ server: web, maxPayload: 4e6 });
const send = (s, m) => { if (s.readyState === 1) s.send(JSON.stringify(m)); };
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => { let c; do c = Array.from({ length: 6 }, () => LETTERS[require('crypto').randomInt(32)]).join(''); while (rooms.has(c)); return c; };

wss.on('connection', (s) => {
  let room = null, code = null, id = 0;
  s.on('error', () => {});
  s.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (!room) {
      if (m.type === 'host') {
        code = newCode();
        room = { host: s, peers: new Map(), next: 1, max: Math.max(2, Math.min(16, m.max | 0 || 16)) };
        rooms.set(code, room);
        send(s, { type: 'status', text: 'Hosting. Invite code:\n' + code, code });
      } else if (m.type === 'join') {
        const r = rooms.get(String(m.code).toUpperCase());
        if (!r || r.peers.size >= r.max - 1) { send(s, { type: 'status', text: r ? 'That game is full.' : 'No game with that code.', gone: true }); return s.close(); }
        room = r; id = r.next++; r.peers.set(id, s);
        send(s, { type: 'status', text: 'Connected.' });
        send(r.host, { type: 'joined' });
      }
      return;
    }
    if (m.type !== 'send' || !m.data) return;
    const d = m.data;
    if (s !== room.host) {
      if (d.type !== 'player') return;               // only the host sends the map
      d.id = id;
      send(room.host, d);
    }
    for (const [k, o] of room.peers) if (k !== id) send(o, d);
  });
  s.on('close', () => {
    if (!room) return;
    if (s === room.host) {
      rooms.delete(code);
      for (const o of room.peers.values()) { send(o, { type: 'status', text: 'The host left.', gone: true }); o.close(); }
    } else if (room.peers.delete(id)) for (const o of [room.host, ...room.peers.values()]) send(o, { type: 'left', id });
  });
});
web.listen(process.env.PORT || 10000);
