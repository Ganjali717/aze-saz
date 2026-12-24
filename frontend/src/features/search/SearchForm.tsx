import { useId, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';

/** One line of search that leads to the results (mockups S19, S23). */
export function SearchForm({ value = '', placeholder, onSearch }: { value?: string; placeholder: string; onSearch?: (q: string) => void }) {
  const { t } = useI18n();
  const id = useId();
  const navigate = useNavigate();
  const [text, setText] = useState(value);
  const [synced, setSynced] = useState(value);
  // The URL changed (header search, back button): show its query.
  if (value !== synced) {
    setSynced(value);
    setText(value);
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = text.trim();
    if (onSearch) onSearch(q);
    else if (q) void navigate(paths.search({ q }));
  };
  return (
    <form className="search-form" role="search" onSubmit={submit}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="11" cy="11" r="6.5" />
        <path d="M20 20l-4.2-4.2" />
      </svg>
      <label htmlFor={id} className="sr-only">
        {t('search.label')}
      </label>
      <input id={id} type="search" autoComplete="off" enterKeyHint="search" placeholder={placeholder} value={text} onChange={(e) => { setText(e.target.value); }} />
      <button type="submit">{t('search.submit')}</button>
    </form>
  );
}
