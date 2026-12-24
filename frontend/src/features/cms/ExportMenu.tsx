import { useState } from 'react';
import { ApiError } from '../../api/client';
import { useI18n } from '../../i18n/context';
import { csrfToken } from './api';
import { errorText } from './errors';
import { num } from './hello';
import { Choices, Menu } from './Menu';
import { useToast } from './toastContext';
import { Icon } from '../../components/ui/Icon';
import { Check, Download } from '../../components/ui/icons';

export type ExportList = 'material' | 'zibil' | 'media' | 'muraciet' | 'komanda' | 'tercume' | 'yonlendirme' | 'audit';
const FORMATS = ['csv', 'csv;', 'xlsx', 'pdf'] as const;

/** Asks the server for the file and gives it to the browser; answers with its
 * name. */
async function fetchFile(body: { list: ExportList; format: string; filter: string; only?: string[] }): Promise<string> {
  const res = await fetch('/api/v1/cms/exports', {
    method: 'POST',
    body: JSON.stringify(body),
    credentials: 'same-origin',
    headers: { 'X-CSRF-Token': csrfToken(), 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    const e = ((await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } }).error;
    throw new ApiError(res.status, e?.code ?? 'unknown', e?.message ?? res.statusText);
  }
  const name = /filename="?([^";]+)/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'goyce';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await res.blob());
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  // Some browsers start to read the file a moment later.
  window.setTimeout(() => { URL.revokeObjectURL(a.href); }, 60_000);
  return name;
}

/** «İxrac»: the list as its page shows it now, all of its pages together, or
 * only the chosen rows (`only`: kind/id). `filter`: the query of the page
 * without the number of the page. */
export function ExportMenu({ list, filter = '', total, only = [], more = [] }: { list: ExportList; filter?: string; total: number | undefined; only?: string[]; /** Other commands under the formats. */ more?: { value: string; label: string; run: () => void }[] }) {
  const { t } = useI18n();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const chosen = only.length > 0 && !all;
  const make = async (format: string) => {
    setBusy(true);
    try {
      const file = await fetchFile({ list, format, filter, ...(chosen ? { only } : {}) });
      toast({ text: t('cms.export.ready').replace('{file}', file) });
    } catch (e) {
      toast({ text: e instanceof ApiError && e.code === 'rate_limited' ? t('cms.export.slow') : errorText(e, t), error: true });
    }
    setBusy(false);
  };
  if (busy) return <button type="button" className="cms-btn" disabled aria-live="polite">{t('cms.export.busy')}</button>;
  if (!total && more.length === 0) return <button type="button" className="cms-btn" disabled><Icon of={Download} size={16} side="before" />{t('cms.export')}</button>;
  return (
    <Menu label={<><Icon of={Download} size={16} />{t('cms.export')}</>}>
      {only.length > 0 && (
        <div role="group" aria-label={t('cms.export.what')} className="cms-menu-part">
          {[false, true].map((x) => (
            <button key={String(x)} type="button" role="menuitemradio" aria-checked={all === x} tabIndex={-1} onClick={() => { setAll(x); }}>
              {x ? t('cms.export.all').replace('{n}', num(total ?? 0)) : t('cms.export.only').replace('{n}', num(only.length))}
              {all === x && <Icon of={Check} size={16} side="after" />}
            </button>
          ))}
        </div>
      )}
      <Choices
        options={[...(total ? FORMATS.map((f) => ({ value: f, label: t(`cms.export.${f}`) })) : []), ...more.map(({ value, label }) => ({ value, label }))]}
        onChoose={(v) => {
          const other = more.find((x) => x.value === v);
          if (other) other.run();
          else void make(v);
        }}
      />
    </Menu>
  );
}
