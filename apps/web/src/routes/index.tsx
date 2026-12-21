import { createFileRoute, Link } from '@tanstack/react-router';
import recorder from '../assets/recorder.png';
import recorderDark from '../assets/recorder-dark.png';
import { Page, Section } from '../components/Page';
import { pageHead } from '../site';

export const Route = createFileRoute('/')({
  head: () =>
    pageHead(
      'Taughtly',
      'Taughtly Recorder is a Chrome extension that writes down the steps of a browser task while you do it.',
    ),
  component: Home,
});

/** Title on the left, text on the right. */
const ROW =
  'grid gap-x-16 gap-y-3 md:grid-cols-[1fr_1.6fr] [&>h2]:text-3xl [&>h2]:tracking-[-0.02em]';

function Home() {
  return (
    <Page>
      <h1 className="title text-[2.5rem] sm:text-7xl">
        <span className="block">Show a task once.</span> Get it as written steps.
      </h1>
      <p className="mt-6 max-w-[56ch] text-xl text-ink-soft">
        Taughtly Recorder is a Chrome extension. Do a task on a website as you normally would, and
        it writes down what you clicked, what you typed and the result you were after.
      </p>
      <p className="mt-4 text-[0.9375rem] text-ink-soft">
        Taughtly is in development. A Chrome Web Store listing is planned.
      </p>
      <div className="mt-12 rounded-card border border-line-strong bg-surface p-1.5">
        <picture>
          <source srcSet={recorderDark} media="(prefers-color-scheme: dark)" />
          <img
            src={recorder}
            width={1280}
            height={800}
            alt="A sample shop shows an order with its delivery date outlined. Beside it, the recorder lists five steps, from opening the orders page to pressing Find order, and asks for the result to be marked."
            className="h-auto w-full rounded-chip"
          />
        </picture>
      </div>
      <Section id="use" title="Use the steps" className={ROW}>
        <div className="prose">
          <p>
            Copy them into a guide, a ticket or a message. Each step names the button or field as it
            appears on the page, so someone else can follow along.
          </p>
          <p>
            You can also send a recording to Taughtly in Jira. We are building that part so AI
            agents can carry out the tasks you have shown.
          </p>
        </div>
      </Section>
      <Section id="choose" title="Choose what it sees" className={ROW}>
        <div className="prose">
          <p>
            It records one tab, on the site you choose, and only until you press Stop. Sign-in pages
            are skipped. Card numbers and email addresses are covered before a step is saved, like
            this: <span className="covered">email</span>
          </p>
          <p>
            Nothing leaves your browser until you have checked the steps and pressed Send. Read
            exactly <Link to="/privacy">what is collected and for how long</Link>.
          </p>
        </div>
      </Section>
      <p className="prose mt-16 max-w-[70ch] text-[0.9375rem] text-ink-soft">
        Taughtly Recorder’s use of information received from Google APIs will adhere to the{' '}
        <a href="https://developer.chrome.com/docs/webstore/program-policies/policies">
          Chrome Web Store User Data Policy
        </a>
        , including the Limited Use requirements.
      </p>
    </Page>
  );
}
