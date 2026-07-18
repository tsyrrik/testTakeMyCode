import { CSS } from "@dnd-kit/utilities";
import { useSortable } from "@dnd-kit/sortable";
import type { Item } from "./api";

export function LeftItemRow({
  item,
  onSelect,
}: {
  item: Item;
  onSelect: (id: number) => Promise<void>;
}) {
  return (
    <div className="item-row">
      <span className="item-id">{item.id.toLocaleString("ru-RU")}</span>
      <button
        className="icon-button"
        onClick={() => void onSelect(item.id)}
        aria-label={`Выбрать ${item.id}`}
      >
        <span aria-hidden="true">→</span>
      </button>
    </div>
  );
}

export function SortableItemRow({
  item,
  onDeselect,
}: {
  item: Item;
  onDeselect: (id: number) => Promise<void>;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: item.id,
  });

  return (
    <div
      ref={setNodeRef}
      className={`item-row selected-row${isDragging ? " dragging" : ""}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <button
        className="drag-handle"
        {...attributes}
        {...listeners}
        aria-label={`Переместить ${item.id}`}
      >
        <span aria-hidden="true">⠿</span>
      </button>
      <span className="item-id">{item.id.toLocaleString("ru-RU")}</span>
      <button
        className="icon-button remove"
        onClick={() => void onDeselect(item.id)}
        aria-label={`Убрать ${item.id}`}
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}
