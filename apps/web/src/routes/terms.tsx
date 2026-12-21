import { createFileRoute, Link } from '@tanstack/react-router';
import { Article, Missing, SupportAddress } from '../components/Page';
import { GOVERNING_LAW, LEGAL_NAME, pageHead } from '../site';

export const Route = createFileRoute('/terms')({
  head: () =>
    pageHead('Terms of use', 'The terms for using Taughtly Recorder and Taughtly for Jira.'),
  component: Terms,
});

const sections = [
  {
    id: 'service',
    title: 'What you get',
    body: (
      <p>
        Taughtly Recorder writes down the steps of tasks you do in your browser. The Taughtly app
        for Jira keeps skills made from them. Taughtly is in development: features can change, stop
        working or be removed, and it is free of charge for now. We will tell you before we charge
        for anything.
      </p>
    ),
  },
  {
    id: 'your-part',
    title: 'Your part',
    body: (
      <>
        <p>Use Taughtly only where you are allowed to. In particular:</p>
        <ul>
          <li>record only sites and accounts you have permission to use, and follow their rules</li>
          <li>follow your employer’s rules about recording work and sharing it</li>
          <li>
            check each recording, and remove other people’s private details before you send it
          </li>
          <li>
            don’t use Taughtly to break into systems, get around their protections or break the law
          </li>
          <li>don’t overload the service or try to reach other people’s data</li>
        </ul>
      </>
    ),
  },
  {
    id: 'your-content',
    title: 'Your content',
    body: (
      <p>
        Your recordings and skills stay yours. You let us store and process them only to run
        Taughtly for you, as the <Link to="/privacy">privacy policy</Link> describes.
      </p>
    ),
  },
  {
    id: 'license',
    title: 'The software',
    body: (
      <p>
        The Taughtly code we publish is under the{' '}
        <a href="https://www.apache.org/licenses/LICENSE-2.0">Apache License 2.0</a>. That license
        covers the code. These terms cover the service we run.
      </p>
    ),
  },
  {
    id: 'liability',
    title: 'No guarantees',
    body: (
      <>
        <p>
          Taughtly is provided as it is. Recorded steps can be incomplete or wrong, so check them
          before you or an agent relies on them. We don’t promise that the service is always
          available or free of errors.
        </p>
        <p>
          As far as the law allows, we are not liable for indirect losses or for loss of data,
          profit or business. Nothing here limits rights that the law does not let us limit.
        </p>
      </>
    ),
  },
  {
    id: 'ending',
    title: 'Stopping',
    body: (
      <p>
        You can stop at any time by removing the extension and the Jira app. We can suspend access
        that harms the service or other people, or that breaks these terms.
      </p>
    ),
  },
  {
    id: 'legal',
    title: 'Contact, law and changes',
    body: (
      <p>
        These terms are between you and {LEGAL_NAME ?? <Missing>legal name to be added</Missing>},
        under the law of {GOVERNING_LAW ?? <Missing>country to be added</Missing>}. We will announce
        changes on this page before they apply. Questions go to <SupportAddress />.
      </p>
    ),
  },
];

function Terms() {
  return (
    <Article
      title="Terms of use"
      dated
      intro={
        <p>By using Taughtly Recorder or the Taughtly app for Jira, you agree to these terms.</p>
      }
      sections={sections}
    />
  );
}
