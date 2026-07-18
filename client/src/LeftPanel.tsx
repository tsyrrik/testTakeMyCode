import { useState } from "react";
import { addItem, setSelection } from "./api";
import { useDebouncedValue, useInfiniteSentinel, usePagedList } from "./hooks";
import { LeftItemRow } from "./ItemRow";

export function LeftPanel({
  refreshToken,
  refreshBoth,
}: {
  refreshToken: number;
  refreshBoth: () => void;
}) {
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search);
  const list = usePagedList("left", query, refreshToken);
  const { rootRef, sentinelRef } = useInfiniteSentinel(list.loadMore);
  const [newId, setNewId] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  async function select(id: number) {
    list.removeItem(id);
    try {
      await setSelection(id, true);
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Не удалось выбрать элемент",
      );
    } finally {
      refreshBoth();
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const id = Number(newId);
    if (!Number.isSafeInteger(id)) {
      setNotice("Введите целое число в безопасном диапазоне JavaScript");
      return;
    }

    try {
      const result = await addItem(id);
      setNewId("");
      setNotice(
        `ID ${id} поставлен в очередь и появится не позднее чем через 10 секунд`,
      );
      window.setTimeout(refreshBoth, result.flushWithinMs + 250);
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Не удалось добавить ID",
      );
    }
  }

  return (
    <section className="panel" aria-labelledby="all-items-title">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">Доступные</p>
          <h2 id="all-items-title">Все элементы</h2>
        </div>
        <span className="batch-label">по 20</span>
      </div>

      <label className="search-field">
        <span className="sr-only">Поиск доступных элементов</span>
        <span aria-hidden="true">⌕</span>
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Фильтр по ID"
        />
      </label>

      <form className="add-form" onSubmit={(event) => void submit(event)}>
        <input
          value={newId}
          onChange={(event) => setNewId(event.target.value)}
          placeholder="Произвольный ID"
          inputMode="numeric"
        />
        <button type="submit">Добавить</button>
      </form>
      {notice && (
        <button className="notice" onClick={() => setNotice(null)}>
          {notice}
        </button>
      )}

      <div className="list" ref={rootRef}>
        {list.items.map((item) => (
          <LeftItemRow key={item.id} item={item} onSelect={select} />
        ))}
        {!list.loading && list.items.length === 0 && (
          <p className="empty">Ничего не найдено</p>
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
