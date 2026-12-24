import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMeta } from '../../api/meta';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { headerCategories } from './categories';
import { Icon } from '../../components/ui/Icon';
import { Search } from '../../components/ui/icons';

// Search box: free text + category. Submits to the search page
// (/axtaris?q=…&type=…), which runs GET /search in M2.6. `big` is the
// variant under the home hero.
export function HeaderSearch({
  onSubmitted,
  idPrefix = 'hs',
  big = false,
}: {
  onSubmitted?: () => void;
  idPrefix?: string;
  big?: boolean;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const meta = useMeta();
  const [q, setQ] = useState('');
  const [type, setType] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    const query = q.trim();
    if (!query) return;
    void navigate(paths.search({ q: query, type: type || undefined }));
    onSubmitted?.();
  }

  const categories = headerCategories(meta.data);

  return (
    <form className={big ? 'hsearch hsearch--big' : 'hsearch'} role="search" onSubmit={submit}>
      <label className="sr-only" htmlFor={`${idPrefix}-type`}>
        {t('search.category')}
      </label>
      <select
        id={`${idPrefix}-type`}
        value={type}
        onChange={(e) => {
          setType(e.target.value);
        }}
      >
        <option value="">{t('search.all')}</option>
        {categories.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor={`${idPrefix}-q`}>
        {t('search.label')}
      </label>
      <input
        id={`${idPrefix}-q`}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        placeholder={t(big ? 'search.placeholderLong' : 'search.placeholder')}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
        }}
      />
      {big ? (
        <button type="submit" className="btn">
          {t('search.submit')}
        </button>
      ) : (
      <button type="submit" className="hsearch-go" aria-label={t('search.submit')}>
        <Icon of={Search} />
      </button>
      )}
    </form>
  );
}
