import '@fontsource-variable/alegreya/index.css';
import '@fontsource-variable/commissioner/index.css';
import '@fontsource-variable/literata/index.css';
import '@fontsource/neucha/index.css';
import './styles/index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '@/app/App';
import { startReporting } from '@/features/tracking/reporting';
import { watchKeys } from '@/shared/lib/focusRings';
import { dropServerHead } from '@/shared/seo/indexing';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element');

dropServerHead();
startReporting();
watchKeys();
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
