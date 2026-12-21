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

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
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

function page(title: string, body: string, status = 200, policy = ''): Response {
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
  footer { color: #52645f; font-size: 14px }
</style>
<header>Northwind Supply<nav style="display:inline"><a href="/orders">Orders</a><a href="/reports">Reports</a></nav></header>
<main><h1>${title}</h1>${body}<footer>Fictional company. All orders are invented for Taughtly testing.</footer></main></html>`,
    {
      status,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': `default-src 'none'; ${policy}style-src 'unsafe-inline'; form-action 'self'`,
      },
    },
  );
}
