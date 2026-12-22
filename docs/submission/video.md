# Video script

> Words, shot list and setup for the Codegeist 2026 video. About 2 minutes 50 seconds. Part of the [submission](submission.md). The [video project](video/README.md) turns it into the film.

The limit is under 5 minutes. Two people who read the rules say that judges needn't watch past 3, so the whole story fits before that.

The owner reads the words on camera or over the screens. The product screens are recorded in the owner's Chrome by the agent doing the edit. The public name is Funabab.

## The words

Nine parts. Parts 1, 2, 8 and 9 are on camera. Parts 3 to 7 are spoken over the product screens. A small picture of the speaker may show in a corner during them.

### 1. The problem · on camera · about 20 s

"Every support team has tasks like this. A customer asks: where is my order? The answer is on a supplier's website. So someone opens it, types the order number, reads the status, and copies it back into Jira. Every single time. AI agents could do this for us. But first, someone has to teach them. And today, that means writing code."

Screen: the customer request in Jira (shot 1) shows briefly during "A customer asks".

### 2. The idea · on camera · about 6 s

"This is Taughtly. Do a task once. Then just ask for it."

Then the title card.

### 3. Record · over the screen · about 20 s

"I open the supplier's website and press Start. Then I do the task once, the normal way. I type an order number, and I click Find order. Then I mark the answer: the order number, and the delivery status. When I stop, I check every step. Nothing leaves my browser until I press Send."

Screens: shots 3, 4 and 5.

### 4. Create and test · over the screen · about 30 s

"In Jira, Taughtly turns my recording into a skill. The order number I typed becomes an input, so the skill works for any order. Before anyone can use it, the skill must pass a test. I give it a different order, and the answer I expect. A cloud browser opens the website and repeats my steps. The answer matches. The test passed."

Screens: shots 6 and 7.

### 5. Publish · over the screen · about 7 s

"Now I publish it to this Jira site. I didn't write a single line of code."

Screen: shot 8.

### 6. Ask Rovo · over the screen · about 25 s

"Now anyone on the team can ask for it. I open Rovo and choose the Taughtly agent. I ask about a supplier order. It doesn't guess. It asks me for the order number. I approve the run. The cloud browser looks it up. This order is delayed."

Screens: shots 9 and 10.

### 7. Back to the customer · over the screen · about 18 s

"Then I ask Rovo to add the answer to the customer's request. It asks me first. And here it is in Jira, as an internal note. The customer can't see it. The team can, with the source and the time it was read."

Screen: shot 11.

### 8. How it works · on camera · about 20 s

"Taughtly runs on Atlassian Forge, with Rovo and a cloud browser. Every skill is tested before it's published, and every result records where it came from. Today, skills can only read websites. They never change anything. That's on purpose, so it's safe to try."

The "how it works" card shows beside the speaker.

### 9. Close · on camera · about 12 s

"Your team already knows how to do these tasks. With Taughtly, they show it once, and then they just ask. Taughtly. Do a task once. Then just ask for it."

Then the end card.

## Recording the talking head

- Film in landscape, 16:9, at eye level, with the light in front of you. A plain wall behind you is best. Phone or webcam is fine.
- Use a quiet room. Keep the microphone a hand's width away if you have one.
- Make one file per part. Read the part twice in the same file, with a short pause between. The better take is chosen in the edit.
- For parts 3 to 7, still face the camera. Your face may show small in a corner.
- Speak slowly and stop at each full stop. Say **Taughtly** as "TAWT-lee".
- Captions show the same words, so an accent is not a problem. If you change a word, say so, and the captions follow.
- Don't show other screens, mail or anything personal behind you.

Put the files here, named by part, untrimmed. Any video format works:

```
docs/submission/video/assets/talking-head/
  1-problem.mov
  2-idea.mov
  3-record.mov
  4-create-and-test.mov
  5-publish.mov
  6-ask-rovo.mov
  7-back-to-the-customer.mov
  8-how-it-works.mov
  9-close.mov
```

