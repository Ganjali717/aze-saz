import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { queries } from '../../api/queries';
import { useI18n } from '../../i18n/context';

// Cloudflare Turnstile widget (SECURITY.md §5a). The script loads only on
// the two form pages. The site key comes from the server (GET /config), so one
// image serves every environment. VITE_TURNSTILE_SITEKEY stands in for it in
// development (Cloudflare's documented test key, which always passes).
interface TurnstileAPI {
  render: (el: HTMLElement, opts: { sitekey: string; callback: (token: string) => void; 'expired-callback': () => void; language?: string }) => string;
  remove: (id: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileAPI;
  }
}

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading: Promise<void> | null = null;

function load(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => { resolve(); };
    s.onerror = () => {
      loading = null;
      reject(new Error('turnstile script failed'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

const builtIn = (import.meta.env.VITE_TURNSTILE_SITEKEY as string | undefined) ?? '';

export function Turnstile({ onToken }: { onToken: (token: string) => void }) {
  const { lang } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const config = useQuery(queries.config());
  // Wait for the answer: the widget must not start with another key.
  const siteKey = config.isPending ? '' : config.data?.turnstileSiteKey || builtIn;
  useEffect(() => {
    if (!siteKey || import.meta.env.MODE === 'test') return;
    let id = '';
    let live = true;
    load()
      .then(() => {
        if (!live || !box.current || !window.turnstile) return;
        id = window.turnstile.render(box.current, { sitekey: siteKey, callback: onToken, 'expired-callback': () => { onToken(''); }, language: lang });
      })
      .catch(() => { onToken(''); });
    return () => {
      live = false;
      if (id && window.turnstile) window.turnstile.remove(id);
    };
  }, [onToken, siteKey, lang]);
  return <div ref={box} className="turnstile" />;
}
