import { useState } from 'react';
import type { Option } from '../../api/meta';
import { useI18n } from '../../i18n/context';
import { LONG_FIELDS } from './model';
import { useFieldLabel } from './msg';
import { lines } from './lines';

export function Field({ name, value, onChange }: { name: string; value: unknown; onChange: (v: unknown) => void }) {
  const { t } = useI18n();
  const label = useFieldLabel()(name);
  if (typeof value === 'boolean') {
    return (
      <label className="chk">
        <input type="checkbox" checked={value} onChange={(e) => { onChange(e.target.checked); }} /> {label}
      </label>
    );
  }
  if (typeof value === 'number' || (value === null && /(year|sec|order|num|lat|lon|map)/i.test(name))) {
    return (
      <label>
        {label}
        <input type="number" value={value === null ? '' : String(value)} onChange={(e) => { onChange(e.target.value === '' ? null : Number(e.target.value)); }} />
      </label>
    );
  }
  if (Array.isArray(value) && value.every((x) => typeof x === 'string')) {
    return (
      <label>
        {label} <small className="muted">{t('cms.onePerLine')}</small>
        <textarea rows={Math.min(8, Math.max(2, value.length + 1))} value={(value).join('\n')} onChange={(e) => { onChange(lines(e.target.value)); }} />
      </label>
    );
  }
  if (value !== null && typeof value === 'object') {
    return <JSONField name={name} value={value} onChange={onChange} />;
  }
  const text = typeof value === 'string' ? value : '';
  const long = LONG_FIELDS.has(name) || text.length > 90;
  return (
    <label>
      {label}
      {long ? (
        <textarea rows={6} value={text} onChange={(e) => { onChange(e.target.value === '' && value === null ? null : e.target.value); }} />
      ) : (
        <input value={text} onChange={(e) => { onChange(e.target.value === '' && value === null ? null : e.target.value); }} />
      )}
    </label>
  );
}

export function EnumField({ name, value, options, onChange }: { name: string; value: unknown; options: Option[]; onChange: (v: string) => void }) {
  const label = useFieldLabel()(name);
  const v = typeof value === 'string' ? value : '';
  return (
    <label>
      {label}
      <select className="sel" required value={v} onChange={(e) => { onChange(e.target.value); }}>
        {v === '' && <option value="">—</option>}
        {/* The stored value stays visible until the lists are loaded. */}
        {v !== '' && !options.some((o) => o.value === v) && <option value={v}>{v}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function JSONField({ name, value, onChange }: { name: string; value: unknown; onChange: (v: unknown) => void }) {
  const { t } = useI18n();
  const label = useFieldLabel()(name);
  const [text, setText] = useState(JSON.stringify(value, null, 2));
  const [bad, setBad] = useState(false);
  return (
    <label>
      {label} <small className="muted">JSON</small>
      <textarea
        rows={8}
        className={bad ? 'err' : undefined}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          try {
            onChange(JSON.parse(e.target.value));
            setBad(false);
          } catch {
            setBad(true);
          }
        }}
      />
      {bad && <small className="muted">{t('cms.badJson')}</small>}
    </label>
  );
}
