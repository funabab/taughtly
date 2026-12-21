import { createRoot } from 'react-dom/client';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <main className="p-8">
    <h1 className="text-lg font-semibold">SkillForge</h1>
  </main>,
);
