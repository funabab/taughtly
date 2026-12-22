/**
 * Northwind Supply: a fictional supplier portal with invented orders, used to teach and test skills.
 * The extra routes misbehave on purpose, so tests can prove that a bad page is never a success.
 */

interface Order {
  status: 'Delivered' | 'In transit' | 'Delayed';
  items: number;
  expected: string;
}

const ORDERS: Record<string, Order> = {
  'PO-1001': { status: 'Delivered', items: 3, expected: '2026-12-14' },
  'PO-2002': { status: 'In transit', items: 12, expected: '2026-12-29' },
  'PO-3003': { status: 'Delayed', items: 7, expected: '2027-01-08' },
};

/** The demo login and cookie key are made-up, non-secret values from wrangler.jsonc. */
interface Env {
  DEMO_USERNAME: string;
  DEMO_PASSWORD: string;
  SESSION_SIGNING_KEY: string;
}

export default {
  /** Without `env`, as in other packages' tests, the sign-in pages are not there. */
  async fetch(request: Request, env?: Env): Promise<Response> {
    const url = new URL(request.url);
    const account = env ? await accountRoutes(request, url, env) : null;
    if (account) return account;
    // Test route: a site that searches with POST.
    const form =
      request.method === 'POST' && url.pathname === '/test/post-search'
        ? new URLSearchParams((await request.text()).slice(0, 1000))
        : url.searchParams;
    const number = (form.get('number') ?? '').trim().toUpperCase().slice(0, 40);
    switch (url.pathname) {
      case '/':
        return Response.redirect(`${url.origin}/orders`, 302);
      case '/orders':
        return page('Orders', search('/orders', number) + result(number));
      case '/reports':
        return page('Reports', reports(url.searchParams));
      case '/test/post-search':
        return page('Orders', search(url.pathname, number, 'post') + result(number));
      // Test route: looks like a lookup, but its button also changes something on the server.
      case '/test/hidden-write':
        return page(
          'Orders',
          `${search(url.pathname, number)}${result(number)}<script>
            document.querySelector('form').addEventListener('submit', () => {
              fetch('/test/mark-seen', { method: 'POST', keepalive: true });
            });
          </script>`,
          200,
          "script-src 'unsafe-inline'; connect-src 'self'; ",
        );
      case '/test/mark-seen':
        return new Response(null, { status: 204 });
      // Test route: always shows the same order, whatever was asked.
      case '/test/stale':
        return page('Orders', search('/test/stale', number) + (number ? result('PO-1001') : ''));
      // Test route: the redesigned page no longer has the taught fields.
      case '/test/redesigned':
        return page('Orders', '<p>Track deliveries in our new app.</p>');
      case '/test/moved':
        return Response.redirect('https://example.com/', 302);
      case '/test/private':
        return page(
          'Sign in',
          '<form><label>Email <input type="email"></label><label>Password <input type="password"></label></form>',
        );
      case '/robots.txt':
        return new Response('User-agent: *\nDisallow: /\n');
      default:
        return page('Page not found', '<p>Check the address.</p>', 404);
    }
  },
};

// --- Sign-in practice (ADR 0017) -------------------------------------------------------------------

/** A short session: ten minutes, then the skill must sign in again. */
const SESSION_SECONDS = 600;
const COOKIE = 'nw_session';

interface Invoice {
  number: string;
  order: string;
  amount: string;
  due: string;
}

const OPEN_INVOICES: Invoice[] = [
  { number: 'INV-7001', order: 'PO-2002', amount: '€1,240.00', due: '2027-01-15' },
  { number: 'INV-7002', order: 'PO-3003', amount: '€860.50', due: '2027-01-22' },
];

/** Sign-in variants. The test ones ask for what Taughtly must hand to a person. */
const SIGN_IN_PAGES: Record<string, 'plain' | 'two-factor' | 'remember-me' | 'single-sign-on'> = {
  '/sign-in': 'plain',
  '/test/two-factor/sign-in': 'two-factor',
  '/test/remember-me/sign-in': 'remember-me',
  '/test/single-sign-on/sign-in': 'single-sign-on',
};

