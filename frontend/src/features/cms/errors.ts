import { ApiError } from '../../api/client';
import type { MessageKey } from '../../i18n/az';
import { azCms } from '../../i18n/azCms';
import { azUpper } from '../../lib/azNormalize';

type T = (key: MessageKey) => string;

const has = (key: string): key is MessageKey => key in azCms;

const CODES: Record<string, MessageKey> = {
  unauthorized: 'cms.err.unauthorized',
  invalid_credentials: 'cms.login.wrong',
  locked: 'cms.login.locked',
  forbidden: 'cms.err.forbidden',
  not_found: 'cms.err.notFound',
  conflict: 'cms.err.conflict',
  stale: 'cms.err.stale',
  csrf: 'cms.err.csrf',
  too_large: 'cms.err.tooLarge',
  rate_limited: 'cms.err.rateLimited',
  cms_unavailable: 'cms.unavailable',
  incomplete: 'cms.err.incomplete',
  uploads_unavailable: 'cms.err.tooLarge',
  media_unavailable: 'cms.err.mediaUnavailable',
};

// The label of a field named by the server: "seo.title", "columns[0].title.az",
// "cta.label.az", or a database constraint "media_assets_license_url_check".
function fieldLabel(path: string, t: T): string {
  const parts = path.replace(/\[\d+\]/g, '').split('.');
  const lang = /^(az|en|ru)$/.test(parts.at(-1) ?? '') && parts.length > 1 ? ` (${(parts.pop() ?? '').toUpperCase()})` : '';
  for (const p of parts.reverse()) {
    const key = `cms.f.${p}`;
    if (has(key)) return t(key) + lang;
  }
  return '';
}

