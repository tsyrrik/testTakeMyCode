export type AddResult = "created" | "already_exists" | "invalid_id";
export type SelectionResult =
  "selected" | "deselected" | "unchanged" | "not_found";
export type ReorderResult =
  "moved" | "unchanged" | "not_found" | "invalid_anchor";
export type Placement = "before" | "after";

interface Item {
  id: number;
}

export interface StoragePage {
  items: Item[];
  hasMore: boolean;
  nextAfterId: number | null;
}

interface OrderNode {
  previous: number | null;
  next: number | null;
}

class SelectedOrder {
  private readonly nodes = new Map<number, OrderNode>();
  private head: number | null = null;
  private tail: number | null = null;

  has(id: number): boolean {
    return this.nodes.has(id);
  }

  append(id: number): boolean {
    if (this.nodes.has(id)) return false;

    this.nodes.set(id, { previous: this.tail, next: null });
    if (this.tail === null) {
      this.head = id;
    } else {
      this.nodes.get(this.tail)!.next = id;
    }
    this.tail = id;
    return true;
  }

  remove(id: number): boolean {
    const node = this.nodes.get(id);
    if (!node) return false;

    if (node.previous === null) this.head = node.next;
    else this.nodes.get(node.previous)!.next = node.next;

    if (node.next === null) this.tail = node.previous;
    else this.nodes.get(node.next)!.previous = node.previous;

    this.nodes.delete(id);
    return true;
  }

  move(movedId: number, anchorId: number, placement: Placement): ReorderResult {
    const moved = this.nodes.get(movedId);
    const anchor = this.nodes.get(anchorId);
    if (!moved) return "not_found";
    if (!anchor) return "invalid_anchor";
    if (movedId === anchorId) return "unchanged";

    if (
      (placement === "before" && moved.next === anchorId) ||
      (placement === "after" && anchor.next === movedId)
    ) {
      return "unchanged";
    }

    if (moved.previous === null) this.head = moved.next;
    else this.nodes.get(moved.previous)!.next = moved.next;
    if (moved.next === null) this.tail = moved.previous;
    else this.nodes.get(moved.next)!.previous = moved.previous;

    if (placement === "before") {
      const currentAnchor = this.nodes.get(anchorId)!;
      moved.previous = currentAnchor.previous;
      moved.next = anchorId;
      if (currentAnchor.previous === null) this.head = movedId;
      else this.nodes.get(currentAnchor.previous)!.next = movedId;
      currentAnchor.previous = movedId;
    } else {
      const currentAnchor = this.nodes.get(anchorId)!;
      moved.previous = anchorId;
      moved.next = currentAnchor.next;
      if (currentAnchor.next === null) this.tail = movedId;
      else this.nodes.get(currentAnchor.next)!.previous = movedId;
      currentAnchor.next = movedId;
    }

    return "moved";
  }

  *idsAfter(afterId: number | null): Generator<number> {
    let current: number | null;
    if (afterId === null) current = this.head;
    else current = this.nodes.get(afterId)?.next ?? null;

    while (current !== null) {
      yield current;
      current = this.nodes.get(current)?.next ?? null;
    }
  }

  snapshot(): number[] {
    return [...this.idsAfter(null)];
  }
}

export class InMemoryStorage {
  static readonly BASE_MIN_ID = 1;
  static readonly BASE_MAX_ID = 1_000_000;

  private readonly customIds = new Set<number>();
  private readonly sortedCustomIds: number[] = [];
  private readonly selected = new SelectedOrder();

  private _leftRevision = 0;
  private _rightRevision = 0;

  get leftRevision(): number {
    return this._leftRevision;
  }

  get rightRevision(): number {
    return this._rightRevision;
  }

  exists(id: number): boolean {
    if (!Number.isSafeInteger(id)) return false;
    return (
      (id >= InMemoryStorage.BASE_MIN_ID &&
        id <= InMemoryStorage.BASE_MAX_ID) ||
      this.customIds.has(id)
    );
  }

  isSelected(id: number): boolean {
    return this.selected.has(id);
  }

  add(id: number): AddResult {
    if (!Number.isSafeInteger(id)) return "invalid_id";
    if (this.exists(id)) return "already_exists";

    this.customIds.add(id);
    const index = this.upperBound(this.sortedCustomIds, id);
    this.sortedCustomIds.splice(index, 0, id);
    return "created";
  }

  setSelected(id: number, selected: boolean): SelectionResult {
    if (!this.exists(id)) return "not_found";

    if (selected) {
      return this.selected.append(id) ? "selected" : "unchanged";
    }
    return this.selected.remove(id) ? "deselected" : "unchanged";
  }

  reorder(
    movedId: number,
    anchorId: number,
    placement: Placement,
  ): ReorderResult {
    return this.selected.move(movedId, anchorId, placement);
  }

  getLeftPage(
    query: string,
    afterId: number | null,
    limit: number,
  ): StoragePage {
    const items: Item[] = [];
    const customStart =
      afterId === null ? 0 : this.upperBound(this.sortedCustomIds, afterId);
    let customIndex = customStart;
    let baseId = this.firstBaseIdAfter(afterId);

    while (items.length <= limit) {
      const customId = this.sortedCustomIds[customIndex];
      const nextCustom = customId ?? Number.POSITIVE_INFINITY;
      const nextBase =
        baseId <= InMemoryStorage.BASE_MAX_ID
          ? baseId
          : Number.POSITIVE_INFINITY;

      if (
        nextCustom === Number.POSITIVE_INFINITY &&
        nextBase === Number.POSITIVE_INFINITY
      ) {
        break;
      }

      let id: number;
      if (nextCustom < nextBase) {
        id = nextCustom;
        customIndex += 1;
      } else {
        id = nextBase;
        baseId += 1;
      }

      if (!this.selected.has(id) && this.matches(id, query)) {
        items.push({ id });
      }
    }

    const hasMore = items.length > limit;
    const pageItems = hasMore ? items.slice(0, limit) : items;
    return {
      items: pageItems,
      hasMore,
      nextAfterId: hasMore ? pageItems.at(-1)!.id : null,
    };
  }

  getSelectedPage(
    query: string,
    afterId: number | null,
    limit: number,
  ): StoragePage {
    const items: Item[] = [];
    for (const id of this.selected.idsAfter(afterId)) {
      if (this.matches(id, query)) items.push({ id });
      if (items.length > limit) break;
    }

    const hasMore = items.length > limit;
    const pageItems = hasMore ? items.slice(0, limit) : items;
    return {
      items: pageItems,
      hasMore,
      nextAfterId: hasMore ? pageItems.at(-1)!.id : null,
    };
  }

  bumpLeftRevision(): void {
    this._leftRevision += 1;
  }

  bumpRightRevision(): void {
    this._rightRevision += 1;
  }

  selectedSnapshot(): number[] {
    return this.selected.snapshot();
  }

  private matches(id: number, query: string): boolean {
    return query.length === 0 || String(id).includes(query);
  }

  private firstBaseIdAfter(afterId: number | null): number {
    if (afterId === null || afterId < InMemoryStorage.BASE_MIN_ID) {
      return InMemoryStorage.BASE_MIN_ID;
    }
    if (afterId >= InMemoryStorage.BASE_MAX_ID) {
      return InMemoryStorage.BASE_MAX_ID + 1;
    }
    return afterId + 1;
  }

  private upperBound(values: number[], target: number): number {
    let low = 0;
    let high = values.length;
    while (low < high) {
      const middle = low + Math.floor((high - low) / 2);
      if (values[middle]! <= target) low = middle + 1;
      else high = middle;
    }
    return low;
  }
}
