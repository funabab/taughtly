import { createRoot } from 'react-dom/client';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <main className="w-72 p-4">
    <h1 className="text-lg font-semibold">SkillForge Recorder</h1>
  </main>,
);
