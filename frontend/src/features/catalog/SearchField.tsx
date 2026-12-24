import { useEffect, useId, useState } from 'react';
import { useI18n } from '../../i18n/context';

// Free-text filter for a list. Writes to the URL 300 ms after typing stops.
export function SearchField({ value, placeholder, onChange }: { value: string | undefined; placeholder: string; onChange: (v: string | undefined) => void }) {
  const { t } = useI18n();
  const id = useId();
  const [text, setText] = useState(value ?? '');
  const [synced, setSynced] = useState(value);

  // The URL changed from outside (reset, back button): show its value.
  if (value !== synced) {
    setSynced(value);
    setText(value ?? '');
  }

  useEffect(() => {
    const v = text.trim() || undefined;
    if (v === (value ?? undefined)) return;
    const timer = setTimeout(() => {
      setSynced(v);
      onChange(v);
    }, 300);
    return () => {
      clearTimeout(timer);
    };
  }, [text, value, onChange]);

  return (
    <div className="list-search">
      <label htmlFor={id} className="sr-only">
        {t('list.search')}
      </label>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="11" cy="11" r="6.5" />
        <path d="M20 20l-4.2-4.2" />
      </svg>
      <input
        id={id}
        type="search"
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
        }}
      />
    </div>
  );
}
