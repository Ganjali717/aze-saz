import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMeta } from '../../api/meta';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { Avatar } from './Avatar';
import { cmsKeys, type Principal, type Workflow } from './api';
import { daysIn, key, moved, useBoard, type BoardCard, type BoardData, type Filter } from './boardModel';
import { errorText } from './errors';
import { num, personName } from './hello';
import { useFieldLabel, useLabel } from './msg';
import { useToast } from './toastContext';
import { useMove } from './useMove';
import { Icon } from '../../components/ui/Icon';
import { ArrowLeft, ArrowRight, Check, Ellipsis } from '../../components/ui/icons';

// «Redaksiya lövhəsi» (mockup V2Lovhe): the four stages of work. A card is
// dragged into the next stage, or moved by the buttons behind «⋯» — the
// same thing without dragging.
export function Board({ user }: { user: Principal }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const move = useMove();
  const [filter, setFilter] = useState<Filter>('all');
  const [held, setHeld] = useState<BoardCard | null>(null);
  const q = useBoard(filter);
  // A finger that slides at once scrolls; one that waits takes the card.
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }));
  const go = async (card: BoardCard, to: Workflow) => {
    const k = cmsKeys.board(filter);
    await qc.cancelQueries({ queryKey: k });
    qc.setQueryData<BoardData>(k, (b) => b && moved(b, card, to));
    try {
      toast(await move(card.kind, card.id, card.title || card.slug, card.workflow, to));
    } catch (e) {
      toast({ text: `«${card.title || card.slug}»: ${errorText(e, t)}`, error: true });
      await qc.invalidateQueries({ queryKey: k });
    }
  };
  return (
    <section className="cms-board" aria-labelledby="cms-board-t">
      <div className="cms-board-head">
        <h2 id="cms-board-t">
          {t('cms.board.title')} <span>· {t('cms.board.hint')}</span>
        </h2>
        <div role="group" aria-label={t('cms.board.filter')}>
          {(['all', 'mine', 'late'] as const).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => { setFilter(f); }}>
              {t(`cms.board.${f}`)}
            </button>
          ))}
        </div>
      </div>
      {q.isError && <p className="note pom" role="alert">{errorText(q.error, t)}</p>}
      {!q.data && !q.isError && <p role="status">{t('page.loading')}</p>}
      {q.data && (
        <DndContext
          sensors={sensors}
          accessibility={{ announcements: { onDragStart: () => undefined, onDragOver: () => undefined, onDragEnd: () => undefined, onDragCancel: () => undefined } }}
          onDragStart={({ active }) => { setHeld((active.data.current as { card: BoardCard }).card); }}
          onDragCancel={() => { setHeld(null); }}
          onDragEnd={({ over }) => {
            setHeld(null);
            const to = over?.id as Workflow | undefined;
            if (held && to && held.next.includes(to)) void go(held, to);
          }}
        >
          <div className="cms-board-cols" role="region" aria-label={t('cms.board.title')} tabIndex={0}>
            {q.data.columns.map((c) => (
              <Column key={c.workflow} stage={c.workflow} total={c.total} shown={c.items.length} held={held} filter={filter} week={q.data.publishedWeek}>
                {c.items.map((x) => (
                  <Card key={key(x)} card={x} user={user} onMove={(to) => void go(x, to)} />
                ))}
              </Column>
            ))}
          </div>
          <DragOverlay dropAnimation={null}>{held && <CardFace card={held} user={user} />}</DragOverlay>
        </DndContext>
      )}
    </section>
  );
}

function Column({ stage, total, shown, held, filter, week, children }: { stage: Workflow; total: number; shown: number; held: BoardCard | null; filter: Filter; week: number; children: React.ReactNode }) {
  const { t } = useI18n();
  const fits = held !== null && held.next.includes(stage);
  const { setNodeRef, isOver } = useDroppable({ id: stage, disabled: !fits });
  const list = new URLSearchParams({ workflow: stage, ...(filter === 'mine' && { assignee: 'me' }) });
  return (
    <section ref={setNodeRef} aria-label={t(`cms.wf.${stage}`)} className={`cms-col ${stage}${fits ? ' fits' : ''}${isOver ? ' over' : ''}${held && !fits && held.workflow !== stage ? ' closed' : ''}`}>
      <header>
        <h3>{t(`cms.wf.${stage}`)}</h3>
        <span>{num(total)}</span>
      </header>
      {fits && (
        <div className="cms-drop-here" aria-hidden="true">
          {t('cms.board.drop')}
        </div>
      )}
      {children}
      {total === 0 && !fits && <p>{t('cms.board.empty')}</p>}
      {total > shown && filter !== 'late' && (
        <Link className="cms-col-all" to={`${paths.cms()}/material?${list.toString()}`}>
          {t('cms.board.more').replace('{n}', num(total))}<Icon of={ArrowRight} size={16} side="after" />
        </Link>
      )}
      {stage === 'draft' && (
        <Link className="cms-col-new" to={`${paths.cms()}/yeni`}>
          + {t('cms.board.new')}
        </Link>
      )}
      {stage === 'approved' && <p>{t('cms.board.week').replace('{n}', num(week))}<Icon of={Check} size={16} side="after" /></p>}
    </section>
  );
}

