import { createServer, type RequestListener, type Server } from 'node:http';
import { createServer as createSecureServer } from 'node:https';

/** Invented values that must never leave the page. */
export const SECRETS = {
  username: 'kim.sample',
  password: 'correct-horse-battery',
  sessionCookie: 'sid-9f8e7d6c5b4a',
  storageToken: 'local-token-1a2b3c4d',
  apiKey: ['sk', 'live', '4eC39HqLyjWDarjtT1zdp7dc'].join('_'),
  card: '4242 4242 4242 4242',
  email: 'kim@example.com',
  queryToken: 'q-5f4e3d2c1b',
  pausedText: 'typed-while-paused',
  otherTabText: 'typed-in-another-tab',
  otherSiteText: 'typed-on-another-site',
};

const layout = (title: string, body: string) => `<!doctype html><html lang="en">
<meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>
<style>
  body { margin: 0; font: 16px/1.5 system-ui; color: #1d2733; background: #f6f8fa }
  header { background: #2d3350; color: #fff; padding: 14px 32px; font-weight: 600 }
  header a { color: #fff; margin-left: 20px; font-weight: 400 }
  main { max-width: 640px; margin: 36px auto; background: #fff; padding: 28px 32px; border-radius: 8px }
  label { display: block; margin: 14px 0 4px } input[type=text], input[type=password], select { font: inherit; padding: 8px; width: 100%; box-sizing: border-box }
  button { font: inherit; padding: 9px 18px; margin-top: 18px } table { width: 100%; border-collapse: collapse }
  th, td { text-align: left; padding: 10px 0; border-bottom: 1px solid #dde3ea }
</style>
<header>Harbour Supply (sample shop)<a href="/orders">Orders</a><a href="/account">Account</a></header>
<main>${body}</main>
<script>document.cookie = 'sid=${SECRETS.sessionCookie}'; localStorage.setItem('token', '${SECRETS.storageToken}')</script>`;

const ORDERS: Record<string, { status: string; date: string }> = {
  'A-1042': { status: 'In transit', date: '29 December 2026' },
  'B-2077': { status: 'Delivered', date: '18 December 2026' },
};

const PAGES: Record<string, () => string> = {
  '/orders': () =>
    layout(
      'Orders',
      `<h1>Find an order</h1>
      <section aria-label="Order search"><form action="/order">
        <label for="number">Order number</label><input type="text" id="number" name="number">
        <label for="region">Region</label>
        <select id="region" name="region"><option>Europe</option><option>Americas</option></select>
        <p><label><input type="checkbox" name="archived"> Include archived orders</label></p>
        <input type="hidden" name="csrf" value="${SECRETS.queryToken}">
        <button>Find order</button>
      </form></section>`,
    ),
  '/account': () =>
    layout(
      'Account',
      `<h1>Account</h1>
      <label for="contact">Contact</label><input type="text" id="contact">
      <label for="card">Card number</label><input type="text" id="card">
      <label for="note">Delivery note</label><input type="text" id="note">
      <p>Key: <b id="key">${SECRETS.apiKey}</b></p>
      <button id="open" onclick="document.querySelector('dialog').show()">Change password</button>
      <button id="spa" onclick="history.pushState({}, '', '/account/preferences?token=${SECRETS.queryToken}')">Preferences</button>
      <a href="/login" id="signin">Sign in again</a>
      <iframe src="/frame" title="Chat" width="300" height="60"></iframe>
      <dialog><label for="pw">Password</label><input type="password" id="pw">
        <button id="reveal" onclick="document.querySelector('#pw').type='text'">Show</button>
        <button id="close" onclick="document.querySelector('dialog').close()">Done</button></dialog>`,
    ),
  // Laid out like the public practice portal: a search form with the answer below it.
  '/parcels': () =>
    layout(
      'Parcels',
      `<h1>Parcels</h1><form action="/parcels">
        <label for="parcel">Order number</label><input type="text" id="parcel" name="number">
        <button>Find order</button></form>
      <dl aria-label="Order details" style="display:grid;grid-template-columns:180px 1fr;padding:20px">
        <dt>Order number</dt><dd style="padding:12px 0" data-testid="order-id">PO-1001</dd>
        <dt>Delivery status</dt><dd style="padding:12px 0" data-testid="order-status">Delivered</dd>
        <dt>Expected delivery</dt><dd style="padding:12px 0" data-testid="order-expected">2026-12-14</dd>
        <dt>Items</dt><dd style="padding:12px 0" data-testid="order-items">3</dd>
      </dl>`,
    ),
  '/frame': () => '<button id="chat">Chat</button>',
  '/login': () =>
    layout(
      'Sign in',
      `<h1>Sign in</h1><form action="/orders" method="get">
        <label for="user">Username</label><input type="text" id="user">
        <label for="pass">Password</label><input type="password" id="pass">
        <button>Continue</button></form>`,
    ),
};

export async function startShop(
  port: number,
  certificate?: { key: string; cert: string },
): Promise<Server> {
  const answer: RequestListener = async (request, response) => {
    const url = new URL(request.url ?? '/', `http://localhost:${port}`);
    let html = PAGES[url.pathname]?.();
    if (url.pathname === '/order') {
      const number = url.searchParams.get('number') ?? '';
      const order = ORDERS[number];
      html = layout(
        `Order ${number}`,
        order
          ? `<h1>Order ${number}</h1><table>
              <tr><th>Status</th><td>${order.status}</td></tr>
              <tr><th>Delivery date</th><td id="date">${order.date}</td></tr></table>`
          : '<h1>No order found</h1>',
      );
    }
    if (url.pathname === '/parcels' && url.search) await new Promise((r) => setTimeout(r, 400));
    response.writeHead(html ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
    response.end(html ?? 'Not found');
  };
  const server = certificate ? createSecureServer(certificate, answer) : createServer(answer);
  await new Promise<void>((resolve) => server.listen(port, resolve));
  return server;
}
