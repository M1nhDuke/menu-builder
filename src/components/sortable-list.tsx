"use client";

import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useTranslations } from "next-intl";
import { useState, useTransition, type ReactNode } from "react";
import type { ActionResult } from "@/server/action-result";
import { FormMessage } from "./auth-ui";

// Drag-and-drop (mouse, touch or keyboard) list that saves the new order through a server action.
export function SortableList({
  items,
  onReorder,
  handleLabel,
}: {
  items: { id: string; content: ReactNode }[];
  onReorder: (ids: string[]) => Promise<ActionResult>;
  handleLabel: string;
}) {
  const tErrors = useTranslations("Errors");
  const [order, setOrder] = useState(items.map((i) => i.id));
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  // Server data wins when the set of items changes (added/removed elsewhere).
  const ids = items.map((i) => i.id);
  const current = order.length === ids.length && order.every((id) => ids.includes(id)) ? order : ids;
  const byId = new Map(items.map((i) => [i.id, i.content]));

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const previous = current;
    const next = arrayMove(current, current.indexOf(String(active.id)), current.indexOf(String(over.id)));
    setOrder(next);
    setError(null);
    startTransition(async () => {
      const result = await onReorder(next);
      if (!result.ok) {
        setOrder(previous);
        setError(tErrors(result.error));
      }
    });
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={current} strategy={verticalListSortingStrategy}>
        <ul className="flex flex-col gap-3">
          {current.map((id) => (
            <SortableRow key={id} id={id} handleLabel={handleLabel}>
              {byId.get(id)}
            </SortableRow>
          ))}
        </ul>
      </SortableContext>
      {error && <FormMessage tone="error">{error}</FormMessage>}
    </DndContext>
  );
}

function SortableRow({ id, handleLabel, children }: { id: string; handleLabel: string; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`flex gap-2 ${isDragging ? "z-10 opacity-80" : ""}`}>
      <button type="button" aria-label={handleLabel} className="cursor-grab touch-none self-start px-1 pt-2 text-zinc-400" {...attributes} {...listeners}>
        ⠿
      </button>
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  );
}
