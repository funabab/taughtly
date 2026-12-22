# Try Taughtly

> The shortest path for a judge. About 10 minutes with the recorder, 5 without it. Part of the [submission](submission.md).

Taughtly turns a web task you do once into a tested skill that Rovo can run. You will use a practice supplier site with made-up orders:

| Order | Delivery status | Expected delivery |
|---|---|---|
| PO-1001 | Delivered | 2026-12-14 |
| PO-2002 | In transit | 2026-12-29 |
| PO-3003 | Delayed | 2027-01-08 |

**You need** a Jira Cloud site where you are an admin, with Rovo turned on, and Chrome 116 or later on a computer. Without Rovo you can still do everything except part 3.

## 1. Install the app

Open [Install Taughtly for Jira](https://developer.atlassian.com/console/install/e548f39a-0f03-48a1-94ff-c57feef5a63e?signature=AYABeGyy3w0W9zzXoRTpx9GNjnwAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBgb9Gk5aGrNTNIsLpHU5ixQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLDJgUBYaugLBUbuAAIBEIA77wi4DJVTGK%2FU2FdShtMR%2Bvqxni4S8OuttHfUfxJ7AdlQotVp56UhqrDZetcyViFYZfqzyJ3KCZa%2BjGQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE777NFbzbbYYzFlZlF9xDRAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMVgkY1VzL1O1mbhU4AgEQgDs%2BOO7jGURifDkh7NjFG001csh%2BxT05B8gzYAl18jBqJOYor9YfPYTtA2s%2BXG0VyYM5z4UC1hdrikySEQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd5S6ocdzQ940yw9f0zXxSUAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzEYH82RQKaIW%2BzKXcCARCAO3%2BqQkt639CwGj0b1JoSxyZyLdAVyZmZQeTTcGkSaIRwAg9Xv8sLuGfV%2F3CI3pnp14v2GxejNX70prWeAgAAAAAMAAAQAAAAAAAAAAAAAAAAAO9MX74Ca8XENZpnT7sI4Vr%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJXZEUG73z4abMBdW9iGZowPQGusfTeGC5QL2onzY%2Falt%2BDBqB3%2By16Erfiif83RFkfgqnsieFT8wHvaEBfk3%2FdxQo%3D&product=jira), choose your Jira site and accept. The app is for Jira only. Then open **Apps > Taughtly** in Jira. You see "Teach your first skill".

## 2. Make a skill

Choose one path. Both end with a published skill.

### Path A: without the recorder (2 minutes)

1. Choose **Create skill**, then **Fill in a sample skill**. It fills the form with a finished example, "Check supplier order status". You can read or change each step.
2. At the bottom, choose **Save and test**.
3. Under **Order number**, enter `PO-2002`.
4. Under **Expected results**, enter `PO-2002`, `In transit` and `2026-12-29`.
5. Choose **Run test**. A cloud browser opens the practice site. This can take up to a minute.
6. When it says "Test passed", choose **Publish to this site**.

### Path B: with the recorder (7 minutes)

**Load it.** It isn't in the Chrome Web Store yet.

1. Download and unzip [taughtly-recorder.zip](https://taughtly.devfunsho.me/taughtly-recorder.zip).
2. In `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and pick the unzipped folder that contains `manifest.json`.
3. In Jira, on the Taughtly page, choose **Connect recorder**, then **Get code**. The code works once, for 5 minutes.
4. Open the [practice site](https://supplier-demo.devfunsho.me/orders) and click the Taughtly icon. It may be behind Chrome's puzzle piece. Choose **Agree and continue**, then **Connect to Jira**, enter the code and choose **Connect**.

**Record.**

5. Choose **Start recording**. If Chrome asks for access to the site, choose **Allow**.
6. Type `PO-1001` and click **Find order**.
7. Choose **Mark the result** and click `PO-1001` in the list of results. Choose **Mark another result** and click `Delivered`.
8. Choose **Stop**. Enter the task name `Look up a supplier order` and choose **Send to Taughtly**.

**Create, test and publish.**

9. Go back to the Jira tab. Under **Your recordings**, choose **Create skill**.
10. Tick "Ask for “Order number” each time." If other points are listed, tick those that are right. Then choose **Save and test**.
11. Under **Order number**, enter `PO-2002`. Under **Expected results**, enter `PO-2002` and `In transit`. Choose **Run test**.
12. When it says "Test passed", choose **Publish to this site**.

To see a test fail, enter `Delivered` as the expected status. The skill can't be published then. Each try uses some of the shared browser time.

## 3. Ask Rovo

1. Open Rovo chat. **At the top, choose the Taughtly agent first.** The general Rovo agent doesn't use the skill and will look for the order in Jira.
2. Ask in the words of your skill's name, without a number: `Check supplier order status` for path A, or `Look up a supplier order` for path B. If Rovo asks you to allow access, allow it and ask again. The agent asks for the order number.
3. Send `PO-3003`.
4. On the "Please review" card for **Run skill**, choose **Confirm selected**.
5. The answer is "Delayed", with the address it was read from.

**No Rovo?** In the skill library, choose **Run** beside the skill and enter `PO-3003`.

## 4. Add the answer to a work item

1. In the same chat, send `Add that result to KEY-1`, with the key of one of your work items.
2. The agent says who may see the comment. Choose **Confirm selected** on the card.
3. Open the work item. It has one new comment with the status, the order number, the source, the time and the run ID.

On a customer request in Jira Service Management, the comment is an internal note. On other work items it is a normal comment. Without Rovo, use **Add this result to a work item** below the result.

## If something is different

| You see | What it means |
|---|---|
| "Today's cloud browser allowance is used up" | All testers share 10 free minutes a day. Nothing was opened. It starts again at 00:00 UTC. Recording, creating drafts and editing them still work, but tests and runs have to wait |
| "Still running" in Rovo | Another run has the browser. Ask "Is it finished?" Don't start it again |
| Rovo can't find the order, or asks which app stores it | You are talking to the general Rovo agent. Choose **Taughtly** at the top |
| Rovo asks which skill you mean | You made both. Name one of them |
| "That code is wrong, already used or older than 5 minutes" | Choose **Get code** again |
| "This page can't be recorded" | Go to the practice site, then click the Taughtly icon |

A lookup uses about 3 seconds of browser time.

## Limits today

Skills only read. They can't change a website, and they can't sign in. You can try another public search page that needs no sign-in, but we have tested only the practice site from start to finish.

## Remove it

In the skill library, delete the skill. In Jira's app settings, uninstall Taughtly. In `chrome://extensions`, remove the recorder.

Questions: [hello@devfunsho.me](mailto:hello@devfunsho.me)
