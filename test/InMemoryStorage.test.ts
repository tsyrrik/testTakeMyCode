import { describe, expect, it } from "vitest";
import { InMemoryStorage } from "../src/storage/InMemoryStorage.js";

describe("InMemoryStorage pagination", () => {
  it("returns at most 20 virtual IDs and excludes selected values", () => {
    const storage = new InMemoryStorage();
    storage.setSelected(2, true);
    storage.setSelected(7, true);

    const page = storage.getLeftPage("", null, 20);

    expect(page.items).toHaveLength(20);
    expect(page.items.map(({ id }) => id)).toEqual([
      1, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22,
    ]);
    expect(page.hasMore).toBe(true);
    expect(page.nextAfterId).toBe(22);
  });

  it("merges arbitrary custom IDs into numeric order", () => {
    const storage = new InMemoryStorage();
    expect(storage.add(-50)).toBe("created");
    expect(storage.add(1_000_005)).toBe("created");
    expect(storage.add(10)).toBe("already_exists");
    expect(storage.add(Number.NaN)).toBe("invalid_id");

    const beginning = storage.getLeftPage("", null, 3);
    expect(beginning.items.map(({ id }) => id)).toEqual([-50, 1, 2]);

    const end = storage.getLeftPage("", 999_999, 20);
    expect(end.items.map(({ id }) => id)).toEqual([1_000_000, 1_000_005]);
  });

  it("filters by the textual representation of ID", () => {
    const storage = new InMemoryStorage();
    const page = storage.getLeftPage("99999", null, 20);
    expect(page.items[0]?.id).toBe(99_999);
    expect(page.items.every(({ id }) => String(id).includes("99999"))).toBe(
      true,
    );
  });

  it("reorders in O(1) relative to an anchor, including filtered-list moves down", () => {
    const storage = new InMemoryStorage();
    for (const id of [10, 20, 30, 40, 50]) storage.setSelected(id, true);

    expect(storage.reorder(20, 40, "after")).toBe("moved");
    expect(storage.selectedSnapshot()).toEqual([10, 30, 40, 20, 50]);
    expect(storage.getSelectedPage("2", null, 20).items).toEqual([{ id: 20 }]);
  });
});
