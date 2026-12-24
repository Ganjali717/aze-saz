import { useId, type ReactNode } from 'react';
import { useI18n } from '../../i18n/context';
import { BLIND, COLOURS, setVision, SWITCHES, useVision } from './vision';

function Group<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  const name = useId();
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="vis-opts">
        {options.map((o) => (
          <label key={o.value}>
            <input type="radio" name={name} checked={o.value === value} onChange={() => { onChange(o.value); }} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The settings themselves: in the panel of the header and on their page. */
export function VisionForm() {
  const { t } = useI18n();
  const v = useVision();
  const id = useId();
  return (
    <>
      <Group label={t('vis.size')} value={v.size} options={([0, 1, 2, 3] as const).map((n) => ({ value: n, label: <><span aria-hidden="true">A{'+'.repeat(n)}</span><span className="sr-only">{t(`vis.size.${n}`)}</span></> }))} onChange={(size) => { setVision({ ...v, size }); }} />
      <Group label={t('vis.colour')} value={v.colour} options={COLOURS.map((c) => ({ value: c, label: t(`vis.colour.${c}`) }))} onChange={(colour) => { setVision({ ...v, colour }); }} />
      <Group label={t('vis.blind')} value={v.blind} options={BLIND.map((c) => ({ value: c, label: t(`vis.blind.${c}`) }))} onChange={(blind) => { setVision({ ...v, blind }); }} />
      {SWITCHES.map((s) => (
        <label key={s} className="vis-switch">
          <span>
            <b id={`${id}-${s}`}>{t(`vis.${s}`)}</b>
            <small id={`${id}-${s}-h`}>{t(`vis.${s}.hint`)}</small>
          </span>
          <input type="checkbox" role="switch" aria-labelledby={`${id}-${s}`} aria-describedby={`${id}-${s}-h`} checked={v[s]} onChange={(e) => { setVision({ ...v, [s]: e.target.checked }); }} />
        </label>
      ))}
    </>
  );
}
