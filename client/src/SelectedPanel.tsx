import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useState } from "react";
import { reorderSelected, setSelection } from "./api";
import { useDebouncedValue, useInfiniteSentinel, usePagedList } from "./hooks";
import { SortableItemRow } from "./ItemRow";

export function SelectedPanel({
  refreshToken,
  refreshBoth,
}: {
  refreshToken: number;
  refreshBoth: () => void;
}) {
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search);
  const list = usePagedList("selected", query, refreshToken);
  const [notice, setNotice] = useState<string | null>(null);
  const { rootRef, sentinelRef } = useInfiniteSentinel(list.loadMore);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  async function deselect(id: number) {
    list.removeItem(id);
    try {
      await setSelection(id, false);
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Не удалось убрать элемент",
      );
    } finally {
      refreshBoth();
    }
  }

  async function dragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = list.items.findIndex((item) => item.id === active.id);
    const newIndex = list.items.findIndex((item) => item.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;

    const movedId = Number(active.id);
    const anchorId = Number(over.id);
    const placement = oldIndex < newIndex ? "after" : "before";
    list.setItems((items) => arrayMove(items, oldIndex, newIndex));

    try {
      await reorderSelected({
        movedId,
        anchorId,
        placement,
        baseRevision: list.revision,
      });
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Не удалось сохранить порядок",
      );
    } finally {
      refreshBoth();
    }
  }

  return (
    <section
      className="panel selected-panel"
      aria-labelledby="selected-items-title"
    >
      <div className="panel-heading">
        <div>
          <p className="eyebrow accent">Порядок сохраняется</p>
          <h2 id="selected-items-title">Выбранные</h2>
        </div>
        <span className="batch-label">drag & drop</span>
      </div>

      <label className="search-field">
        <span className="sr-only">Поиск выбранных элементов</span>
        <span aria-hidden="true">⌕</span>
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Фильтр по ID"
        />
      </label>
      {notice && (
        <button className="notice dark-notice" onClick={() => setNotice(null)}>
          {notice}
        </button>
      )}

      <div className="list" ref={rootRef}>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={(event) => void dragEnd(event)}
        >
          <SortableContext
            items={list.items.map((item) => item.id)}
            strategy={verticalListSortingStrategy}
          >
            {list.items.map((item) => (
              <SortableItemRow
                key={item.id}
                item={item}
                onDeselect={deselect}
              />
            ))}
          </SortableContext>
        </DndContext>
        {!list.loading && list.items.length === 0 && (
          <p className="empty">Пока ничего не выбрано</p>
        )}
        {list.error && (
          <button className="error" onClick={list.refresh}>
            {list.error}. Повторить
          </button>
        )}
        <div ref={sentinelRef} className="sentinel" />
        {list.loading && <p className="loading">Загрузка…</p>}
        {!list.hasMore && list.items.length > 0 && (
          <p className="end">Конец списка</p>
        )}
      </div>
    </section>
  );
}
