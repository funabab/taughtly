# Chrome Web Store listing

> Draft text and answers for the listing. Nothing has been submitted. Part of the [Taughtly docs](README.md).

Checked against the official pages for the [listing](https://developer.chrome.com/docs/webstore/cws-dashboard-listing), [privacy answers](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy), [images](https://developer.chrome.com/docs/webstore/images) and [Limited Use](https://developer.chrome.com/docs/webstore/program-policies/limited-use) on 2026-12-21.

## Before submitting

All but step 3 need the owner ([#7](https://github.com/funabab/taughtly/issues/7)).

1. Fill in `apps/web/src/site.ts`: support address, legal name, governing law and effective date. This removes the draft notice from the pages.
2. Have the privacy policy and terms reviewed. They make promises, such as not training AI models on recordings.
3. Add automatic deletion of finished cloud runs, then update the policy. It now says, truthfully, that they are not deleted. [Security](security.md) sets the limits.
4. Publish the pages at a public address ([#4](https://github.com/funabab/taughtly/issues/4)).
5. Choose the final address of the recording service. It is built into the extension, so a later change needs a new version.
6. Decide on Workers Paid before inviting the public. Large recordings go over the Free plan's CPU limit ([ADR 0008](adr/0008-capture-extension.md)).
7. Turn on 2-step verification for the publisher account.
8. Rebuild the zip with the final address, install it by following [the guide](install-recorder.md), then upload it.

## Store listing tab

| Field | Text |
|---|---|
| Title | Taughtly Recorder (from the manifest) |
| Summary | Record a browser task as clear written steps. You choose the site, review every step, then copy it or send it to Taughtly. (from the manifest) |
| Category | Workflow and planning. Pick the closest one offered |
| Language | English |
| Homepage | `<site>/` |
| Support | `<site>/support` |
| Mature content | No |

**Description**

> Show a task once and get it as written steps.
>
> Do a task on a website as you normally would. Taughtly Recorder writes down what you clicked, what you typed and the result you were after, using the names on the page.
>
> Use it to write a guide, hand over a routine task or explain a problem.
>
> How it works
> 1. Open the page where the task starts and click the Taughtly icon.
> 2. Press Start and do the task. The steps appear beside the page.
> 3. Mark the result, such as a delivery date.
> 4. Stop and check the steps. Hide or delete anything you don't want to share.
> 5. Copy the steps, or send them to Taughtly in Jira.
>
> What it sees
> - It records one tab, on the site you allow, and only until you press Stop.
> - It skips sign-in pages, and stops while a password box is visible.
> - It covers card numbers, keys, email addresses and phone numbers before saving a step. Automatic covering can miss things, so check the steps before you share them.
> - Nothing leaves your browser until you press Send.
>
> Copying steps needs no account. Sending them needs the Taughtly app on your Jira site. Recordings you send are deleted after 7 days.

**Pictures**, in `apps/browser-extension/store`. They show the real extension on a made-up shop.

| File | Size | Use |
|---|---|---|
| `1-record.png` to `4-you-choose.png` | 1280 x 800 | Screenshots, in this order |
| `tile-440x280.png` | 440 x 280 | Small promo tile |
| `public/icon/128.png` | 128 x 128 | Icon, already in the zip |

To take the screenshots again: `SHOTS=<folder> pnpm exec playwright test --project=extension shots`.

## Privacy tab

**Single purpose:** Record the steps of a task a person does on a website they choose, so they can review, copy or send those steps.

| Permission | Why it is needed |
|---|---|
| `activeTab` | Shows which site the current tab is on after the person clicks the icon, so the panel can offer to record it. |
| `scripting` | Adds the recording script to the page the person chose, after they press Start. |
| `sidePanel` | Shows the steps and the Pause and Stop buttons beside the page being recorded. |
| `storage` | Keeps the current recording, the person's consent and their Jira connection in Chrome. |
| Optional site access (`https://*/*`) | People record tasks on any website, so the sites can't be listed in advance. Nothing is granted at install. The extension asks for one site when the person presses Start, and gives the access back when recording ends. |

**Remote code:** No, I am not using remote code.

**Data collected.** Google's page does not list the data types, so match these to the names shown in the dashboard.

| Type | Answer | Reason |
|---|---|---|
| Personally identifiable information | Yes | Typed text can include names or addresses. |
| Web history | Yes | Addresses of pages opened during a recording, without query values. |
| User activity | Yes | Clicks, typing and choices during a recording. |
| Website content | Yes | Names of buttons and fields, and results the person marks. |
| Authentication information | No | Sign-in pages and password fields are not recorded. |
| Financial and payment information | No | Payment fields and card numbers are covered before saving. |
| Health, personal communications, location | No | Not collected on purpose. A person could type such details, and is asked to check the steps. |

**Certifications:** all three can be made truthfully. Data is not sold, not used for an unrelated purpose, and not used for credit decisions.

**Privacy policy:** `<site>/privacy`. It contains the Limited Use statement, and so does the home page.

## Test instructions for the reviewer

> No account is needed to test the main feature.
> 1. Open any https website with a form, such as a search page.
> 2. Click the Taughtly icon and choose "Agree and continue", then "Start recording". Allow access to the site.
> 3. Type in a field and press a button. The steps appear in the panel.
> 4. Choose "Stop", then "Copy".
>
> "Send to Taughtly" needs a one-use code from the Taughtly app in Jira, valid for 5 minutes.

Offer the reviewer a Jira test account only if they ask, because the code can't be prepared in advance.

## Microsoft Edge

The same zip should work, but nobody has tested it in Edge. Test it there before submitting to Edge Add-ons.
