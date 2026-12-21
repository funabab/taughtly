# Install Taughtly Recorder

> For people trying Taughtly before it is in a store. A Chrome Web Store listing is planned. Part of the [Taughtly docs](README.md).

You need Google Chrome 116 or later on a computer. It takes about three minutes.

## Install

1. Download [the recorder](https://taughtly.devfunsho.me/taughtly-recorder.zip), or use the zip you were given.
2. Unzip it. On a Mac, double-click it. On Windows, right-click it and choose **Extract All**.
3. Put the unzipped folder somewhere it can stay, such as Documents. Chrome runs the extension from that folder, so moving or deleting it breaks the extension.
4. In Chrome, type `chrome://extensions` in the address bar and press Enter.
5. Turn on **Developer mode** in the top right corner.
6. Click **Load unpacked** and choose the unzipped folder: the one that contains `manifest.json`.
7. Click the puzzle piece next to the address bar, then the pin beside **Taughtly Recorder**.

## Connect it to Jira

You can record and copy steps without this. Connect only to send recordings to Taughtly.

1. In Jira, open **Apps**, then **Taughtly**, and choose **Connect recorder**.
2. Choose **Get code**. The code works once, for 5 minutes.
3. Click the Taughtly icon in Chrome, read the first screen and choose **Agree and continue**.
4. Choose **Connect to Jira**, enter the code and choose **Connect**.

The connection ends after 24 hours. Get a new code to connect again.

## Make your first recording

1. Open the web page where a task starts, for example an order search. Sign in first if the site needs it.
2. Click the Taughtly icon, then **Start recording**. Choose **Allow** if Chrome asks for access to the site.
3. Do the task as usual. Each step appears in the side panel.
4. When you see the answer, choose **Mark the result**, then click it on the page or drag over it. The panel says "Result marked" and shows the value. A recording without a result can't become a skill.
5. Choose **Stop**. Check the steps, and hide or delete anything you don't want to share.
6. Give the task a name, then choose **Send to Taughtly**. **Copy** puts the steps on your clipboard instead.

Nothing leaves your browser until you choose Send.

## Remove it

1. To end the connection, click the Taughtly icon, then the name of your Jira site, then **Disconnect**.
2. Open `chrome://extensions` and choose **Remove** on Taughtly Recorder. This deletes everything it kept in Chrome.
3. Delete the unzipped folder and the zip file.

Recordings you sent are deleted from Taughtly 7 days after you sent them.

## If something goes wrong

| You see | Do this |
|---|---|
| "Manifest file is missing or unreadable" | You chose the wrong folder. Choose the one that contains `manifest.json`. |
| "Choose a page" | Go to the page you want to record, then click the Taughtly icon again. |
| "This page can't be recorded" | Chrome protects its own pages and the Chrome Web Store. Use an ordinary website. |
| "Not recording" on a sign-in page | This is intended. Sign in and recording continues. |
| "That code is wrong, already used or older than 5 minutes" | Get a new code in Jira. |
| "Nothing marked" | The message says why. Marking stays on, so click the value itself. |
| "No result marked" after you choose Stop | Choose **Mark the result** to go back to the page. Your steps are kept, but its tab must still be open. |
| A step is missing | Embedded frames, new tabs and other sites are not recorded. The step list says so where it can. |
