import assert from 'node:assert/strict';
import { test } from 'node:test';
import nodemailer from 'nodemailer';
import { request } from 'node:http';

test('local inbox previews UTF-8 plain text without interpreting HTML', async () => {
  const { previewPlainText } = await import(new URL('../../scripts/local/mail-inbox.mjs', import.meta.url).href);
  const text = 'Ngân sách đã vượt hạn mức';
  assert.equal(previewPlainText(`Content-Type: text/plain; charset=utf-8\nContent-Transfer-Encoding: base64\n\n${Buffer.from(text).toString('base64')}`), text);
  const encoded = [...Buffer.from(text)].map(byte => `=${byte.toString(16).padStart(2, '0')}`).join('');
  assert.equal(previewPlainText(`Content-Type: text/plain; charset=utf-8\nContent-Transfer-Encoding: quoted-printable\n\n${encoded.slice(0, 12)}=\n${encoded.slice(12)}`), text);
  const html = 'Content-Type: text/html\n\n<script>alert(1)</script>';
  assert.equal(previewPlainText(html), html);
});

test('local SMTP captures real Nodemailer delivery; inbox rejects foreign hosts', async () => {
  // Development tool is outside src; imported at runtime without changing production compilation.
  const modulePath = new URL('../../scripts/local/mail-inbox.mjs', import.meta.url).href;
  const { startMailInbox } = await import(modulePath);
  const inbox = await startMailInbox({ smtpPort: 0, webPort: 0 });
  try {
    const mail = nodemailer.createTransport({ host: '127.0.0.1', port: inbox.smtpPort, secure: false });
    await mail.sendMail({ from: 'financier@example.com', to: 'student@example.com', subject: 'Financier OTP', text: 'Your registration OTP is 123456.' });
    const response = await fetch(`http://127.0.0.1:${inbox.webPort}/api/messages`);
    const messages = await response.json() as { raw: string; recipient: string }[];
    assert.equal(messages.length, 1);
    assert.match(messages[0]?.raw ?? '', /123456/);
    assert.match(messages[0]?.recipient ?? '', /student@example.com/);
    const blocked = await new Promise<number | undefined>((resolve, reject) => {
      const call = request({ host: '127.0.0.1', port: inbox.webPort, path: '/api/messages', headers: { Host: 'foreign.example' } }, response => { response.resume(); resolve(response.statusCode); });
      call.on('error', reject);
      call.end();
    });
    assert.equal(blocked, 403);
    const foreignOrigin = await fetch(`http://127.0.0.1:${inbox.webPort}/api/messages`, { headers: { Origin: 'https://foreign.example' } });
    assert.equal(foreignOrigin.status, 403);
  } finally { await inbox.close(); }
});
