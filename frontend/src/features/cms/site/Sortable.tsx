import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type Announcements } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { type ReactNode } from 'react';
import { useI18n } from '../../../i18n/context';
import { Icon } from '../../../components/ui/Icon';
import { GripVertical } from '../../../components/ui/icons';

/** A list whose rows are moved by «⋮⋮»: with a mouse, a finger, or the
 * keyboard (Space, arrows, Space). */
export function Sortable<T>({ items, idOf, nameOf, label, onChange, children }: { items: T[]; idOf: (x: T) => string; nameOf: (x: T) => string; label: string; onChange: (items: T[]) => void; children: (x: T, i: number) => ReactNode }) {
  const { t } = useI18n();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const ids = items.map(idOf);
  const name = (id: unknown) => { const x = items.find((y) => idOf(y) === id); return x ? nameOf(x) : ''; };
  const place = (id: unknown) => `${String(ids.indexOf(String(id)) + 1)} / ${String(ids.length)}`;
  const announcements: Announcements = {
    onDragStart: ({ active }) => `${name(active.id)}: ${t('cms.site.dragStart')}`,
    onDragOver: ({ active, over }) => (over ? `${name(active.id)}: ${place(over.id)}` : undefined),
    onDragEnd: ({ active, over }) => `${name(active.id)}: ${t('cms.site.dragEnd')}${over ? ` ${place(over.id)}` : ''}`,
    onDragCancel: ({ active }) => `${name(active.id)}: ${t('cms.site.dragCancel')}`,
  };
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{ announcements, screenReaderInstructions: { draggable: t('cms.site.dragHelp') } }}
      onDragEnd={({ active, over }) => {
        if (over && over.id !== active.id) onChange(arrayMove(items, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul className="cms-sort" aria-label={label}>
          {items.map((x, i) => (
            <Row key={idOf(x)} id={idOf(x)} name={nameOf(x)}>
              {children(x, i)}
            </Row>
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

function Row({ id, name, children }: { id: string; name: string; children: ReactNode }) {
  const { t } = useI18n();
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id });
  return (
    <li ref={setNodeRef} className={isDragging ? 'dragging' : undefined} style={{ transform: CSS.Translate.toString(transform), transition }}>
      <button ref={setActivatorNodeRef} type="button" className="cms-grip" {...attributes} aria-roledescription={t('cms.site.draggable')} {...listeners} aria-label={`${t('cms.site.move')}: ${name}`}>
        <Icon of={GripVertical} />
      </button>
      {children}
    </li>
  );
}
