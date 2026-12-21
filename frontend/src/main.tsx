import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { Providers } from './app/providers';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/global.css';
import './components/ui/ui.css';
import './styles/responsive.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('#root element is missing from index.html');
}

createRoot(root).render(
  <StrictMode>
    <Providers>
      <App />
    </Providers>
  </StrictMode>,
);
