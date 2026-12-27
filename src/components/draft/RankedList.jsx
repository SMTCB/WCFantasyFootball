import { useState } from 'react';
import { DndContext, closestCenter, PointerSensor, TouchSensor, useSensor, useSensors, DragOverlay } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { moved, without } from '../../lib/draftList';
import PositionTag from './PositionTag';

const ONLY_UP_AND_DOWN = [({ transform }) => ({ ...transform, x: 0 })];

function Step({ label, sign, ...button }) {
  return (
    <button aria-label={label} style={{ width: 28, height: 22 }} {...button}
      className="flex items-center justify-center text-[var(--mute)] hover:text-[var(--paper)] disabled:opacity-20 text-[length:var(--fs-micro)] leading-none">{sign}</button>
  );
}

function Row({ player, at, last, edit, ownedBy }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: player.id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : ownedBy ? 0.5 : 1, zIndex: isDragging ? 1 : 'auto', background: 'var(--card)' }}
      className="flex items-center gap-2 rounded-sm px-2 py-2 border border-[var(--rule)]"
    >
      {/* Only the handle drags. With `touch-action: none` on the whole row a swipe over the list would
          not scroll it, and the drag would take the taps on the buttons. */}
      <span
        {...attributes}
        {...listeners}
        className="text-[var(--mute)] shrink-0 select-none cursor-grab active:cursor-grabbing flex items-center justify-center"
        style={{ touchAction: 'none', width: 32, height: 32, margin: '-6px 0', fontSize: 18, fontWeight: 900 }}
        aria-hidden="true"
      >
        ⠿
      </span>
      <span className="text-[var(--mute)] text-[length:var(--fs-micro)] font-black w-4 text-right shrink-0">{at + 1}</span>
      <PositionTag position={player.position} />
      <span className="flex-1 min-w-0">
        <span className={`block text-[var(--paper)] text-[length:var(--fs-micro)] font-bold truncate ${ownedBy ? 'line-through' : ''}`}>{player.name}</span>
        {ownedBy && (
          <span className="block text-[length:var(--fs-micro)] font-black truncate" style={{ color: 'var(--mute)' }}>
            Owned by {ownedBy} — only drafted if released
          </span>
        )}
      </span>
      <span className="text-[var(--mute)] text-[length:var(--fs-micro)] shrink-0">€{player.price}M</span>
      <div className="flex flex-col shrink-0">
        <Step label={`Move ${player.name} up`} sign="▲" disabled={at === 0} onClick={() => edit(list => moved(list, at, at - 1))} />
        <Step label={`Move ${player.name} down`} sign="▼" disabled={at === last} onClick={() => edit(list => moved(list, at, at + 1))} />
      </div>
      <button aria-label={`Take ${player.name} off the list`} onClick={() => edit(list => without(list, player.id))}
        className="hit-44 text-[var(--mute)] hover:text-[var(--danger)] text-[14px] leading-none shrink-0 transition-colors">✕</button>
    </div>
  );
}

/** Players in my order, first is what I want most. `edit(list => nextList)` changes it; `owners` names who has a player now. */
export default function RankedList({ list, edit, owners = {}, most }) {
  const [dragged, setDragged] = useState(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor,   { activationConstraint: { distance: 5 } }),
  );
  const drop = ({ active, over }) => {
    setDragged(null);
    if (over) edit(now => moved(now, now.findIndex(p => p.id === active.id), now.findIndex(p => p.id === over.id)));
  };

  if (list.length === 0) {
    return (
      <div className="text-center py-4 text-[var(--mute)] text-[length:var(--fs-micro)] font-bold border border-dashed border-[var(--rule)] rounded-sm">
        Add up to {most} players — #1 is your highest priority
      </div>
    );
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={ONLY_UP_AND_DOWN}
      onDragStart={({ active }) => setDragged(list.find(p => p.id === active.id) ?? null)} onDragEnd={drop} onDragCancel={() => setDragged(null)}>
      <SortableContext items={list.map(p => p.id)} strategy={verticalListSortingStrategy}>
        <div className="space-y-1.5 max-h-[240px] overflow-y-auto pr-1">
          {list.map((p, at) => <Row key={p.id} player={p} at={at} last={list.length - 1} edit={edit} ownedBy={owners[p.id]?.join(', ')} />)}
        </div>
      </SortableContext>
      {/* A fixed width: in its own layer the row would grow as wide as the window. */}
      <DragOverlay>
        {dragged && (
          <div className="flex items-center gap-2 bg-[var(--elev)] border border-[var(--rule)] rounded-sm px-2 py-2 shadow-xl" style={{ width: '320px', maxWidth: '85vw' }}>
            <span className="text-[var(--mute)] shrink-0 select-none" style={{ fontSize: 'var(--fs-body)', fontWeight: 900 }}>⠿</span>
            <PositionTag position={dragged.position} />
            <span className="text-[var(--paper)] text-[length:var(--fs-micro)] font-bold truncate flex-1">{dragged.name}</span>
            <span className="text-[var(--mute)] text-[length:var(--fs-micro)] shrink-0">€{dragged.price}M</span>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
