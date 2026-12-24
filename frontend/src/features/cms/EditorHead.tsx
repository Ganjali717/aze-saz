import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import type { ItemDoc, Workflow } from './api';
import type { DraftState } from './draftStore';
import { Flow } from './Flow';
import { Choices, Menu } from './Menu';
import { FLOW } from './model';
import { useLabel } from './msg';
import type { OtherLang } from './TranslationEditor';
import { SaveStatus } from './SaveState';
import { Icon } from '../../components/ui/Icon';
import { ArrowLeft, ArrowRight, Trash2 } from '../../components/ui/icons';

/** The bar over the editor (mockup V2Redaktor): where we are, how much is
 * ready, whether it is saved, and the next stage. */
export function EditorHead({ doc, title, state, create, editable, busy, mayDelete, previewOn, onPreview, onMove, onDelete, lang, onLang }: {
  doc: ItemDoc;
  title: string;
  state: DraftState;
  create: boolean;
  editable: boolean;
  busy: boolean;
  mayDelete: boolean;
  previewOn: boolean;
  /** Absent: the kind has no page of its own. */
  onPreview?: () => void;
  onMove: (to: Workflow) => void;
  onDelete: () => void;
  lang: 'az' | OtherLang;
  onLang?: (lang: 'az' | OtherLang) => void;
}) {
  const { t } = useI18n();
  const lbl = useLabel();
  const states = doc.nextStates ?? [];
  const next = states.find((s) => FLOW.indexOf(s) === FLOW.indexOf(doc.workflow) + 1 && doc.workflow !== 'archived');
  const rest = states.filter((s) => s !== next);
  const left = doc.readiness?.missingRequired.length ?? 0;
  const off = busy || state.clash !== null;
  return (
    <header className="cms-editor-head">
      <p className="crumbs">
        <Link to={`${paths.cms()}/material`}><Icon of={ArrowLeft} size={16} side="before" />{t('cms.nav.material')}</Link> / {lbl(`cms.kind.${doc.kind}`, doc.kind)} / <b>{create ? t('cms.newItem') : title}</b>
      </p>
      {!create && doc.readiness && (
        <p className="cms-ready">
          <span className="cms-filled" aria-hidden="true">
            <span style={{ width: `${String(doc.readiness.filled)}%` }} />
          </span>
          <span>
            <b>{doc.readiness.filled}%</b> {t('cms.head.ready')}
            {left > 0 && ` · ${t('cms.head.left').replace('{n}', String(left))}`}
          </span>
        </p>
      )}
      {!create && editable && <SaveStatus state={state} published={doc.workflow === 'published'} />}
      {onLang && (
        <div className="cms-langs" role="group" aria-label={t('cms.tr.langs')}>
          {(['az', 'en', 'ru'] as const).map((l) => (
            <button key={l} type="button" aria-pressed={lang === l} onClick={() => { onLang(l); }}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      )}
      <div className="cms-moves">
        {onPreview && (
          <button type="button" className="cms-btn" aria-pressed={previewOn} onClick={onPreview}>
            {t('cms.preview')}
          </button>
        )}
        {(rest.length > 0 || mayDelete) && !create && (
          <Menu label={t('cms.head.more')}>
            <Choices
              options={[...rest.map((s) => ({ value: s, label: t(`cms.wf.${s}`), icon: ArrowRight })), ...(mayDelete ? [{ value: 'delete', label: t('cms.delete'), icon: Trash2 }] : [])]}
              onChoose={(v) => { if (off) return; if (v === 'delete') onDelete(); else onMove(v as Workflow); }}
            />
          </Menu>
        )}
        {editable && lang === 'az' && (
          <button className="cms-btn" disabled={busy}>
            {t(create ? 'cms.create' : 'cms.save')}
          </button>
        )}
        {next && (
          <button type="button" className="cms-btn next" disabled={off} onClick={() => { onMove(next); }}>
            {t(`cms.next.${next as 'in_edit' | 'in_review' | 'approved' | 'published'}`)}<Icon of={ArrowRight} size={16} side="after" />
          </button>
        )}
      </div>
      {!create && <Flow state={doc.workflow} />}
    </header>
  );
}
