import { createServer as createTcpServer } from 'node:net';
import { createServer as createHttpServer } from 'node:http';
import { randomUUID } from 'node:crypto';

const MAX_MAIL_BYTES = 65_536;
const TTL = 10 * 60_000;

// Preview our UTF-8 plain-text SMTP messages; never interpret mail as HTML.
export function previewPlainText(raw) {
  const split = raw.indexOf('\n\n');
  if (split < 0) return raw;
  const headers = raw.slice(0, split).replace(/\n[ \t]+/g, ' ');
  if (!/^content-type:\s*text\/plain(?:;|$)/im.test(headers)) return raw;
  const body = raw.slice(split + 2);
  if (/^content-transfer-encoding:\s*base64\s*$/im.test(headers)) return Buffer.from(body.replace(/\s/g, ''), 'base64').toString('utf8');
  if (/^content-transfer-encoding:\s*quoted-printable\s*$/im.test(headers)) {
    const decoded = body.replace(/=\n/g, '').replace(/=([\da-f]{2})/gi, (_match, hex) => String.fromCharCode(parseInt(hex, 16)));
    return Buffer.from(decoded, 'latin1').toString('utf8');
  }
  return body;
}

export async function startMailInbox({ smtpPort = 1025, webPort = 8025 } = {}) {
  let messages = [];
  const current = () => { messages = messages.filter(message => Date.now() - message.receivedAt < TTL); return messages; };
  const sockets = new Set();
  const smtp = createTcpServer(socket => {
    sockets.add(socket);
    socket.setTimeout(30_000, () => socket.destroy());
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => socket.destroy());
    let buffer = '';
    let data = false;
    let lines = [];
    let size = 0;
    let recipient = '';
    socket.write('220 Financier local development inbox\r\n');
    socket.on('data', chunk => {
      buffer += chunk.toString('utf8');
      if (Buffer.byteLength(buffer) + size > MAX_MAIL_BYTES) { socket.end('552 Message too large\r\n'); return; }
      let boundary;
      while ((boundary = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        if (data) {
          if (line === '.') {
            current();
            const raw = lines.join('\n');
            messages = [{ id: randomUUID(), recipient, receivedAt: Date.now(), raw, text: previewPlainText(raw) }, ...messages].slice(0, 100);
            data = false; lines = []; size = 0; recipient = '';
            socket.write('250 Message received in local inbox\r\n');
          } else { lines.push(line.startsWith('..') ? line.slice(1) : line); size += Buffer.byteLength(line) + 2; }
          continue;
        }
        const command = line.split(' ')[0]?.toUpperCase();
        if (command === 'EHLO') socket.write(`250-Financier local inbox\r\n250 SIZE ${MAX_MAIL_BYTES}\r\n`);
        else if (command === 'HELO' || command === 'NOOP' || command === 'MAIL') socket.write('250 OK\r\n');
        else if (command === 'RSET') { recipient = ''; data = false; lines = []; size = 0; socket.write('250 OK\r\n'); }
        else if (command === 'RCPT') { recipient = line.slice(5).replace(/^TO:\s*/i, '').slice(0, 300); socket.write('250 OK\r\n'); }
        else if (command === 'DATA' && recipient) { data = true; socket.write('354 End with <CRLF>.<CRLF>\r\n'); }
        else if (command === 'QUIT') socket.end('221 Bye\r\n');
        else socket.write('502 Command unavailable in local inbox\r\n');
      }
    });
  });
  const web = createHttpServer((request, response) => {
    const host = `127.0.0.1:${web.address()?.port}`;
    const origin = request.headers.origin;
    if (request.headers.host !== host || (origin && origin !== `http://${host}`)) { response.writeHead(403).end(); return; }
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'");
    if (request.method !== 'GET') { response.writeHead(405).end(); return; }
    if (request.url === '/api/messages') { response.setHeader('Content-Type', 'application/json'); response.end(JSON.stringify(current())); return; }
    if (request.url === '/inbox.js') { response.setHeader('Content-Type', 'application/javascript'); response.end(inboxScript); return; }
    if (request.url === '/inbox.css') { response.setHeader('Content-Type', 'text/css'); response.end(inboxCss); return; }
    if (request.url !== '/') { response.writeHead(404).end(); return; }
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    response.end(inboxHtml);
  });
  const listen = (server, port) => new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  try { await listen(smtp, smtpPort); await listen(web, webPort); }
  catch (error) { sockets.forEach(socket => socket.destroy()); smtp.close(); web.close(); throw error; }
  return {
    smtpPort: smtp.address().port,
    webPort: web.address().port,
    async close() {
      sockets.forEach(socket => socket.destroy());
      await Promise.all([smtp, web].map(server => new Promise(resolve => server.close(resolve))));
      messages = [];
    },
  };
}

const inboxHtml = `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Financier · Hộp thư local</title><link rel="stylesheet" href="/inbox.css"><main><p class="brand">financier / LOCAL</p><h1>Hộp thư thử nghiệm</h1><p>Email OTP, thông báo đăng nhập và cảnh báo vượt ngân sách xuất hiện ở đây, không gửi ra Internet.</p><p>Email chỉ được giữ trong bộ nhớ tối đa 10 phút. Khi đóng bộ chạy local, hộp thư được xóa; dữ liệu tài chính vẫn ở PostgreSQL.</p><div id="status">Đang kết nối…</div><section id="messages"></section><p>API: <a href="http://127.0.0.1:3000/health">127.0.0.1:3000/health</a> · Giữ cửa sổ START-LOCAL đang chạy khi dùng app.</p></main><script src="/inbox.js"></script></html>`;
const inboxScript = `async function refresh(){try{const response=await fetch('/api/messages');if(!response.ok)throw Error();const messages=await response.json();document.getElementById('status').textContent=messages.length?messages.length+' email gần nhất':'Chưa có email. Hãy đăng ký hoặc yêu cầu đặt lại mật khẩu trong app.';const list=document.getElementById('messages');list.replaceChildren();for(const message of messages){const card=document.createElement('article');const heading=document.createElement('h2');heading.textContent=message.recipient;const time=document.createElement('p');time.textContent=new Date(message.receivedAt).toLocaleTimeString();const body=document.createElement('pre');body.textContent=message.text ?? message.raw;card.append(heading,time,body);list.append(card)}}catch{document.getElementById('status').textContent='Mất kết nối. Kiểm tra cửa sổ chạy local.'}}refresh();setInterval(refresh,2000);`;
const inboxCss = `:root{font:16px/1.6 system-ui;color:#163a2f;background:#f3f7f5}main{max-width:900px;margin:50px auto;padding:0 24px}.brand{font-weight:800;letter-spacing:.15em;color:#087f64}h1{font-size:36px;line-height:1.2}article{background:white;border:1px solid #d4e4dc;border-radius:18px;padding:20px;margin:20px 0}h2{font-size:18px}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f3f7f5;padding:16px;border-radius:10px}#status{padding:16px;background:#dff3e9;border-radius:12px}a{color:#087f64}`;