function Card({ card, user, onMove }: { card: BoardCard; user: Principal; onMove: (to: Workflow) => void }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: key(card), data: { card }, disabled: card.next.length === 0 });
  return (
    <div ref={setNodeRef} className={`cms-card-slot${isDragging ? ' held' : ''}${card.next.length > 0 ? ' moves' : ''}`} {...listeners}>
      <CardFace card={card} user={user} onMove={onMove} />
    </div>
  );
}

const ORDER: Workflow[] = ['draft', 'in_edit', 'in_review', 'approved', 'published', 'archived'];

function CardFace({ card: c, user, onMove }: { card: BoardCard; user: Principal; onMove?: (to: Workflow) => void }) {
  const { t } = useI18n();
  const lbl = useLabel();
  const field = useFieldLabel();
  const meta = useMeta();
  const [open, setOpen] = useState(false);
  const title = c.title || c.slug;
  const media = c.detail.youtube ? 'YouTube' : meta.data?.mediaKinds.find((x) => x.value === c.detail.mediaKind)?.label;
  const missing = c.missingRequired[0];
  const talk = c.comments > 0 ? ` · ${t('cms.board.comments').replace('{n}', String(c.comments))}` : '';
  const state = c.late ? t('cms.board.waits').replace('{n}', String(daysIn(c))) : c.workflow === 'in_edit' || !missing ? t('cms.board.ready').replace('{n}', String(c.filled)) : t('cms.board.needs').replace('{f}', field(missing).toLocaleLowerCase('az'));
  return (
    <article className={`cms-kard ${c.kind}${c.late ? ' late' : ''}`}>
      <div className="cms-kard-top">
        {c.kind === 'ashiq' && (
          <span className="cms-kard-letter" aria-hidden="true">
            {title.replace(/^aşıq\s+/i, '').charAt(0)}
          </span>
        )}
        <div>
          <small>
            {lbl(`cms.kind.${c.kind}`, c.kind)}
            {media && ` · ${media}`}
          </small>
          <h4>
            <Link draggable={false} to={`${paths.cms()}/material/${c.kind}/${encodeURIComponent(c.id)}`}>
              {title}
            </Link>
          </h4>
        </div>
        {c.next.length > 0 && (
          <button type="button" className="cms-kard-more" aria-expanded={open} aria-label={`${t('cms.board.move')}: ${title}`} onClick={() => { setOpen(!open); }}>
            <Icon of={Ellipsis} />
          </button>
        )}
      </div>
      {c.workflow === 'in_edit' && (
        <span className="cms-filled" aria-hidden="true">
          <span style={{ width: `${String(c.filled)}%` }} />
        </span>
      )}
      <div className="cms-kard-foot">
        <span>
          {state}
          {talk}
        </span>
        {c.assignee ? (
          c.assignee.id === user.id ? (
            <span>{t('cms.list.you')}</span>
          ) : (
            <span title={personName(c.assignee.email)}>
              <Avatar id={c.assignee.id} email={c.assignee.email} />
              <span className="sr-only">{personName(c.assignee.email)}</span>
            </span>
          )
        ) : (
          <span title={t('cms.list.nobody')}>
            <span aria-hidden="true">—</span>
            <span className="sr-only">{t('cms.list.nobody')}</span>
          </span>
        )}
      </div>
      {open && onMove && (
        <div className="cms-kard-moves" role="group" aria-label={t('cms.board.move')}>
          {c.next.filter((w) => !(c.workflow === 'approved' && w === 'published')).map((w) => (
            <button key={w} type="button" onClick={() => { onMove(w); }}>
              <Icon of={ORDER.indexOf(w) > ORDER.indexOf(c.workflow) ? ArrowRight : ArrowLeft} size={16} side="before" />{t(`cms.wf.${w}`)}
            </button>
          ))}
        </div>
      )}
      {c.workflow === 'approved' && c.next.includes('published') && onMove && (
        <button type="button" className="cms-kard-publish" onClick={() => { onMove('published'); }}>
          {t('cms.board.publish')}
        </button>
      )}
    </article>
  );
}

/** «● 2 nəfər indi onlayn», with their pictures. */
export function Online() {
  const { t } = useI18n();
  const who = useBoard('all').data?.online ?? [];
  if (who.length === 0) return null;
  return (
    <div className="cms-online">
      <span>
        {who.slice(0, 5).map((p) => (
          <span key={p.id} title={personName(p.email)}>
            <Avatar id={p.id} email={p.email} name={p.name} picture={p.avatar} />
          </span>
        ))}
      </span>
      <p>
        <i className="cms-dot" aria-hidden="true" />{t('cms.board.online').replace('{n}', String(who.length))}
        <span className="sr-only">: {who.map((p) => personName(p.email)).join(', ')}</span>
      </p>
    </div>
  );
}
