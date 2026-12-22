# 0018: Skills on sites behind a sign-in

- Status: accepted
- Date: 2026-12-22
- Affects: SF-04, SF-06, SF-17, SF-33, SF-57

## Context

The owner approved this scope and its safety rules on 2026-12-22 at about 14:30 WAT ([requirements](../requirements.md), "SF-04 first slice"). A skill must be able to read a page that needs a login, such as "Your open invoices" in a supplier portal. The login must never leak, only a Jira site admin may store it, and the first version stops for a person on two-factor codes, "remember me" and single sign-on.

Until now the runtime treated any password box as `AUTH_REQUIRED`, and the recorder already skipped sign-in forms: a visible password box puts the recording on hold and leaves a `sign-in` gap, so nothing typed there is kept ([ADR 0008](0008-capture-extension.md)).

## Decision

**A sign-in step.** The contract gets one new node, `{ op: 'sign_in', login_ref, path }`. `login_ref` is `login_` and 26 random letters and digits, so it says nothing about the site or the person. A skill signs in at most once. The username and password are never in a contract, so they never reach Rovo, MCP, Jira notes or version diffs.

**Where the login lives.** In the runs D1 database, table `stored_logins`, one row per site and website. The username and password are one AES-GCM ciphertext under `LOGIN_KEY`, a Worker secret of 32 random bytes that is stored nowhere else. The site, reference and website are the additional data, so a row copied to another site or website does not open. Storing again for the same website replaces the login and keeps its reference, so skills keep working after a password change. Deleting the row deletes the only copy.

**Who stores it.** The Forge resolver asks Jira, as the person, for `mypermissions?permissions=ADMINISTER` and refuses unless `havePermission` is true. Site admins always hold "Administer Jira"; a Jira admin who is not a site admin also passes, which is the closest check Jira's API offers. Only after that does Forge call `POST /v1/logins` or `DELETE /v1/logins/{ref}` on the Worker with a Forge Invocation Token, so the site comes from Atlassian's signature. Everyone on the site can list which websites have a login, never the username or password. This uses `read:jira-work`, which main already declares for scheduled checks (ADR 0013).

**Inside a run.** The `BrowserSession` Durable Object decrypts the login only when the runner reaches the sign-in step, for that step's website. The adapter finds the one visible form with exactly one password box, fills the field before it and the password box, and presses the form's submit button. While it waits for the result, one POST to that form's own address on an allowed website may pass, once. Every other request is still blocked, so a signed-in skill stays read-only. A required "remember me" box, a one-time-code field, or a page with only "Continue with Google" style buttons stops the run with `NEEDS_PERSON` before anything is typed. A form that is still there afterwards is `SIGN_IN_REFUSED`. A login that no longer exists is `LOGIN_MISSING`, checked before the browser goes anywhere.

**Nothing leaks.** Errors name the website, never the login. An error thrown while filling the form is replaced by a fixed message. Any other browser error has the username and password cut out before it is logged. Proof pictures black out every form with a password box, every password box, and any text on the page that matches the username or password, such as "Signed in as …". Picture taking otherwise follows [ADR 0011](0011-proof-screenshots.md).

**Recording.** The recorder already skips sign-in forms. When the compiled draft has a `sign-in` gap, the form puts a "Sign in with stored login" step at that point, and the person chooses the login. The form picks it for them when the skill's website has exactly one.

**Practice site.** `supplier-demo.devfunsho.me` gets `/sign-in`, `/account` ("Your open invoices", two made-up invoices) and `/sign-out`, with a signed session cookie that lasts ten minutes. `/test/two-factor/sign-in`, `/test/remember-me/sign-in` and `/test/single-sign-on/sign-in` ask for what needs a person. The test login was generated for this site only and sits in its `wrangler.jsonc` as a non-secret demo value. `/orders` is byte for byte unchanged; a test compares hashes of its body and headers.

## Evidence

All from 22 December 2026 (UTC). The test password is the practice site's demo value.