async function accountRoutes(request: Request, url: URL, env: Env): Promise<Response | null> {
  const variant = SIGN_IN_PAGES[url.pathname];
  if (variant && request.method === 'GET') return signInPage(url.pathname, variant);
  if (variant && request.method === 'POST') {
    const form = new URLSearchParams((await request.text()).slice(0, 2000));
    const right =
      form.get('username') === env.DEMO_USERNAME && form.get('password') === env.DEMO_PASSWORD;
    if (!right) return signInPage(url.pathname, variant, 'The username or password is wrong.', 401);
    if (variant === 'two-factor') {
      return page(
        'Enter your code',
        `<form action="${url.pathname}/code" method="post">
          <label for="code">Six-digit code from your authenticator app</label>
          <div class="row"><input id="code" name="code" autocomplete="one-time-code" inputmode="numeric">
          <button>Verify</button></div></form>`,
      );
    }
    return new Response(null, {
      status: 303,
      headers: {
        location: '/account',
        'set-cookie': `${COOKIE}=${await sessionFor(env, form.get('username') ?? '')}; Max-Age=${SESSION_SECONDS}; Path=/; HttpOnly; Secure; SameSite=Lax`,
        'cache-control': 'no-store',
      },
    });
  }
  if (url.pathname === '/account') {
    const user = await signedInUser(request, env);
    if (!user) return Response.redirect(`${url.origin}/sign-in`, 303);
    const rows = OPEN_INVOICES.map(
      (i) => `<tr><th scope="row" data-testid="invoice-number">${i.number}</th><td>${i.order}</td>
        <td data-testid="invoice-amount">${i.amount}</td><td data-testid="invoice-due">${i.due}</td></tr>`,
    ).join('');
    return page(
      'Your account',
      `<p data-testid="signed-in-as">Signed in as ${escapeHtml(user)}. <a href="/sign-out">Sign out</a></p>
      <section aria-labelledby="open-invoices"><h2 id="open-invoices">Your open invoices</h2>
      <p data-testid="open-invoice-count">${OPEN_INVOICES.length} open invoices</p>
      <table><thead><tr><th>Invoice</th><th>Order</th><th>Amount</th><th>Due</th></tr></thead>
      <tbody>${rows}</tbody></table>
      <p>First open invoice: <strong data-testid="first-open-invoice">${OPEN_INVOICES[0]?.number}</strong></p></section>`,
      200,
      '',
      true,
    );
  }
  if (url.pathname === '/sign-out') {
    return new Response(null, {
      status: 303,
      headers: {
        location: '/sign-in',
        'set-cookie': `${COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`,
      },
    });
  }
  return null;
}

function signInPage(
  path: string,
  variant: (typeof SIGN_IN_PAGES)[string],
  problem = '',
  status = 200,
): Response {
  if (variant === 'single-sign-on') {
    return page(
      'Sign in',
      '<p>Northwind Supply uses your company account.</p><a class="button" href="/test/single-sign-on/start">Continue with Google</a>',
    );
  }
  const remember =
    variant === 'remember-me'
      ? '<label class="check"><input type="checkbox" name="remember" required> Remember me on this computer (required)</label>'
      : '<label class="check"><input type="checkbox" name="remember"> Remember me</label>';
  return page(
    'Sign in',
    `${problem ? `<p role="alert" data-testid="sign-in-problem">${problem}</p>` : ''}
    <form action="${path}" method="post">
      <label for="username">Username</label><input id="username" name="username" autocomplete="username" required>
      <label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required>
      ${remember}
      <button>Sign in</button>
    </form>
    <p>Practice account only. The demo login is in Taughtly's practice-site settings.</p>`,
    status,
    '',
    true,
  );
}

async function sessionFor(env: Env, user: string): Promise<string> {
  const payload = btoa(
    JSON.stringify({ user, exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS }),
  );
  return `${payload}.${await sign(env, payload)}`;
}

async function signedInUser(request: Request, env: Env): Promise<string | null> {
  const cookie = (request.headers.get('cookie') ?? '')
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  const [payload, signature] = (cookie ?? '').split('.');
  if (!payload || !signature || signature !== (await sign(env, payload))) return null;
  try {
    const { user, exp } = JSON.parse(atob(payload)) as { user: string; exp: number };
    return exp > Date.now() / 1000 ? user : null;
  } catch {
    return null;
  }
}

async function sign(env: Env, text: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(env.SESSION_SIGNING_KEY),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(mac))).replace(/[+/=]/g, (c) =>
    c === '+' ? '-' : c === '/' ? '_' : '',
  );
}

function search(action: string, number: string, method = 'get'): string {
  return `<form action="${action}" method="${method}">
    <label for="number">Order number</label>
    <div class="row"><input id="number" name="number" value="${escapeHtml(number)}" placeholder="PO-0000" autocomplete="off" required>
    <button>Find order</button></div>
  </form>`;
}

