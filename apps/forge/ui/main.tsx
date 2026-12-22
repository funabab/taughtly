import { view } from '@forge/bridge';
import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const App = lazy(() => import('./app.js').then(({ App }) => ({ default: App })));
const LiveAnswerMacro = lazy(() =>
  import('./live-answer.js').then(({ LiveAnswerMacro }) => ({ default: LiveAnswerMacro })),
);
const LiveAnswerConfig = lazy(() =>
  import('./live-answer.js').then(({ LiveAnswerConfig }) => ({ default: LiveAnswerConfig })),
);

/** The Confluence macro and its configuration dialog share this resource with the Jira page. */
const MACRO_KEY = 'taughtly-live-answer';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

// Follows the light or dark theme Jira is using. Without it the page keeps its light fallbacks.
view.theme.enable().catch(() => {});

async function pick() {
  const context = await view.getContext().catch(() => undefined);
  if (context?.moduleKey !== MACRO_KEY) return <App />;
  const macro = (context.extension as { macro?: { isConfiguring?: boolean } }).macro;
  return macro?.isConfiguring ? <LiveAnswerConfig /> : <LiveAnswerMacro />;
}

void pick().then((page) => createRoot(root).render(<Suspense>{page}</Suspense>));
