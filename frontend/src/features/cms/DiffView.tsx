import { useI18n } from '../../i18n/context';
import { usePartLabel } from './msg';
import { wordDiff } from './wordDiff';

function show(v: unknown) {
  if (v === null || v === undefined) return '—';
  return typeof v === 'string' ? v : JSON.stringify(v);
}

// Was / became per field. Values are shown as text, never as HTML.
export function DiffView({ diff }: { diff?: Record<string, unknown> }) {
  const { t } = useI18n();
  const partLabel = usePartLabel();
  if (!diff || Object.keys(diff).length === 0) return null;
  return (
    <table className="t diff">
      <thead>
        <tr>
          <th scope="col">{t('cms.diff.field')}</th>
          <th scope="col">{t('cms.diff.was')}</th>
          <th scope="col">{t('cms.diff.now')}</th>
        </tr>
      </thead>
      <tbody>
        {Object.entries(diff).map(([k, v]) => {
          const pair = Array.isArray(v) && v.length === 2 ? v : [undefined, v];
          return (
            <tr key={k}>
              <th scope="row">{partLabel(k.includes('.') || k === 'relations' ? k : `fields.${k}`)}</th>
              {typeof pair[0] === 'string' && typeof pair[1] === 'string' ? (
                <td colSpan={2} className="words">
                  {wordDiff(pair[0], pair[1]).map((p, i) =>
                    p.kind === 'same' ? p.text : p.kind === 'old' ? <del key={i}>{p.text}</del> : <ins key={i}>{p.text}</ins>,
                  )}
                </td>
              ) : k === 'rich' ? (
                <td colSpan={2}>{t('cms.diff.format')}</td>
              ) : (
                <>
                  <td>{show(pair[0])}</td>
                  <td>{show(pair[1])}</td>
                </>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
