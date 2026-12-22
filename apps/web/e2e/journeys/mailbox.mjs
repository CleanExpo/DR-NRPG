// Stand-in for the two outside services the app calls (UNI-4253). Nothing leaves this machine.
//   POST /api/send            the email provider: keeps each email. An address holding "mail-down" is refused.
//   POST /siteverify          the security check: a token holding "refused" fails, and so does one used before.
//   GET  /__mail?to=<address> the emails sent to one address
import http from 'node:http';

const mail = [];
const usedTokens = new Set();
http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const send = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (url.pathname === '/__health') return send(200, { ok: true });
    if (url.pathname === '/__mail') {
      return send(
        200,
        mail.filter((m) => m.to.includes(url.searchParams.get('to'))),
      );
    }
    if (req.method !== 'POST') return send(404, { message: 'not found' });
    let raw = '';
    for await (const chunk of req) raw += chunk;
    if (url.pathname === '/siteverify') {
      const token = new URLSearchParams(raw).get('response') ?? 'refused';
      const refused = token.includes('refused') || usedTokens.has(token);
      usedTokens.add(token);
      return send(200, { success: !refused, challenge_ts: new Date().toISOString() });
    }
    if (url.pathname !== '/api/send') return send(404, { message: 'not found' });
    const email = JSON.parse(raw);
    const to = email.to.map((t) => t.email);
    if (to.some((t) => t.includes('mail-down'))) {
      return send(500, { success: false, errors: ['stand-in outage'] });
    }
    mail.push({ to, subject: email.subject, html: email.html });
    return send(200, { success: true, message_ids: [`mail-${mail.length}`] });
  })
  .listen(Number(process.env.JOURNEYS_MAILBOX_PORT), '127.0.0.1');
