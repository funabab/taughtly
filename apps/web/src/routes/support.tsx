import { createFileRoute, Link } from '@tanstack/react-router';
import { Article, SupportAddress } from '../components/Page';
import { pageHead } from '../site';

export const Route = createFileRoute('/support')({
  head: () => pageHead('Support', 'Help with Taughtly Recorder and Taughtly for Jira.'),
  component: Support,
});

const sections = [
  {
    id: 'recording',
    title: 'Recording',
    body: (
      <>
        <h3>The panel says “Choose a page”</h3>
        <p>
          Go to the page where the task starts, then click the Taughtly icon again. If you can’t see
          the icon, open the puzzle piece next to the address bar.
        </p>
        <h3>The page can’t be recorded</h3>
        <p>
          Chrome protects its own pages and the Chrome Web Store. Taughtly also refuses sites that
          don’t use https.
        </p>
        <h3>It says “Not recording”</h3>
        <p>
          On a sign-in page this is intended, and recording continues once you are past it. If you
          moved to another site, go back, or click the Taughtly icon to add that site.
        </p>
        <h3>A step is missing</h3>
        <p>
          Content embedded from elsewhere, new tabs and values filled in by your browser are not
          recorded. Type those values yourself, or add a note to the step before.
        </p>
      </>
    ),
  },
  {
    id: 'jira',
    title: 'Connecting to Jira',
    body: (
      <>
        <h3>Where do I get a code?</h3>
        <p>
          In Jira, open <strong>Apps</strong>, then <strong>Taughtly</strong>, and choose{' '}
          <strong>Connect recorder</strong>. If Taughtly isn’t there, your Jira admin has to install
          it first. You can record and copy steps without it.
        </p>
        <h3>The code is refused</h3>
        <p>A code works once, for 5 minutes, and only the newest one counts. Get a new one.</p>
        <h3>I have to connect again</h3>
        <p>For your safety, each connection ends after 24 hours.</p>
        <h3>Sending fails</h3>
        <p>
          Your steps are still in the panel, so you can send again. If Taughtly found something that
          looks like a password or key, hide or delete that step first.
        </p>
      </>
    ),
  },
  {
    id: 'delete',
    title: 'Deleting your data',
    body: (
      <>
        <p>
          Right after sending, choose <strong>Delete it now</strong> in the recorder. Otherwise a
          recording is deleted after 7 days. To delete everything in Chrome, open{' '}
          <code>chrome://extensions</code> and remove Taughtly Recorder.
        </p>
        <p>
          The <Link to="/privacy">privacy policy</Link> lists everything we keep.
        </p>
      </>
    ),
  },
  {
    id: 'contact',
    title: 'Contact us',
    body: (
      <>
        <p>
          Write to <SupportAddress />. Say what you did, what you saw and which version you have.
          The version is on <code>chrome://extensions</code>. Please don’t send passwords or
          customer data.
        </p>
        <h3>Reporting a security problem</h3>
        <p>
          Use the same address with “Security” in the subject, and give us time to fix it before you
          tell others.
        </p>
      </>
    ),
  },
];

function Support() {
  return (
    <Article
      title="Support"
      intro={<p>Answers to common problems with Taughtly Recorder, and how to reach us.</p>}
      sections={sections}
    />
  );
}
