# Video script

> Shot list, words and setup for the Codegeist 2026 video. Total: 2 minutes 55 seconds. Part of the [submission](submission.md).

The limit is under 5 minutes. Two people who read the rules say that judges needn't watch past 3, so the whole story fits before that.

You record the screen in shots 1, 3 to 11. The title card (2), the "how it works" card (12) and the end card (13) are already made. Record the screen first, without talking. Then record the words, one short file per shot.

## Before you record

**A clean Chrome, so your name and picture stay out**

1. In Chrome, make a new profile called `Demo`. Don't sign in to Google. Hide the bookmarks bar.
2. Load the **development** recorder. Its card must show version 0.2.2. In `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and pick this folder:

   `~/.t3/projects/taughtly/apps/browser-extension/.output/taughtly-recorder`

   In the folder window, press Cmd+Shift+G and paste that line. The folder `.t3` is hidden.

   Don't use the zip from the website: it talks to the production app, not to the demo site. Then pin the icon.
3. Sign in to the demo Jira site. Open **Apps > Taughtly**, choose **Connect recorder > Get code**, and enter the code in the recorder. This lasts 24 hours.
4. Jira still shows your name and picture at the top right, on the request and beside the comment. Leave them. I cover them with a solid bar in the edit.

**Screen**

5. Set macOS to light mode, turn on Do Not Disturb, and close other tabs.
6. In Jira, close the left sidebar with the button at the top left. It lists other companies' apps and logos, and the contest forbids showing those without permission. Open it only to choose **Taughtly**, before you film.
7. Make the window 1440 x 810, which has the video's shape. Paste this in Terminal:

   ```sh
   osascript -e 'tell application "Google Chrome" to set bounds of front window to {0, 40, 1440, 850}'
   ```

8. Press Cmd+Shift+5, choose **Record Selected Portion**, and drag the frame around the window. Keep the same frame for every shot. Under **Options**, turn on **Show Mouse Clicks**.

**Data**

9. Raise a new customer request from the service project's customer portal, as you did for SECOPS-165. Summary: `Where is our order PO-3003?` Write down its key. Below it is called `KEY`. It must have no comments.
10. Delete the old "Look up a supplier order" in the Taughtly library just before you start. With two skills of the same name, Rovo asks which one you mean. Delete it again before every new full take.
11. Under **Connect recorder > Your recordings**, delete old recordings, so the list shows one.

**Browser time.** Each full take uses two cloud browser runs. All runs share 10 free minutes a day, which start again at 00:00 UTC. That is enough for many takes, but don't repeat shots 7 or 9 without need. If Taughtly says the time is used up, record the other shots and come back after 00:00 UTC.

**Waiting.** A run usually takes 10 to 50 seconds. Keep recording while you wait. I cut the wait and show the words "Waiting time cut", so nobody thinks it was instant.

## The shots

Move the mouse slowly. Hold still for two seconds at the start and the end of each shot. Extra time is easy to cut.

### 1. The question (0:00, 10 seconds)

**Do:** Open `KEY` in Jira. Keep the summary, "Where is our order PO-3003?", in view. Don't scroll.

**Say:** "A customer asks: where is my order? The answer is on a supplier's website. So a person looks it up. Every time."

### 2. Title card (0:10, 5 seconds)

**Do:** Nothing. The card is made.

**Say:** "This is Taughtly. Do a task once. Then just ask for it."

### 3. Record (0:15, 17 seconds)

**Do:** Open <https://supplier-demo.devfunsho.me/orders> and click the Taughtly icon *before* you start filming. Then:
1. Choose **Start recording**. Choose **Allow** if Chrome asks.
2. Type `PO-1001`.
3. Click **Find order**.

**Say:** "This is a practice site, with made-up orders. I press Start, and I do the task once. I type an order number. I click Find order. Taughtly writes down each step."

### 4. Mark the result (0:32, 14 seconds)

**Do:**
1. Choose **Mark the result**, then click `PO-1001` in the results on the page, not in the search box.
2. Choose **Mark another result**, then click `Delivered`.

**Say:** "Now I mark the result. First, the order number. Then, the delivery status. So Taughtly knows what the answer is."

### 5. Check and send (0:46, 12 seconds)

**Do:**
1. Choose **Stop**. The panel says "Check your steps".
2. In **Task name**, type `Look up a supplier order`.
3. Choose **Send to Taughtly**. Wait for "Sent to Taughtly".

**Say:** "I stop, and I check the steps. Nothing leaves my browser until I press Send."

### 6. Create the skill (0:58, 17 seconds)

**Do:**
1. In Jira, start on **Apps > Taughtly > Connect recorder**. Under **Your recordings**, choose **Create skill**.
2. Point at "Ask for “Order number” each time." and tick it.
3. Scroll slowly to the bottom and choose **Save and test**.

If more than one point is listed, read each one and tick it if it is right. Our rehearsal showed only this one.

**Say:** "In Jira, I open the recording and choose Create skill. The order number is now an input. So next time, it can be a different order. I check this, and I save."

### 7. Test (1:15, 22 seconds)

**Do:**
1. Under **Order number**, type `PO-2002`.
2. Under **Expected results**, type `PO-2002` for **Order number** and `In transit` for **Delivery status**.
3. Choose **Run test**. Keep filming until you see "Test passed".

**Say:** "A new skill must pass a test. I use a different order, and I type the answer that I expect. A cloud browser opens the site and does the steps. The answer is the same. The test passed."

### 8. Publish (1:37, 9 seconds)

**Do:** Choose **Publish to this site**. Wait for "Published “Look up a supplier order”. Rovo can run it now."

**Say:** "Now I publish it. People on this Jira site can use it. I did not write any code."

### 9. Ask Rovo (1:46, 21 seconds)

**Do:**
1. Open Rovo chat and start a new chat. **At the top, choose the Taughtly agent.** The general Rovo agent doesn't use our skill. Film this choice.
2. Send `Look up a supplier order`. Wait until it asks for the order number.
3. Send `PO-3003`.
4. Rovo shows a card, "Please review", with **Run skill** and the order number. Choose **Confirm selected**.

If Rovo asks you to allow access, do that before filming, then start a new chat.

**Say:** "I open Rovo, and I choose the Taughtly agent. I ask for a supplier order. It does not guess. It asks for the order number. I give a third order, and I approve the run."

### 10. The answer (2:07, 12 seconds)

**Do:** Keep filming the same chat until the answer shows "Delayed" and the source address. Hold for four seconds.

**Say:** "The cloud browser looks it up. This order is delayed. And Rovo shows where the answer comes from."

### 11. Internal note (2:19, 19 seconds)

**Do:**
1. In the same chat, send `Add that result to KEY`, with the real key.
2. The agent first says that customers may see the comment if Jira doesn't make it internal. That is expected. On the card **Add result to work item**, choose **Confirm selected**.
3. Wait until it says that the result was added as an internal comment and customers can't see it.
4. Open `KEY`, reload it and scroll to the note. The lock, the yellow background and the lines "Source", "Read" and "Run" must be in view.

**Say:** "Now I add the answer to the customer's request. Rovo asks me first. And here is the note in Jira. It is an internal note, so the customer can't see it."

If the answer says "normal comment" instead, don't use the take. `KEY` is then not a real customer request.

### 12. How it works (2:38, 12 seconds)

**Do:** Nothing. The card is made.

**Say:** "Taughtly runs on Atlassian Forge. The steps run in a cloud browser. Today, skills can only read. They can't change a website."

### 13. End card (2:50, 5 seconds)

**Do:** Nothing. The card is made.

**Say:** "Taughtly. Do a task once. Then just ask for it."

## Recording the words

- Use a quiet room and keep the microphone a hand's width away. Voice Memos on a phone is good enough.
- Make one file per shot. Read the line twice in each file, and I pick the better one.
- Speak slowly and stop at each full stop. Each line has room to spare.
- Say **Taughtly** as "TAWT-lee". Read PO numbers only on screen, not aloud.
- The captions show the same words, so an accent is not a problem.

## Files to give me

Any video format works. Name the files by shot, and don't trim or resize them. Long files are fine.

| Screen | Voice |
|---|---|
| `01-question.mov` | `01.m4a` |
| `03-record.mov` | `02.m4a` |
| `04-mark.mov` | `03.m4a` |
| `05-send.mov` | `04.m4a` |
| `06-create.mov` | `05.m4a` |
| `07-test.mov` | `06.m4a` |
| `08-publish.mov` | `07.m4a` |
| `09-ask.mov` | `08.m4a` |
| `10-answer.mov` | `09.m4a` |
| `11-note.mov` | `10.m4a` to `13.m4a` |

One long take is also fine. Shots 3 to 5, 6 to 8 and 9 to 11 follow on from each other. In that case, send the file and I find the cuts.

## What we must not say or show

- That the Chrome Web Store, Edge or the Marketplace has Taughtly. None of them do.
- Customers, saved hours, or any other number we haven't measured.
- That other AI tools have used our MCP tools. Nobody has tested that.
- Your name, email address or picture.
