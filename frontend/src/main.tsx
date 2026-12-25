import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { dropFirstPaint } from './app/firstPaint';
import { Providers } from './app/providers';
import { chosenLang, rightAddress } from './i18n/chosen';
import { isLoaded, loadLang } from './i18n/translate';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/global.css';
import './components/ui/ui.css';
import './styles/responsive.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('#root element is missing from index.html');
}

function start(el: HTMLElement) {
  createRoot(el).render(
    <StrictMode>
      <Providers>
        <App />
      </Providers>
    </StrictMode>,
  );
}

const right = rightAddress();
if (right) window.history.replaceState(window.history.state, '', right);

// A visitor of the English or Russian site never sees Azerbaijani words
// first; without them (offline) the site still opens.
const lang = chosenLang();
dropFirstPaint(root, lang !== 'az');
if (isLoaded(lang)) start(root);
else loadLang(lang).then(() => { start(root); }, () => { start(root); });