Git ignores that folder.

The owner recorded all nine parts in one take instead, `Taughtly-Studio.mp4`, read once each. The transcription models heard "can see it" in part 7; the owner confirmed they said "can't", and the captions say so.

## The screens

Recorded in the owner's Chrome through Chrome DevTools, as a page of 1440 x 810 in light mode. The recorder's side panel is recorded as its own page at the same time and shown beside the website. Clicks are drawn in the edit.

### Before each full take

- The development recorder, 0.2.2, is loaded and paired on the demo site (**Apps > Taughtly > Connect recorder > Get code**).
- In the Taughtly library, delete "Look up a supplier order". With two skills of the same name, Rovo asks which one you mean.
- Under **Connect recorder > Your recordings**, delete old recordings.
- Raise a fresh customer request in the SECOPS customer portal with the summary `Where is our order PO-3003?`. Below it is `KEY`. It has no comments.
- Jira's left sidebar is closed. It lists other companies' apps and logos.

**Browser time.** A full take uses two cloud browser runs, the test and the Rovo answer. All runs share 10 free minutes a day, which start again at 00:00 UTC. Rehearse clicks without running, and run only in real takes.

**Waiting.** A run takes 10 to 50 seconds. The edit cuts the wait and shows "Waiting time cut".

### 1. The question

Open `KEY` in Jira. Keep the summary, "Where is our order PO-3003?", in view.

### 3. Record

On <https://supplier-demo.devfunsho.me/orders>, open the recorder. Choose **Start recording**. Type `PO-1001`. Click **Find order**.

### 4. Mark the result

Choose **Mark the result**, then click `PO-1001` in the results, not in the search box. Choose **Mark another result**, then click `Delivered`.

### 5. Check and send

Choose **Stop**. The panel says "Check your steps". In **Task name**, type `Look up a supplier order`. Choose **Send to Taughtly** and wait for "Sent to Taughtly".

### 6. Create the skill

In Jira, open **Apps > Taughtly > Connect recorder**. Under **Your recordings**, choose **Create skill**. Tick "Ask for “Order number” each time." Scroll to the bottom and choose **Save and test**.

### 7. Test

Under **Order number**, type `PO-2002`. Under **Expected results**, type `PO-2002` for **Order number** and `In transit` for **Delivery status**. Choose **Run test** and wait for "Test passed".

### 8. Publish

Choose **Publish to this site**. Wait for "Published “Look up a supplier order”. Rovo can run it now."

### 9. Ask Rovo

Open Rovo chat and start a new chat. **At the top, choose the Taughtly agent**, on film. The general Rovo agent doesn't use our skill. Send `Look up a supplier order`. When it asks for the order number, send `PO-3003`. On the card "Please review", choose **Confirm selected**.

### 10. The answer

Keep the same chat until the answer shows "Delayed". Hold for four seconds. Rovo sometimes leaves the source out of its reply, so the words don't promise it here; the internal note in shot 11 always shows it.

### 11. Internal note

Send `Add that result to KEY`, with the real key. The agent first says that customers may see the comment if Jira doesn't make it internal. That is expected. On the card **Add result to work item**, choose **Confirm selected**. Wait until it says the result was added as an internal comment. Open `KEY`, reload, and scroll to the note. The lock, the yellow background and the lines "Source", "Read" and "Run" must be in view.

If the answer says "normal comment", don't use the take. `KEY` is then not a real customer request.

## What we must not say or show

- That the Chrome Web Store, Edge or the Marketplace has Taughtly. None of them do.
- Customers, saved hours, or any other number we haven't measured.
- That other AI tools have used our MCP tools. Nobody has tested that.
- The owner's email address or account picture, or their name anywhere but the lower third ("Funsho Abdullahi, Builder, Taughtly"). Jira shows the name and picture at the top right, on the request, in the details and beside the comment: the edit covers them.
- Other companies' logos, as in Jira's sidebar.
- A result that didn't come from a real run. Every cut that hides waiting says "Waiting time cut".
