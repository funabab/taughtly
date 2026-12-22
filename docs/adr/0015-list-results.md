# 0015: Lists and tables as skill results

- Status: accepted
- Date: 2026-12-22
- Affects: SF-08, SF-11, SF-41, Q16

## Context

Until now a skill returned single values, such as one order's delivery status. Many questions people ask Rovo have a list as the answer: "which orders are delayed?" The page already shows that list as a table. The owner asked for a skill to return it as rows. A person marks a table or list as the result. Tests check the rows. Rovo's answer and the Jira note show them as a table, capped at about 50 rows.

## Decision

**The contract types the columns.** An output field may now be a list:

```json
"orders": {
  "type": "array", "title": "Orders", "maxItems": 50,
  "column_order": ["order_number", "delivery_status", "expected_delivery", "items"],
  "items": { "type": "object", "required": [...], "properties": { "order_number": { "type": "string", "title": "Order number" }, ... } }
}
```

Columns are scalars (string, integer, number, boolean), 1 to 20 of them. Lists cannot nest. `column_order` names every column once. The Forge KVS store gave the contract back with its object keys sorted, which put "Order number" last in Rovo's first answer, so the order is now kept in an array.

**One new step, `extract_list`.** It names the list field, a locator for the table or list, and how to find each column: by its heading (`{ "header": "Expected delivery" }`, matched without regard to case or spacing) or by position. An optional `empty` locator tells "no rows" apart from "page did not load". The runtime reads:

- an HTML table, or an ARIA table or grid, by its header row;
- a `ul`, `ol` or `role=list`, as one column per item.

It keeps the first `maxItems` rows (at most 50, `MAX_ROWS`), cuts each cell at 500 characters and drops empty cells. When the page showed more rows, `evidence.rows_on_page` records the full count, so nobody mistakes 50 kept rows for the whole list. A list must be read with `extract_list`, never with `extract`.

**One new check, `every_row`.** `{ "op": "every_row", "list": { "ref": "output.orders" }, "column": "delivery_status", "equals": { "ref": "input.delivery_status" } }` proves the page showed the list that was asked for. `exists` may name a list, which then needs at least one row or the "no rows" message. `equal` and `one_of` may not name a list.

**Tests check rows.** The person gives the number of rows and at least one row they know is there, filling in only the columns they know. The test passes when the count matches `rows_on_page` (or the rows kept) and every known row matches one result row. A count of 0 needs no known row.

**Answers.** Rovo's answer keeps its first line with the source, read time and proof link, for example "Orders: 4 rows (read from https://supplier-demo.devfunsho.me/order-list at 2026-12-22 13:39 UTC) Proof: …". A Markdown table follows, at most 20 rows (`ANSWER_ROWS`). A note says how many rows the page showed when the table is cut. Cells are escaped so website text cannot add Markdown or new lines. The Jira note is an ADF table, with "–" for an empty cell. On the service-desk path, which takes wiki text, it is a padded text table inside `{noformat}`.

**Making one.** The create form has "A table or list of rows" as a second kind of result, with columns, an "Every row must equal" check per column and an optional "No rows" message. "Fill in a sample list skill" fills in the practice site's order list. Inputs can now have "Allowed values", which become an `enum`, so a status filter cannot be sent a value the page does not offer. The Rovo skill summary lists `choices`, and `columns` for a list.

**Practice site.** supplier-demo.devfunsho.me has a new page, `/order-list?status=`, with 12 made-up orders: 4 delayed, 4 in transit, 4 delivered. It has a "Delivery status" select, a "Show orders" button, a table with test ID `order-table` and a "No orders" message with test ID `no-orders`. `/test/many-orders` shows 73 rows, to check the cap. The shared page template is unchanged. A test pins the hashes of `/orders` (body and headers) as they were before this change.

**No new Forge scope.** No manifest permission changed. `forge lint` reports no issues.

## Evidence

Local checks:

- `pnpm check`: 332 tests pass on the branch after merging main, along with lint, typecheck and build.
- `verify-runs --suite lists` against local `wrangler dev` and a real local Chrome. All four cases passed:
  - Delayed returns exactly PO-3003, PO-4117, PO-4131 and PO-4166.
  - In transit returns 4 rows.
  - The 73-row page keeps 50, with `rows_on_page` 73.
  - Status "Lost" is refused as `INPUT_INVALID`.
- `/orders`, `/orders?number=PO-3003` and `/orders?number=PO-9999` gave the same bytes from the live site, the old code and the new code.

Deploys:

- The practice site was deployed twice: version 49471f3e, then c6ec325d. The second put `/order-list` back after another branch's deploy (approved changes, `/updates`) had replaced it. c6ec325d serves both pages, and `/orders` is unchanged.
- The dev Worker was deployed as b4839f6a, after 275e0956.
- Forge development was deployed from the branch `deploy/list-results-dev`, which merged main and every pushed `m1/*` branch.

The real check ran in the owner's Chrome on one-atlas-i6j6e on 2026-12-22, with four cloud browser runs, all against supplier-demo.devfunsho.me. Each step has a screenshot, with the owner's name and avatar covered:

1. "Fill in a sample list skill", saved. Tested with Delayed, 4 rows and the known row PO-4131 / 2027-01-15 / 15. It passed and showed the 4-row table ([form](../agents/evidence/list-results-1-form.png), [test](../agents/evidence/list-results-2-test-passed.png), [table](../agents/evidence/list-results-3-test-table.png)). Published as v1.
2. Asked the Taughtly agent "which orders are delayed?". Rovo chose the skill with `delivery_status: Delayed` and answered with the source line and a 4-row table, but with "Order number" as the last column ([before the fix](../agents/evidence/list-results-4-rovo-answer-before-order-fix.png)). This led to `column_order`.
3. After the fix, edited the skill to v2. The first test stopped with HTTP 404, because the practice site had been redeployed without `/order-list`. After it was redeployed, the test passed with Delayed, 4 rows and PO-4166 / 11. Published v2.
4. Asked Rovo "which orders are delayed?" again. The answer was "Orders: 4 rows (read from https://supplier-demo.devfunsho.me/order-list at 2026-12-22 13:39 UTC) Proof: …", then the table in page order: Order number, Delivery status, Expected delivery, Items ([screenshot](../agents/evidence/list-results-4-rovo-answer.png)).
5. Asked Rovo to add the result to PROC-126. The Jira comment shows the same table, then the source, read time, run ID and proof link ([screenshot](../agents/evidence/list-results-5-jira-note.png)).
6. Deleted the test skill. The PROC-126 comment stays as evidence.

## Consequences

- The recorder and "teach by describing" do not mark lists yet. Lists are made in the form. A recording that holds a list step opens without it.
- Only the first page of a paged table is read. Following "Next" links needs loops (SF-41) and is not built.
- The form has no way to find a column by position. When a skill that reads a column by position is edited in the form, that column is saved as a heading match on its label.
- The form cannot reorder columns. To change the order, remove columns and add them again.
- Skills saved before `column_order` show their columns in whatever order the store returns them, until they are edited and saved again.
- Rovo shows at most 20 rows. Up to 50 are kept in the run and appear in the Jira note and the run report.
