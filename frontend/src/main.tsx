import '@fontsource-variable/alegreya/index.css';
import '@fontsource-variable/commissioner/index.css';
import '@fontsource-variable/literata/index.css';
import './styles/index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '@/app/App';
import { dropServerHead } from '@/shared/seo/indexing';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element');

dropServerHead();
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
