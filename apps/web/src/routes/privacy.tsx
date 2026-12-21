import { createFileRoute, Link } from '@tanstack/react-router';
import { Article, Missing, SupportAddress } from '../components/Page';
import { LEGAL_NAME, pageHead } from '../site';

export const Route = createFileRoute('/privacy')({
  head: () =>
    pageHead('Privacy policy', 'What Taughtly collects, where it goes and when it is deleted.'),
  component: Privacy,
});

const sections = [
  {
    id: 'recorder',
    title: 'What the recorder collects',
    body: (
      <>
        <p>
          The recorder works only after you press Start, in one tab, on a site you allowed. It
          notes:
        </p>
        <ul>
          <li>
            what you click, type, choose and switch on or off, with the names of those buttons and
            fields
          </li>
          <li>the address of each page you open there, without the values after a question mark</li>
          <li>the text of a result you mark</li>
          <li>when each step happened, counted from the start</li>
          <li>the task name, goal and notes you write</li>
        </ul>
        <p>
          It does not take pictures or video, and it does not read cookies, saved passwords, your
          browsing history or other tabs.
        </p>
        <h3>What it leaves out or covers</h3>
        <p>
          It stops on sign-in pages and while a password box is visible. Before a step is saved, it
          covers what looks like a password, a one-time code, a card number, a key, an email address
          or a phone number: <span className="covered">email</span>
        </p>
        <p>
          <strong>Automatic covering can miss things.</strong> Names, addresses and order details
          are kept as you typed them. Check the steps, and hide or delete anything you don’t want to
          share.
        </p>
      </>
    ),
  },
  {
    id: 'sending',
    title: 'When something leaves your browser',
    body: (
      <>
        <p>
          Steps stay in your browser until you press Send. If you never send them, we never receive
          them. Chrome clears them when you discard the recording or close the browser.
        </p>
        <p>
          To send, you connect the recorder to Jira with a code that works once. We then store your
          Atlassian account ID, the ID of your Taughtly installation, your Jira site’s address, the
          kind of browser and system, such as “Chrome on macOS”, the recorder’s ID, and when the
          connection was made and last used. The code and the connection key are stored only in a
          scrambled form that can’t be turned back.
        </p>
      </>
    ),
  },
  {
    id: 'jira-app',
    title: 'What the Jira app keeps',
    body: (
      <>
        <p>
          Skills you create are kept in Atlassian’s storage for your site, with your Atlassian
          account ID as their owner.
        </p>
        <p>
          When an agent such as Rovo uses Taughtly for you, the app keeps your account ID, which
          action was used, the outcome and the names of the skills it returned. That list does not
          include your search text or the values given to a skill. Atlassian handles the
          conversation itself under its own terms.
        </p>
      </>
    ),
  },
  {
    id: 'runs',
    title: 'When a skill runs',
    body: (
      <>
        <p>
          When you or your agent tests or runs a skill, a browser in our cloud service opens the
          websites in that skill and enters the values you gave. Those websites receive the values
          and handle them under their own terms.
        </p>
        <p>
          We store the skill, those values, the result, the address it was read from and your
          Atlassian account ID. The Jira app keeps its own record of the run, with the values you
          expected in a test. We don’t record video of the browser. If you ask for it, the result is
          added to a Jira work item as a comment, and stays there until someone deletes it.
        </p>
      </>
    ),
  },
  {
    id: 'use',
    title: 'How we use it',
    body: (
      <>
        <p>
          We use this data to show you your steps, to turn them into skills for you, to run those
          skills when asked, and to keep the service working and secure. Nothing else.
        </p>
        <ul>
          <li>We don’t sell it, use it for advertising or use it to judge credit.</li>
          <li>We don’t use it to train AI models.</li>
          <li>
            Nobody at Taughtly reads your recordings, unless you ask us to, or we must for security
            or to follow the law.
          </li>
        </ul>
        <p>
          Taughtly Recorder’s use of information received from Google APIs will adhere to the{' '}
          <a href="https://developer.chrome.com/docs/webstore/program-policies/policies">
            Chrome Web Store User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>
      </>
    ),
  },
  {
    id: 'retention',
    title: 'How long we keep it',
    body: (
      <>
        <table>
          <thead>
            <tr>
              <th scope="col">Data</th>
              <th scope="col">Deleted</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Steps in your browser</td>
              <td>When you send or discard them, or close Chrome</td>
            </tr>
            <tr>
              <td>Recordings you sent</td>
              <td>After 7 days, or when you delete them</td>
            </tr>
            <tr>
              <td>Recorder connections</td>
              <td>They end after 24 hours. The record of them is deleted 30 days later</td>
            </tr>
            <tr>
              <td>Skills</td>
              <td>When their owner deletes them</td>
            </tr>
            <tr>
              <td>Activity of agents in Jira</td>
              <td>After 30 days</td>
            </tr>
            <tr>
              <td>Runs, in the Jira app</td>
              <td>After 30 days</td>
            </tr>
            <tr>
              <td>Runs, in our cloud service</td>
              <td>Not deleted automatically yet. Ask us to delete them</td>
            </tr>
            <tr>
              <td>Technical logs, which can include your IP address and browser version</td>
              <td>After 7 days</td>
            </tr>
          </tbody>
        </table>
        <p>
          Our database provider keeps backups, so deleted recordings, connections and runs can be
          restored for up to 7 more days.
        </p>
      </>
    ),
  },
  {
    id: 'sharing',
    title: 'Who else handles it',
    body: (
      <>
        <ul>
          <li>
            <strong>Cloudflare</strong> runs our servers and the cloud browser, and stores
            recordings, connections and runs.
          </li>
          <li>
            <strong>Atlassian</strong> runs the Jira app and stores skills, agent activity and its
            record of runs.
          </li>
        </ul>
        <p>
          They may process it in countries other than yours. We share data with nobody else, unless
          the law requires it.
        </p>
      </>
    ),
  },
  {
    id: 'choices',
    title: 'Your choices',
    body: (
      <>
        <ul>
          <li>Delete a recording from the recorder right after sending it, or wait 7 days.</li>
          <li>End a connection from the recorder, or in Jira under Connect recorder.</li>
          <li>Remove the extension to delete everything it keeps in Chrome.</li>
          <li>
            Ask us for a copy of your data, or to correct or delete it: <SupportAddress />
          </li>
        </ul>
        <p>
          Depending on where you live, you may have more rights, including a complaint to your data
          protection authority.
        </p>
      </>
    ),
  },
  {
    id: 'contact',
    title: 'Contact and changes',
    body: (
      <>
        <p>
          {LEGAL_NAME ?? <Missing>legal name to be added</Missing>} is responsible for this data.
          Write to <SupportAddress />, or see <Link to="/support">support</Link>.
        </p>
        <p>
          If we change what we collect or how we use it, we will update this page first. We will ask
          you again in the recorder before a new kind of collection starts.
        </p>
      </>
    ),
  },
];

function Privacy() {
  return (
    <Article
      title="Privacy policy"
      dated
      intro={
        <p>
          This covers Taughtly Recorder, the Chrome extension, and the Taughtly app for Jira. In
          short: you choose what is recorded, you check it, and it reaches us only when you press
          Send.
        </p>
      }
      sections={sections}
    />
  );
}
