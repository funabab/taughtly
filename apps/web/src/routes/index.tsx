import { createFileRoute } from '@tanstack/react-router';
import { Page } from '../components/Page';
import { Hero } from '../landing/Hero';
import { Latest } from '../landing/Latest';
import { Recording } from '../landing/Recording';
import { Ask, KnownAnswer } from '../landing/Story';
import { Contract, Control, Install } from '../landing/Trust';
import { pageHead } from '../site';

export const Route = createFileRoute('/')({
  head: () =>
    pageHead(
      'Taughtly',
      'Do a browser task once while Taughtly records it. It becomes a tested skill that anyone on your Jira site can ask Rovo to run.',
    ),
  component: Home,
});

function Home() {
  return (
    <Page>
      <Hero />
      <Recording />
      <KnownAnswer />
      <Ask />
      <Latest />
      <Control />
      <Contract />
      <Install />
    </Page>
  );
}
