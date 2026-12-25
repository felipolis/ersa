import { createRoot } from 'react-dom/client';
import { App } from './app.tsx';
import { startPreferences } from './browser/preferences.ts';
import './styles.css';

startPreferences();

const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);