function constraintField(name: string): string {
  const words = name.split('_').slice(0, -1);
  for (let i = 1; i < words.length; i++) {
    const field = words.slice(i).map((w, j) => (j ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join('');
    if (has(`cms.f.${field}`)) return field;
  }
  return '';
}

type Params = Record<string, string>;
type Rule = readonly [RegExp, MessageKey, ((m: string[], t: T) => Params)?];

const at = (m: string[], i: number) => m[i] ?? '';
const field = (m: string[], t: T): Params => ({ f: fieldLabel(at(m, 1), t), n: at(m, 2) });
const count = (m: string[]): Params => ({ n: at(m, 1) });
const label = (prefix: string, raw: string, t: T) => {
  const key = `${prefix}.${raw}`;
  return has(key) ? t(key) : raw;
};

// The English messages of the server's checks (cms.ValidationError), in the
// editor's words. errors.test.ts reads the messages from the Go code and
// fails when one has no rule here.
const RULES: readonly Rule[] = [
  [/^a field value is not allowed \((.*)\)$/, 'cms.err.value', (m, t) => ({ f: fieldLabel(constraintField(at(m, 1)), t) })],
  [/^fields (do not match|must be)|^value: /, 'cms.err.format'],
  [/^file: at most (\d+) MB/, 'cms.err.csvSize', count],
  [/^file: this type is not/, 'cms.err.fileType'],
  [/^file: save it as/, 'cms.err.csvUtf8'],
  [/^file: line (\d+)/, 'cms.err.csvLine', count],
  [/^file: unknown column "?(.*?)"?$/, 'cms.err.csvColumn', count],
  [/^file: column "?(.*?)"? is there twice/, 'cms.err.csvColumnTwice', count],
  [/^file: the columns/, 'cms.err.csvNeeds'],
  [/^file: no rows/, 'cms.err.csvEmpty'],
  [/^file: at most (\d+) rows/, 'cms.err.csvRows', count],
  [/^this item is in the file twice/, 'cms.err.csvTwice'],
  [/^([\w.]+): a whole number/, 'cms.err.int', field],
  [/^([\w.]+): a number/, 'cms.err.number', field],
  [/^([\w.]+): true or false/, 'cms.err.bool', field],
  [/^([\w.]+): this type has no/, 'cms.err.noField', field],
  [/^unknown editor/, 'cms.err.editor'],
  [/^saz\./, 'cms.err.saz'],
  [/^lineage: two different/, 'cms.err.tree.ends'],
  [/^lineage: certainty/, 'cms.err.tree.sure'],
  [/^lineage: a link needs a source/, 'cms.err.tree.source'],
  [/^lineage: page and years/, 'cms.err.tree.long'],
  [/^lineage: this link is there/, 'cms.err.tree.there'],
  [/^lineage: a place/, 'cms.err.tree.place'],
  [/^lineage: not published/, 'cms.err.tree.bad'],
  [/^lineage: nothing to publish/, 'cms.err.tree.nothing'],
  [/^too many rows for a pdf/, 'cms.export.manyPdf'],
  [/^too many rows/, 'cms.export.many'],
  [/^theme contrast: (.*)$/, 'cms.err.contrast', (m) => ({ list: at(m, 1) })],
  [/^(theme: |color: |unknown font|unknown block)/, 'cms.err.theme'],
  [/^this link does not work/, 'cms.err.link'],
  [/^this e-mail has an account/, 'cms.err.hasAccount'],
  [/^the old password is wrong/, 'cms.err.oldPassword'],
  [/^avatar: /, 'cms.err.avatar'],
  [/^files: up to 5/, 'form.error.files'],
  [/^general: /, 'cms.err.general'],
  [/^nothing to publish/, 'cms.err.nothing'],
  [/^(a page of your own has|only a page of your own)/, 'cms.err.ownPage'],
  [/^blocks: the page needs/, 'cms.err.mainBlock'],
  [/^blocks: this block/, 'cms.err.onceBlock'],
  [/^image: only/, 'cms.err.image'],
  [/^comment: 1–(\d+)/, 'cms.err.comment', count],
  [/^plan: only/, 'cms.err.planState'],
  [/^plan: a time/, 'cms.err.planTime'],
  [/^autosave: /, 'cms.err.reload'],
  [/^rich: this text is too long/, 'cms.err.richLong'],
  [/^rich: /, 'cms.err.rich'],
  [/^rich\.footnote: 1–(\d+)/, 'cms.err.richNote', count],
  [/^unknown fields: /, 'cms.err.unknown'],
  [/^invalid (JSON body|cursor|query)|^unknown |^banner\.level: /, 'cms.err.reload'],
  [/^query too long/, 'cms.err.query'],
  [/^no such item/, 'cms.err.noItem'],
  [/^no (\w+) with id (.*)$/, 'cms.err.noItemId', (m, t) => ({ kind: label('cms.kind', at(m, 1), t), id: at(m, 2) })],
  [/^relation (\d+) needs a source/, 'cms.err.relSource'],
  [/^relation (\d+): /, 'cms.err.relation', count],
  [/^cannot move from (\w*) to (\w*)/, 'cms.err.move', (m, t) => ({ from: label('cms.wf', at(m, 1), t), to: label('cms.wf', at(m, 2), t) })],
  [/^required before publishing: (.*)$/, 'cms.err.publish', (m, t) => ({ list: at(m, 1).split(', ').map((f) => fieldLabel(f, t) || f).join(', ') })],
  [/^only draft or archived/, 'cms.err.delete'],
  [/^an item with this id exists again/, 'cms.err.restore'],
  [/^too many sources/, 'cms.err.sources'],
  [/^too many relations/, 'cms.err.relations'],
  [/^slug: /, 'cms.err.slug'],
  [/^(invalid e-mail|contacts\.email: )/, 'cms.err.email'],
  [/^contacts\.phone: /, 'cms.err.phone'],
  [/^password must be (\d+)–(\d+)/, 'cms.err.password', (m) => ({ a: at(m, 1), b: at(m, 2) })],
  [/^consent is required/, 'cms.err.consent'],
  [/^invalid demo user/, 'cms.err.invalid'],
  [/^youtube: the video is not available/, 'cms.err.ytGone'],
  [/^youtube: only open/, 'cms.err.ytRights'],
  [/^youtube: only audio or video/, 'cms.err.ytKind'],
  [/^youtube: /, 'cms.err.yt'],
  [/^socials\[(\d+)\]: /, 'cms.err.social', (m) => ({ n: String(Number(at(m, 1)) + 1) })],
  [/^from: \/api/, 'cms.err.redirectOwn'],
  [/^(invalid (page|filter)|either refs or a filter)/, 'cms.err.address'],
  [/^this redirect would make a loop/, 'cms.err.redirectLoop'],
  [/^tags: up to (\d+) characters/, 'cms.err.tags', count],
  [/^at most (\d+) /, 'cms.err.max', count],
  [/^the code is wrong/, 'cms.fa.wrong'],
  [/^week must be a Monday/, 'cms.err.week'],
  [/^pdf: only a PDF/, 'cms.err.pdfOnly'],
  [/^pdf: belongs to another/, 'cms.err.pdfTaken'],
  [/^([\w.[\]]+): up to (\d+) characters/, 'cms.err.maxChars', field],
  [/^([\w.[\]]+): 1–(\d+) characters/, 'cms.err.chars', field],
  [/^([\w.[\]]+): up to (\d+)/, 'cms.err.maxOf', field],
  [/^([\w.[\]]+): .*https?(\(s\))?:/, 'cms.err.url', field],
  [/^([\w.[\]]+): a site path/, 'cms.err.path', field],
  [/^([\w.[\]]+): lowercase latin/, 'cms.err.id', field],
  [/^([\w.]+) is required/, 'cms.err.required', field],
  [/^([\w.]+) (is )?too long/, 'cms.err.tooLong', field],
];

/** A rule for the server's message, or null (the fallback text is shown). */
export function ruleFor(message: string): MessageKey | null {
  return RULES.find(([re]) => re.test(message))?.[1] ?? null;
}

function validationText(message: string, t: T): string {
  for (const [re, key, params] of RULES) {
    const m = re.exec(message);
    if (!m) continue;
    let text = t(key);
    const p = params?.(m, t) ?? {};
    // «{f}: …» without a known field starts with the rule itself.
    if (p.f === '') text = text.replace(/^«\{f\}»:? ?/, '');
    for (const [k, v] of Object.entries(p)) text = text.replace(`{${k}}`, v);
    return azUpper(text.slice(0, 1)) + text.slice(1);
  }
  return t('cms.err.invalid');
}

/** What the editor sees for a failed request: never the server's English. */
export function errorText(err: unknown, t: T): string {
  if (!(err instanceof ApiError)) return t(err instanceof TypeError ? 'cms.err.offline' : 'cms.err.internal');
  if (err.code === 'bad_origin') return t('cms.err.badOrigin').replace('{url}', err.baseUrl ?? window.location.origin);
  if (err.code === 'invalid') return validationText(err.message, t);
  const known = CODES[err.code];
  if (known) return t(known);
  if (err.status === 413) return t('cms.err.tooLarge');
  return t(err.status >= 500 ? 'cms.err.internal' : 'cms.err.reload');
}
