import { expect, test } from "@playwright/test";

test("selects, reorders a filtered list and restores server state after refresh", async ({
  page,
}) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: "Все элементы" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Выбрать 1", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Убрать 1", exact: true }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Выбрать 10", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Убрать 10", exact: true }),
  ).toBeVisible();

  const selectedPanel = page.getByRole("region", { name: "Выбранные" });
  await selectedPanel.getByPlaceholder("Фильтр по ID").fill("1");
  await expect(
    selectedPanel.getByRole("button", { name: "Переместить 10" }),
  ).toBeVisible();

  const source = selectedPanel.getByRole("button", { name: "Переместить 10" });
  const target = selectedPanel.getByRole("button", {
    name: "Переместить 1",
    exact: true,
  });
  const sourceBox = await source.boundingBox();
  const targetBox = await target.boundingBox();
  if (!sourceBox || !targetBox) throw new Error("Drag handles are not visible");

  await page.mouse.move(
    sourceBox.x + sourceBox.width / 2,
    sourceBox.y + sourceBox.height / 2,
  );
  await page.mouse.down();
  // Cross the pointer sensor activation threshold.
  await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y - 10, {
    steps: 4,
  });
  await page.mouse.move(
    targetBox.x + targetBox.width / 2,
    targetBox.y + targetBox.height / 2,
    { steps: 12 },
  );
  await page.mouse.up();

  await expect
    .poll(async () =>
      selectedPanel.locator(".selected-row .item-id").allTextContents(),
    )
    .toEqual(["10", "1"]);

  await page.reload();
  await expect(
    page.getByRole("button", { name: "Убрать 10", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Убрать 1", exact: true }),
  ).toBeVisible();
  await expect(page.getByPlaceholder("Фильтр по ID").last()).toHaveValue("");

  const restoredIds = await page
    .getByRole("region", { name: "Выбранные" })
    .locator(".selected-row .item-id")
    .allTextContents();
  expect(restoredIds.slice(0, 2)).toEqual(["10", "1"]);
});
