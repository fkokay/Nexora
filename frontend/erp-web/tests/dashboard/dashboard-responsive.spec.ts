import { expect, test, type Page } from "@playwright/test";

const preferenceKey = "nexora.launcher-layout:qa-dash:user";
const widths = [360, 390, 650, 768, 1024, 1440];

async function openDashboard(page: Page, mode: "custom" | "default") {
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === "http://127.0.0.1:5301" && !url.pathname.startsWith("/api/")) return route.continue();
    if (route.request().method() !== "GET") return route.abort();
    if (url.pathname.includes("forecast")) return route.fulfill({
      json: { current: { temperature_2m: 14, weather_code: 2 }, daily: { temperature_2m_max: [17], temperature_2m_min: [8] } },
    });
    return route.fulfill({ json: [] });
  });
  await page.goto("/tests/dashboard/fixture.html?mode=" + mode);
  await expect(page.locator(".launcher-metric strong").first()).toContainText("123.456.789");
}

async function measureDashboard(page: Page) {
  return page.evaluate(() => ({
    pageWidth: document.documentElement.scrollWidth,
    screenWidth: document.documentElement.clientWidth,
    rowHeight: getComputedStyle(document.querySelector(".launcher-dashboard")!).gridAutoRows,
    widgets: Array.from(document.querySelectorAll<HTMLElement>("[data-dashboard-widget]")).map(widget => ({
      id: widget.dataset.dashboardWidget, height: widget.clientHeight, contentHeight: widget.scrollHeight,
      width: widget.clientWidth, contentWidth: widget.scrollWidth,
    })),
    amounts: Array.from(document.querySelectorAll<HTMLElement>(".launcher-metric strong")).map(amount => ({
      width: amount.clientWidth, contentWidth: amount.scrollWidth, text: amount.innerText,
    })),
  }));
}

async function expectNoClipping(page: Page) {
  const layout = await measureDashboard(page);
  expect(layout.pageWidth).toBe(layout.screenWidth);
  expect(layout.widgets).toHaveLength(10);
  for (const widget of layout.widgets) {
    expect(widget.contentHeight, widget.id).toBeLessThanOrEqual(widget.height + 2);
    expect(widget.contentWidth, widget.id).toBeLessThanOrEqual(widget.width + 2);
  }
  for (const amount of layout.amounts) expect(amount.contentWidth, amount.text).toBeLessThanOrEqual(amount.width + 1);
  return layout;
}

const savedLayout = (page: Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key)!), preferenceKey);

for (const mode of ["custom", "default"] as const) {
  for (const width of widths) {
    test(`${mode} dashboard reads all cards and full amounts at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await openDashboard(page, mode);
      const layout = await expectNoClipping(page);
      const expectedRows = mode === "custom" && width > 1050 ? "18px" : "auto";
      expect(layout.rowHeight).toBe(expectedRows);
    });
  }
}

test("desktop drag and resize persist across mobile preview, edit and reload", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDashboard(page, "custom");
  await page.getByRole("button", { name: "Ekranı düzenle" }).click();
  await page.locator('[data-dashboard-widget="weather"] header').click();
  await page.getByRole("button", { name: "Seçili kartı genişlet" }).click();
  await expect.poll(async () => (await savedLayout(page)).sizes.weather).toBe(4);
  const resized = await savedLayout(page);
  const heading = page.locator('[data-dashboard-widget="weather"] header');
  await heading.scrollIntoViewIfNeeded();
  const bounds = (await heading.boundingBox())!;
  await page.mouse.move(bounds.x + 20, bounds.y + 10);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 400, bounds.y + 100, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await savedLayout(page)).positions).not.toEqual(resized.positions);
  const saved = await savedLayout(page);
  await page.getByRole("toolbar").getByRole("button", { name: "Bitti" }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  expect((await expectNoClipping(page)).rowHeight).toBe("auto");
  await page.getByRole("button", { name: "Ekranı düzenle" }).click();
  await expect(page.getByText("Mobilde kartlar otomatik sığar.", { exact: false })).toBeVisible();
  expect((await expectNoClipping(page)).rowHeight).toBe("auto");
  await page.getByRole("toolbar").getByRole("button", { name: "Bitti" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Ekranı düzenle" })).toBeVisible();
  expect(await savedLayout(page)).toEqual(saved);
  expect((await expectNoClipping(page)).rowHeight).toBe("auto");
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await measureDashboard(page)).rowHeight).toBe("18px");
  expect(await savedLayout(page)).toEqual(saved);
});