| Check | Where | Result |
|---|---|---|
| Ciphertext at rest holds neither username nor password; another site, another website, another key or a moved row does not open it; replacing keeps the reference; delete leaves no row | Unit tests on SQLite | pass |
| Only a site admin can store or delete, and nothing is sent to the Worker otherwise; answers carry no password | Unit tests | pass |
| Signed-in run returns the invoice; a missing login is `LOGIN_MISSING`; two-factor, "remember me" and single sign-on are `NEEDS_PERSON`; refused, missing form and a browser error that quotes the password all fail without the login in message, stack or JSON | Unit tests | pass |
| A contract with a password in place of the reference, or an extra field, is refused | Unit tests | pass |
| `/orders` hashes unchanged; `/account` needs the cookie; a wrong password sets no cookie; an altered cookie is refused | Unit tests | pass |
| `verify-runs --suite signin`: store, list, another site cannot see it, signed in and read INV-7001, wrong password `SIGN_IN_REFUSED`, the three needs-a-person pages, delete, then `LOGIN_MISSING`. 23 checks, each answer and run record searched for the password and username | `wrangler dev`, local Chrome, deployed practice site | pass |
| Proof pictures: the account page has the "Signed in as" line blacked out; a refused sign-in has the whole form blacked out | same, pictures opened by hand | pass |
| The local runs database dump, the Durable Object state and the Worker log contain neither the password nor the username | same | pass |
| `verify-runs --suite writes` still passes with the sign-in gate merged into approved actions' request gate | same | pass |

### Real check in Jira

On the development install at one-atlas-i6j6e.atlassian.net (Forge 7.11.0, dev Worker `df5c968b`, practice site `2aca0763`), 22 December 2026, 14:19 to 14:28 UTC. Four cloud runs.

| Proof | Result | Picture |
|---|---|---|
| 1. A site admin stores the practice login | The owner typed the demo password into Site logins. The list shows the website and the date only. | `docs/agents/evidence/signed-in-sites-1-login-stored.png` |
| 2. A skill reads "Your open invoices" and its test passes | "Read my first open invoice" (sign in at `/sign-in`, open `/account`) found INV-7001 and "2 open invoices". The first test failed because I had typed the count as a whole number, not text. That run had already signed in. | `signed-in-sites-2-test-passed.png` |
| 3. Rovo answers with the result | The Taughtly agent asked to confirm the run, then answered "First open invoice: INV-7001; Open invoices: 2 open invoices" with a proof link. | `signed-in-sites-4-rovo-answer.png` |
| 4. The proof picture shows no password | The account page with the "Signed in as" line blacked out. The sign-in form is not in it. | `signed-in-sites-3-proof-picture.png` |
| 5. No password in stored data or logs | The remote dev D1 export (before and after delete), `wrangler tail` of the dev Worker for the whole check, and `forge logs -e development` hold neither the password nor the username. The stored row held only the IV and ciphertext. | — |
| 6. Deleting the login makes the skill fail clearly | After delete, D1 has no `stored_logins` row and the run says: "This skill signs in to https://supplier-demo.devfunsho.me with a stored login that no longer exists. A Jira site admin must store a login for that site in Taughtly, and the skill must be edited to use it." The run record has `LOGIN_MISSING`. | `signed-in-sites-5-login-deleted-run-fails.png` |
| 7. Clean-up | "Read my first open invoice" is deleted; "Look up a supplier order" is kept. | — |

The check found one display bug, now fixed: the edit form showed "Deleted login" for a second while the stored logins were loading.

## Consequences

- A login is only as safe as `LOGIN_KEY`. Rotating the key makes every stored login unreadable; admins must store them again, and skills fail with `LOGIN_MISSING` until then.
- The Worker trusts the Forge app's admin check, as it trusts the actor in a run request. Any Forge function could call the endpoint, so the check must stay in front of every call.
- A site's session cookie lives only in the run's own browser context, which closes with the run. Every run signs in again, which costs a second or two of browser time.
- The sign-in POST goes to the website the admin chose. If that website sends the password elsewhere, that is outside what Taughtly can see.
- Uninstall does not yet delete a site's logins: there is no uninstall hook in the Worker yet (SF-57). `SqlLoginStore.removeAll` is ready for it.
- Sites whose sign-in uses several pages, CAPTCHAs or JavaScript-only buttons without a form are not supported; they fail with `AUTH_REQUIRED` or `SIGN_IN_REFUSED`.
- Approved actions (ADR 0016) are merged. The sign-in gate lives inside their request gate, and a skill that sends a change can't sign in: `writeProblems` refuses any `sign_in` step. Signed-in skills only ever read.
