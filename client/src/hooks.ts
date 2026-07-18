import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, getPage, type Item } from "./api";

export function useDebouncedValue(value: string, delayMs = 300): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs, value]);
  return debounced;
}

export function usePagedList(
  kind: "left" | "selected",
  query: string,
  externalRefresh: number,
) {
  const [items, setItems] = useState<Item[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [localRefresh, setLocalRefresh] = useState(0);
  const generation = useRef(0);
  const loadingRef = useRef(false);
  const activeRequest = useRef(0);

  const load = useCallback(
    async (
      nextCursor: string | null,
      replace: boolean,
      requestGeneration: number,
    ) => {
      if (loadingRef.current && !replace) return;
      const requestId = activeRequest.current + 1;
      activeRequest.current = requestId;
      loadingRef.current = true;
      setLoading(true);
      setError(null);
      try {
        const page = await getPage(kind, query, nextCursor);
        if (generation.current !== requestGeneration) return;
        setItems((current) =>
          replace ? page.items : [...current, ...page.items],
        );
        setCursor(page.nextCursor);
        setHasMore(page.hasMore);
        setRevision(page.revision);
      } catch (caught) {
        if (generation.current !== requestGeneration) return;
        if (caught instanceof ApiError && caught.status === 409 && !replace) {
          setLocalRefresh((value) => value + 1);
          return;
        }
        setError(
          caught instanceof Error
            ? caught.message
            : "Не удалось загрузить список",
        );
      } finally {
        if (activeRequest.current === requestId) {
          if (generation.current === requestGeneration) setLoading(false);
          loadingRef.current = false;
        }
      }
    },
    [kind, query],
  );

  useEffect(() => {
    generation.current += 1;
    const currentGeneration = generation.current;
    setItems([]);
    setCursor(null);
    setHasMore(true);
    void load(null, true, currentGeneration);
  }, [externalRefresh, localRefresh, load]);

  const loadMore = useCallback(() => {
    if (!loadingRef.current && hasMore && cursor) {
      void load(cursor, false, generation.current);
    }
  }, [cursor, hasMore, load]);

  const refresh = useCallback(() => setLocalRefresh((value) => value + 1), []);
  const removeItem = useCallback(
    (id: number) =>
      setItems((current) => current.filter((item) => item.id !== id)),
    [],
  );

  return {
    items,
    setItems,
    removeItem,
    loadMore,
    refresh,
    hasMore,
    loading,
    error,
    revision,
  };
}

export function useInfiniteSentinel(loadMore: () => void) {
  const rootRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const sentinel = sentinelRef.current;
    if (!root || !sentinel) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) loadMore();
      },
      { root, rootMargin: "160px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadMore]);

  return { rootRef, sentinelRef };
}
