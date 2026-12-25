import { useMeta, type Option } from '../../api/meta';
import { CHOICES, LONG_FIELDS, REFS, type Kind } from './model';
import { useFieldLabel, useLabel } from './msg';
import { ImageField } from './ImageField';
import { PdfField } from './PdfField';
import { RefChips } from './RefChips';
import { Checks, Facts, NamedLists, Parts, PoemText, PubMeta, Suggest, TextList, WordChips } from './structured';
import { taxOptions } from './taxOptions';

/** The input of one field of an item, by what the field holds. */
export function ItemField({ kind, name, value, onChange }: { kind: string; name: string; value: unknown; onChange: (v: unknown) => void }) {
  const label = useFieldLabel()(name);
  const lbl = useLabel();
  const meta = useMeta();
  const choice = CHOICES[kind as Kind]?.[name];
  const ref = REFS[kind as Kind]?.[name];
  const words = Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];
  if (name === 'image') return <ImageField label={kind === 'ashiq' ? lbl('cms.f.portrait', label) : label} value={value} onChange={onChange} />;
  if (kind === 'publication' && name === 'pdfMediaId') return <PdfField label={label} value={value} onChange={onChange} />;
  if (choice) {
    const options = choice.tax
      ? taxOptions(meta.data?.taxonomies[choice.tax])
      : choice.meta
        ? (meta.data?.[choice.meta] ?? [])
        : (choice.values ?? []).map((v) => ({ value: v.value, label: lbl(v.key, v.value) }));
    return <EnumField name={name} value={value} options={options} optional={!!choice.tax} onChange={onChange} />;
  }
  if (ref) {
    const id = typeof value === 'string' && value ? [value] : [];
    // A notation always has its tune: "" and not null.
    return <RefChips one kind={ref} label={label} ids={id} onChange={(ids) => { onChange(ids[0] ?? (name === 'havaId' ? '' : null)); }} />;
  }
  if (kind === 'poem' && name === 'text') return <PoemText value={value} onChange={onChange} />;
  if (kind === 'publication' && name === 'meta') return <PubMeta value={value} onChange={onChange} />;
  if (name === 'facts') return <Facts value={value} onChange={onChange} />;
  if (name === 'lists') return <NamedLists value={value} onChange={onChange} />;
  if (name === 'parts') return <Parts value={value} onChange={onChange} />;
  if (name === 'steps' || name === 'chapters') return <TextList label={label} value={value} onChange={onChange} />;
  if (name === 'features') return <Checks label={label} value={words} options={meta.data?.havaFeatures ?? []} onChange={onChange} />;
  if (kind === 'ashiq' && name === 'genres') return <Checks label={label} value={words} options={taxOptions(meta.data?.taxonomies.poem_genre)} onChange={onChange} />;
  if (Array.isArray(value)) return <WordChips label={label} value={words} onChange={onChange} />;
  if (name === 'period' || name === 'group' || name === 'poemForm') return <Suggest name={name} label={label} value={value} onChange={onChange} />;
  return <Field name={name} value={value} onChange={onChange} />;
}

export function Field({ name, value, onChange }: { name: string; value: unknown; onChange: (v: unknown) => void }) {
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

export function EnumField({ name, value, options, optional, onChange }: { name: string; value: unknown; options: Option[]; optional?: boolean; onChange: (v: string) => void }) {
  const label = useFieldLabel()(name);
  const v = typeof value === 'string' ? value : '';
  return (
    <label>
      {label}
      <select className="sel" required={!optional} value={v} onChange={(e) => { onChange(e.target.value); }}>
        {(v === '' || optional) && <option value="">—</option>}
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
