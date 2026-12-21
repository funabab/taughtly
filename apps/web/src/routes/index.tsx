import { createFileRoute, Link } from '@tanstack/react-router';
import recorder from '../assets/recorder.png';
import { Page } from '../components/Page';
import { pageHead } from '../site';

export const Route = createFileRoute('/')({
  head: () =>
    pageHead(
      'Taughtly',
      'Taughtly Recorder is a Chrome extension that writes down the steps of a browser task while you do it.',
    ),
  component: Home,
});

function Home() {
  return (
    <Page>
      <h1 className="text-4xl leading-[1.08] font-bold sm:text-6xl">
        <span className="block">Show a task once.</span> Get it as written steps.
      </h1>
      <p className="mt-5 max-w-[60ch] text-xl">
        Taughtly Recorder is a Chrome extension. Do a task on a website as you normally would, and
        it writes down what you clicked, what you typed and the result you were after.
      </p>
      <p className="mt-3 text-ink-soft">
        Taughtly is in development. A Chrome Web Store listing is planned.
      </p>
      <img
        src={recorder}
        width={1280}
        height={800}
        alt="A sample shop shows an order with its delivery date outlined. Beside it, the recorder lists five steps, from opening the orders page to pressing Find order, and asks for the result to be marked."
        className="mt-10 h-auto w-full rounded-lg border border-line-strong"
      />
      <div className="prose mt-16 grid gap-x-16 gap-y-12 md:grid-cols-2">
        <section className="mt-0!">
          <h2>Use the steps</h2>
          <p>
            Copy them into a guide, a ticket or a message. Each step names the button or field as it
            appears on the page, so someone else can follow along.
          </p>
          <p>
            You can also send a recording to Taughtly in Jira. We are building that part so AI
            agents can carry out the tasks you have shown.
          </p>
        </section>
        <section className="mt-0!">
          <h2>Choose what it sees</h2>
          <p>
            It records one tab, on the site you choose, and only until you press Stop. Sign-in pages
            are skipped. Card numbers and email addresses are covered before a step is saved, like
            this: <span className="covered">email</span>
          </p>
          <p>
            Nothing leaves your browser until you have checked the steps and pressed Send. Read
            exactly <Link to="/privacy">what is collected and for how long</Link>.
          </p>
        </section>
      </div>
      <p className="mt-16 max-w-[70ch] text-ink-soft">
        Taughtly Recorder’s use of information received from Google APIs will adhere to the{' '}
        <a
          className="underline"
          href="https://developer.chrome.com/docs/webstore/program-policies/policies"
        >
          Chrome Web Store User Data Policy
        </a>
        , including the Limited Use requirements.
      </p>
    </Page>
  );
}
