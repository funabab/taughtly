# Codegeist 2026 submission

> Every text for the Devpost form, ready to paste. The [video script](video.md), [judge guide](judge-guide.md), [video project](video/README.md) and [pictures](pictures/README.md) are beside it. Part of the [Taughtly docs](../README.md).

Deadline: 22 December 2026, 12:00 Pacific, which is **20:00 UTC**.

Nobody but the owner submits. Fields marked **Owner** are empty on purpose.

## On the day: 22 December

Times are **UTC**, and each one is the latest finish. On a UTC+1 clock, add one hour. Finish by 18:00. The last two hours are only for trouble.

"Lead" is the project setup thread. "Submission" is the thread that wrote these files.

| # | By | Who | Step | Done when |
|---|---|---|---|---|
| 1 | 08:00 | Owner | Join the contest on Devpost and save a draft with the name and tagline. Read the rules once beside [the table below](#what-was-checked-and-how) | Lead knows every field and rule that differs |
| 2 | 08:30 | Lead | Merge the new design and recorder 0.2.2 | `pnpm check` and `pnpm test:e2e` pass on `main` |
| 3 | 09:30 | Lead | Release from `main`: demo site, development recorder, production service and app, website | Both recorders say 0.2.2. The website's zip is the production one. The sample skill uses supplier-demo.devfunsho.me |
| 4 | 09:30 | Submission | Rebuild the cards, thumbnail and pictures with the new design. Merge #48 | Owner or Lead has seen them |
| 5 | 10:00 | Owner | Turn on the sharing link for the production app in Atlassian's developer console and send it to Lead | **Done on 22 December.** The link is in this page and the [judge guide](judge-guide.md) |
| 6 | 11:30 | Owner, Lead helps | Install from that link on a second Jira site. Do the whole judge guide, with both paths | Both skills gave "Delayed" for PO-3003, and the comment is on a work item |
| 7 | 13:00 | Submission, then Owner | Submission films shots 1 and 3 to 11 in the owner's Chrome. **Done on 22 December**, all real runs. Owner records the nine talking-head parts of the [script](video.md) into `video/assets/talking-head/` | Submission has the nine files |
| 8 | 14:30 | Submission | Choose the takes, time the captions to the words and render `video/renders/taughtly.mp4`. Pictures 3 to 5 are already real stills from the filming | The final file and `captions.srt` are ready |
| 9 | 15:00 | Owner | Watch the whole video once, with sound | No name, email address, picture or other company's logo is visible |
| 10 | 15:30 | Owner | Upload to YouTube as **Public**, with `captions.srt` | It plays in a private window, and the link is in the form |
| 11 | 15:30 | Lead | Scan the repository and its whole history for secrets: `gitleaks git --log-opts=--all --redact .` | The only hit is the made-up key in `tests/e2e/extension/shop.ts` |
| 12 | 16:00 | Owner | Make the repository public on GitHub | It opens in a private window |
| 13 | 17:00 | Owner | Fill in every field from this page. Upload the thumbnail and pictures | No `[` placeholder is left. Lead has read the preview |
| 14 | 17:30 | Owner | Submit | Devpost shows the project as submitted, not as a draft |
| 15 | 18:00 | Lead | Open the project page, video, install link, website, recorder zip and repository in a private window | Every link works |

**What depends on what.** Filming needs step 3, because the recorder's look changes. It doesn't need the install link. Steps 5 and 6 come before filming, because they can uncover a fault that takes time to fix.

**Browser time.** Steps 6 and 7 share 10 minutes a day with everyone else, until 00:00 UTC. A lookup uses about 3 seconds. Don't use it for other tests on this day.

**If something is late**

| Trouble | Do this |
|---|---|
| New design not merged by 09:30 | Release `main` without it. Film with the current look, and leave the pictures as they are |
| Install or judge guide fails | Fix this before anything else. A judge who can't install can't test the app |
| No voice by 14:00 | Render with captions only |
| No final video by 16:00 | Upload the best version that shows real recordings. Never upload the draft with placeholders |
| Secret scan finds something real | Don't make the repository public. Replace that secret, and leave the repository field out |

**Before step 12, the owner should know:** Git history shows the author's name and email address on every commit, and it becomes public too. Rewriting the history would change every commit and break open pull requests, so decide this before the day, not on it. The account name of our Cloudflare addresses is also in the code.

**After submitting:** leave production, the website, the practice site and the repository as they are until judging ends on 3 February 2027.

## Short fields

**Project name**

> Taughtly

**Tagline**

> Do a task once. Then just ask for it. Taughtly teaches Rovo to look things up on websites, with tested skills.

The first two sentences are our main line. The website, the video and the thumbnail use the same words.

**Category**

> Apps for Business Teams

**Bonus prizes**

> Best Rovo agent

Devpost lets one submission enter one bonus prize, so only Best Rovo agent is entered. The MCP tools are described in the story.

**Built with** (one tag each)

> atlassian-forge, rovo, jira, jira-service-management, typescript, react, cloudflare-workers, cloudflare-browser-run, durable-objects, d1, playwright, chrome-extension, wxt, orpc, tailwindcss

**Try it out links**

> 1. Install Taughtly for Jira: https://taughtly.devfunsho.me/install
> 2. Website: https://taughtly.devfunsho.me
> 3. Recorder for Chrome: https://taughtly.devfunsho.me/taughtly-recorder.zip
> 4. Practice site: https://supplier-demo.devfunsho.me/orders

Devpost's link fields take at most 255 characters, so the first link is a short address on our website that redirects to the full install link. The full link is in the [judge guide](judge-guide.md).

**Video**

> `[YOUTUBE LINK]`

**Forge app ID**

> e548f39a-0f03-48a1-94ff-c57feef5a63e

**Code repository**

> https://github.com/funabab/taughtly

Public under the Apache 2.0 license. The owner approved this. It is private until step 12 below, so don't send the form before that step.

**Submitter type, name, country, Atlassian account**

> `[OWNER]`

## Project story

Devpost shows this as Markdown. Paste everything between the lines.

---

## Inspiration

"Where is my order?" often has its answer on somebody else's website: a supplier, a courier, a public register. Many of those sites have no integration with Jira. So a person opens the site, types a number, reads the answer and copies it into the ticket. The next ticket starts from zero.

AI agents could do this, but someone has to teach them, and today that means writing code. Taughtly is for the people in support, purchasing and operations who do that work and don't write code.

## What it does

You do the task once, in your own browser. Taughtly turns it into a skill that the Taughtly agent in Rovo can run for anyone on your Jira site.

1. **Record.** The Taughtly Recorder, a Chrome extension, writes down each step as you do it. You mark the answer on the page. Or skip the recorder: tell the Taughtly agent in Rovo which page to read, what to type and what to read back, with one real example value, and it saves a draft skill.
2. **Create.** In Jira, the recording becomes a draft. What you typed becomes an input. The draft lists what it isn't sure about, and you confirm or change each point.
3. **Test.** You enter a different example and the answer you expect. A cloud browser runs the steps. The skill can be published only if both answers match exactly.
4. **Ask.** In Rovo, choose the Taughtly agent and ask. It finds the skill, asks for a missing input instead of guessing, and shows Rovo's approval card before it runs.
5. **Use the answer.** Rovo's answer shows where it was read, when, and a link to a picture of the page. If you ask, the agent adds it to a work item as a comment in your name. On a Jira Service Management request it asks Jira for an internal note, and says who can see the result.

The video shows this with a practice supplier site and made-up orders: recorded with order PO-1001, tested with PO-2002, then asked in Rovo for PO-3003.

Skills can also:

- **Return a table.** Ask "which orders are delayed?" and the answer is a table of up to 50 rows, with the source and proof link above it.
- **Run on a schedule.** A published skill can run daily, on weekdays or hourly with fixed inputs, and add each verified result to a work item. It acts as the person who set it up, and turns itself off if that person loses access to the work item or after 3 failed runs in a row.
- **Change one thing, after approval.** A skill step can send one change, such as a delivery-update request. Before anything is sent, a person sees the exact page, values, button and address it will post to, and approves that single run in Jira. The approval expires after 15 minutes, and if anything differs when the run happens, nothing is sent. The result shows a picture of the page before and after. Payments, deletes, sign-ins and uploads are refused, and a skill that changes data can't be scheduled.
- **Sign in to a site.** A Jira site admin stores a login on the "Site logins" page. It's kept encrypted, and the username and password are never shown again or written into a skill. A skill step signs in with that stored login inside the cloud browser, and the proof picture blacks out the signed-in name.
- **Get better without breaking.** You can edit a published skill. The edit must pass its own test before it becomes v2, and you can compare versions and roll back.

## How we built it

**Forge** holds the product: a Jira page with the skill library, editor and tests (`jira:globalPage`), the agent (`rovo:agent`), its instructions (`rovo:skill`), an MCP module (`rovo:mcp`), Forge actions and a scheduled trigger. Skills and their versions live in Forge storage. Publishing a skill adds a record, not code, so the agent can use it at once without a new deployment.

**The recorder** asks for one site at a time and covers card numbers, keys, email addresses and phone numbers before it saves a step. It doesn't record sign-in pages. It connects to Jira with a code that works once.

**The compiler** turns a recording into a skill with plain rules and no AI model. The same recording always gives the same draft.

**The runtime** is a Cloudflare Worker that opens a temporary browser for each run. It follows the tested steps and stays on the website the skill was taught on. It blocks every request that would change data, except the one change a person approved for that run. Forge signs every call to it. It returns a result only after the skill's checks pass, for example that the page shows the order number you asked for.

So Rovo handles the conversation, and fixed, tested steps handle the website.

## Challenges we ran into

- **Time limits.** Forge stops an action after 55 seconds, and a run can wait for a free browser. `run-skill` waits up to 35 seconds, then hands back a run ID, and the agent reads it later with `check-run`. An unfinished run is never reported as an answer.
- **Who can see a comment.** A normal comment on a customer request can be visible to the customer. The app uses the service desk API to ask for an internal note, reads Jira's reply, and tells the person what really happened.
- **Marking the right value.** A page can show the right status for the wrong order. If you mark the order number too, the skill checks that it equals the one you asked for.
- **Making a change safe to approve.** An approval is tied to the exact skill version, inputs, page, values and person. It works once, within 15 minutes. A run that changes data is never retried: if the outcome is unclear, it says so and asks for review.
- **Browser time.** The cloud browser runs on a free allowance of about 10 minutes a day. When it's used up, Taughtly says so and opens nothing, instead of returning an old or guessed answer.

## Accomplishments that we're proud of

- On 21 December 2026 the whole chain ran on a demo site with real Jira, real Rovo and real cloud browsers, including a comment on an ordinary work item and an internal note on a customer request.
- On 22 December we installed the production app from the public install link on a second Jira site and did both judge paths, with and without the recorder. Both skills gave "Delayed" for PO-3003. That site has no Rovo, so the Rovo parts were proven on the demo site, which runs the development version of the same code.
- On the production site, a test of the sample "Request a delivery update" skill sent its approved change to the practice site and got back a reference number.
- A person who doesn't write code can teach a skill, and it can't be published until it passes a test.

Two more ran on the demo site's development install. The evidence is on issues [#12](https://github.com/funabab/taughtly/issues/12) and [#15](https://github.com/funabab/taughtly/issues/15).

- **MCP.** Once a site admin turns on the app's tools under Connected apps, Atlassian's MCP server exposes them. Claude Code signed in through Atlassian's consent screen, found the published supplier-order skill and ran it, and got a verified "Delayed" for PO-3003.
- **Jira Automation.** A rule that fires when a work item is created asked the Taughtly agent to look up the order named in the summary. The agent added its verified result to the new work item with no one involved.

## What we learned

- **Choosing the agent matters.** The general Rovo agent doesn't use taught skills and looks for the order in Jira instead. People have to pick the Taughtly agent at the top of the chat, so the judge guide says so first.
- **Split the work between Rovo and fixed steps.** Rovo asks for inputs and shows the approval card. The website is left to the tested steps, so a run either passes its checks and gives an answer, or says it failed. It never fills a gap with a guess.
- **A description needs a real example.** When we described a skill without an example order number, Rovo left it out, and the action had to ask for one. A real value is what lets Taughtly find the right field on the page.

## What's next for Taughtly

Describing skills for pages that need JavaScript or a form submission, sign-in with two-factor codes and single sign-on, and a Chrome Web Store listing for the recorder.

**Limits today:**

- The video shows the default: skills that only read. A skill can also send one change per run, and a person approves that exact change every time.
- Sign-in works with a plain username and password form. Two-factor codes, "remember me" and single sign-on stop and hand over to a person. A skill that sends a change can't sign in. Uninstalling the app doesn't yet delete stored logins.
- A skill can send at most one change per run, and only after a person approves it. Payments, deletes, sign-ins and uploads are refused. Tests send changes for real only on our practice site; on other sites they stop before sending.
- The cloud browser has a free allowance of 10 minutes a day, shared by everyone who tries the app. It starts again at 00:00 UTC.
- The recorder isn't in the Chrome Web Store yet, so you load it by hand.
- Only the practice site has been tested from start to finish. A site that changes its layout needs a new recording.
- Rovo needs a Jira site with Rovo turned on.
- A proof link works for 7 days, so the link in a Jira comment stops working after that. The comment keeps the result, source, time and run ID. The picture is deleted with its run after 30 days.

---

## How it meets the technology requirement

> Taughtly is a Forge app that works with Jira, Jira Service Management and Rovo. Its manifest declares jira:globalPage (the skill library, editor, tests and versions), rovo:agent (the Taughtly agent), rovo:skill (its instructions), rovo:mcp (its tools for MCP clients), eight action modules, a scheduled trigger for scheduled checks, and one Forge remote. Skills, their versions, test results and run records are kept in Forge storage. The agent acts as the signed-in person: it reads who they are from Jira and adds comments with their own permission, and on Jira Service Management requests it adds internal notes through the service desk API. Scheduled checks act as the person who set them up, and check that person's Jira permissions before every run. The Chrome recorder and the cloud browser sit outside Forge, because Forge can't open a website and click through it. The Forge remote signs each request between them.

## Bonus: best Rovo agent

> The Taughtly agent has no fixed list of tasks. Each time, it searches the skills that people on this Jira site have taught and published, so what it can do grows without a new version of the app.
>
> It asks for missing inputs and never guesses them. Running a skill and adding a comment both go through Rovo's approval card, where the person sees the exact order number or work item. It gives a result only when the run has finished and its checks passed, and names the web address it was read from and when. If a run fails or today's browser time is used up, it says that and gives no answer.
>
> To try it: open Rovo chat, choose **Taughtly** at the top, and send "What skills can I use?"

## Testing instructions

> About 10 minutes with the recorder, 5 without it. No credentials needed. The practice supplier site has made-up orders:
> PO-1001: Delivered, 2026-12-14
> PO-2002: In transit, 2026-12-29
> PO-3003: Delayed, 2027-01-08
>
> YOU NEED: a Jira Cloud site where you are an admin, with Rovo turned on, and Chrome 116 or later on a computer. Without Rovo you can do everything except part 3.
>
> 1. INSTALL
> Open the installation link above, choose your Jira site and accept. The app is for Jira only. Then open Apps > Taughtly in Jira. You see "Teach your first skill".
>
> 2. MAKE A SKILL (choose path A or B)
>
> Path A, without the recorder (2 minutes):
> 1. Choose Create skill, then Fill in a sample skill. It fills the form with "Check supplier order status".
> 2. At the bottom, choose Save and test.
> 3. Under Order number, enter PO-2002.
> 4. Under Expected results, enter PO-2002, In transit and 2026-12-29.
> 5. Choose Run test. A cloud browser opens the practice site. This can take up to a minute.
> 6. When it says "Test passed", choose Publish to this site.
>
> Path B, with the recorder (7 minutes). It isn't in the Chrome Web Store yet.
> 1. Download and unzip https://taughtly.devfunsho.me/taughtly-recorder.zip
> 2. In chrome://extensions, turn on Developer mode, choose Load unpacked and pick the unzipped folder that contains manifest.json.
> 3. In Jira, on the Taughtly page, choose Connect recorder, then Get code. The code works once, for 5 minutes.
> 4. Open https://supplier-demo.devfunsho.me/orders and click the Taughtly icon (it may be behind Chrome's puzzle piece). Choose Agree and continue, then Connect to Jira, enter the code and choose Connect.
> 5. Choose Start recording. If Chrome asks for access to the site, choose Allow.
> 6. Type PO-1001 and click Find order.
> 7. Choose Mark the result and click PO-1001 in the list of results. Choose Mark another result and click Delivered.
> 8. Choose Stop. Enter the task name "Look up a supplier order" and choose Send to Taughtly.
> 9. In Jira, under Your recordings, choose Create skill.
> 10. Tick "Ask for 'Order number' each time." Tick any other listed points that are right. Choose Save and test.
> 11. Under Order number, enter PO-2002. Under Expected results, enter PO-2002 and In transit. Choose Run test.
> 12. When it says "Test passed", choose Publish to this site.
>
> 3. ASK ROVO
> 1. Open Rovo chat. At the top, choose the Taughtly agent first. The general Rovo agent doesn't use the skill and will look for the order in Jira.
> 2. Ask with your skill's name, without a number: "Check supplier order status" (path A) or "Look up a supplier order" (path B). If Rovo asks you to allow access, allow it and ask again. The agent asks for the order number.
> 3. Send PO-3003.
> 4. On the "Please review" card for Run skill, choose Confirm selected.
> 5. The answer is "Delayed", with the address it was read from, the time, and a link to a picture of the page.
> No Rovo? In the skill library, choose Run beside the skill and enter PO-3003.
>
> 4. ADD THE ANSWER TO A WORK ITEM
> 1. In the same chat, send "Add that result to KEY-1", with the key of one of your work items.
> 2. The agent says who may see the comment. Choose Confirm selected.
> 3. The work item has a new comment with the status, order number, source, time and run ID. On a Jira Service Management request it is an internal note.
> Without Rovo, use "Add this result to a work item" below the result.
>
> IF SOMETHING IS DIFFERENT
> - "Today's cloud browser allowance is used up": all testers share 10 free browser minutes a day. Nothing was opened. It resets at 00:00 UTC. A lookup uses about 3 seconds.
> - "Still running" in Rovo: another run has the browser. Ask "Is it finished?" Don't start it again.
> - Rovo can't find the order: you are talking to the general Rovo agent. Choose Taughtly at the top.
> - Rovo asks which skill you mean: you made both. Name one.
>
> OPTIONAL: MCP
> A site admin turns on Taughtly's MCP tools under Connected apps. An MCP client connected to Atlassian's remote MCP server can then call discover-skills and run-skill. We tested this with Claude Code on our development install.
>
> Questions: hello@devfunsho.me

## New or existing project

> New. The first commit is from 21 December 2026, inside the submission period.

## Pictures

Upload them in this order. Texts and sizes are in the [picture list](pictures/README.md).

## What was checked, and how

| Fact | Source | Confirmed? |
|---|---|---|
| Deadline 22 December, 12:00 Pacific | Several listings, and two entrants' notes from the rules page | Not on the page itself |
| Five criteria at 20% each: technological implementation, design, potential impact, innovation, presentation | Same | Not on the page itself |
| Ties are decided by those criteria, in that order | Same | Not on the page itself |
| Installation link with setup instructions; category; a write-up per bonus prize; everything in English | Same | Not on the page itself |
| Video public on YouTube, under 5 minutes, no copyrighted music or third-party trademarks without permission | Same | Not on the page itself |
| Judges needn't watch past 3 minutes | Two sources say 3, one says 5 | Conflict. The video is 2:06, so both are fine |
| One submission can win one category prize and one bonus prize | Two sources | Not on the page itself |
| Thumbnail: JPG, PNG or GIF, up to 5 MB, 3:2 | [Devpost help](https://help.devpost.com/article/126-taking-screenshots-or-image-gallery) | Yes, for Devpost in general |

The owner should open the [rules](https://codegeist2026.devpost.com/rules) once and compare this table. Two more things to look for: whether the form asks how AI tools were used, and whether the app must stay available until judging ends on 3 February 2027.
