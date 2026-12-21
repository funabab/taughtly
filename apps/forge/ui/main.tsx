import { view } from '@forge/bridge';
import { createRoot } from 'react-dom/client';
import { App } from './app.js';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

// Follows the light or dark theme Jira is using. Without it the page keeps its light fallbacks.
view.theme.enable().catch(() => {});

createRoot(root).render(<App />);
