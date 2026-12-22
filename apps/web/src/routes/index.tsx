import { createFileRoute } from '@tanstack/react-router';
import { Page } from '../components/Page';
import { Hero } from '../landing/Hero';
import { Latest } from '../landing/Latest';
import { Turn } from '../landing/parts';
import { Ask, KnownAnswer, ToSkill } from '../landing/Story';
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

/** The recorder's trail, under the window in the hero. */
const PANEL_TRAIL = '100% - 21.4375rem';

function Home() {
  return (
    <Page>
      <Hero />
      <Turn from={PANEL_TRAIL} to="1.75rem" />
      <ToSkill />
      <Turn from="1.75rem" to="50%" right />
      <KnownAnswer />
      <Turn from="50%" to="18rem" />
      <Ask />
      <Latest />
      <Control />
      <div className="h-24 lg:h-40" />
      <Contract />
      <div className="h-24 lg:h-40" />
      <Install />
    </Page>
  );
}