/** Two sections with the same controls, a list, a checkbox and a switch. */
function reports(query: URLSearchParams): string {
  const section = (id: string, title: string) => `<section aria-labelledby="${id}">
    <h2 id="${id}">${title}</h2>
    <form action="/reports"><input type="hidden" name="report" value="${title}">
      <label>Delivery status <select name="status"><option value="">Any status</option>
        <option value="d">Delivered</option><option value="t">In transit</option></select></label>
      <label class="check"><input type="checkbox" name="archived" value="yes"> Include archived</label>
      <label class="check"><input type="checkbox" role="switch" name="totals" value="yes" checked> Show totals</label>
      <button>Run report</button>
    </form></section>`;
  const names: Record<string, string> = { d: 'Delivered', t: 'In transit' };
  const report = query.get('report');
  const summary = report
    ? `<dl aria-label="Report"><dt>Report</dt><dd data-testid="report-name">${escapeHtml(report)}</dd>
      <dt>Status</dt><dd data-testid="report-status">${names[query.get('status') ?? ''] ?? 'Any status'}</dd>
      <dt>Archived</dt><dd data-testid="report-archived">${query.get('archived') === 'yes'}</dd>
      <dt>Totals</dt><dd data-testid="report-totals">${query.get('totals') === 'yes'}</dd></dl>`
    : '';
  return (
    section('orders-title', 'Order report') + section('returns-title', 'Return report') + summary
  );
}

function result(number: string): string {
  if (!number) return '';
  const order = Object.hasOwn(ORDERS, number) ? ORDERS[number] : undefined;
  if (!order)
    return `<p role="status" data-testid="no-order">No order matches ${escapeHtml(number)}.</p>`;
  return `<dl aria-label="Order details">
    <dt>Order number</dt><dd data-testid="order-id">${number}</dd>
    <dt>Delivery status</dt><dd data-testid="order-status">${order.status}</dd>
    <dt>Expected delivery</dt><dd data-testid="order-expected">${order.expected}</dd>
    <dt>Items</dt><dd data-testid="order-items">${order.items}</dd>
  </dl>`;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** `account`: also styles tables and links, for the signed-in pages. Other pages stay byte for byte. */
function page(title: string, body: string, status = 200, policy = '', account = false): Response {
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><meta name="robots" content="noindex">
<title>${title} - Northwind Supply</title>
<style>
  :root { color-scheme: light; font: 16px/1.5 system-ui, sans-serif; color: #1c2b28; background: #f4f6f3 }
  body { margin: 0 } header { background: #17443b; color: #fff; padding: 16px 24px; font-weight: 600 }
  main { max-width: 640px; margin: 40px auto; padding: 0 24px } h1 { font-size: 28px; margin: 0 0 24px }
  label { display: block; font-weight: 600; margin-bottom: 6px } .row { display: flex; gap: 8px }
  input { flex: 1; font: inherit; padding: 10px 12px; border: 1px solid #81918c; border-radius: 6px; background: #fff }
  button { font: inherit; font-weight: 600; padding: 10px 18px; border: 0; border-radius: 6px; background: #17443b; color: #fff; cursor: pointer }
  select { font: inherit; padding: 8px 12px; border: 1px solid #81918c; border-radius: 6px; background: #fff; margin-left: 8px }
  section { background: #fff; border-radius: 6px; padding: 4px 20px 20px; margin-bottom: 20px } .check { font-weight: 400 }
  nav a { color: #fff; margin-left: 20px; font-weight: 400 }
  :focus-visible { outline: 3px solid #e0a030; outline-offset: 2px }
  dl { display: grid; grid-template-columns: 180px 1fr; margin: 32px 0; background: #fff; border-radius: 6px; padding: 8px 20px }
  dt, dd { margin: 0; padding: 12px 0; border-top: 1px solid #e2e8e4 } dt { color: #52645f }
  dt:first-of-type, dd:first-of-type { border: 0 } dd { font-weight: 600 }
  footer { color: #52645f; font-size: 14px }${
    account
      ? `
  table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 6px; margin: 16px 0 }
  th, td { text-align: left; padding: 10px 12px; border-top: 1px solid #e2e8e4 } form input { display: block; width: 100%; box-sizing: border-box; margin-bottom: 16px }
  form .check input { display: inline; width: auto; margin: 0 8px 16px 0 } [role=alert] { color: #a3261b; font-weight: 600 }`
      : ''
  }
</style>
<header>Northwind Supply<nav style="display:inline"><a href="/orders">Orders</a><a href="/reports">Reports</a></nav></header>
<main><h1>${title}</h1>${body}<footer>Fictional company. All orders are invented for Taughtly testing.</footer></main></html>`,
    {
      status,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        ...(account ? { 'cache-control': 'no-store' } : {}),
        'content-security-policy': `default-src 'none'; ${policy}style-src 'unsafe-inline'; form-action 'self'`,
      },
    },
  );
}
