import { expect, test, type Page } from "@playwright/test";
import { keys, urls, mockApi } from "./fixtureData.js";

const origin = "http://127.0.0.1:5302";
async function openList(page: Page, key: string) {
  const requests: string[] = [];
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === origin && !url.pathname.startsWith("/api/")) return route.continue();
    if (route.request().method() !== "GET" || !url.pathname.startsWith("/api/")) return route.abort();
    requests.push(url.pathname + url.search);
    return route.fulfill({ json: mockApi(key, url.href) });
  });
  await page.goto("/tests/mobile-lists/fixture.html?screen=" + key);
  const workspace = page.locator(".list-workspace");
  await expect(workspace).toBeVisible();
  await expect.poll(() => workspace.evaluate(element => (element as HTMLElement).style.getPropertyValue("--list-workspace-height"))).not.toBe("");
  return requests;
}

async function geometry(page: Page) {
  return page.evaluate(() => {
    const bounds = (element: Element | null) => element ? {
      top: element.getBoundingClientRect().top, bottom: element.getBoundingClientRect().bottom, height: element.getBoundingClientRect().height,
      scroll: element.scrollHeight, client: element.clientHeight,
    } : null;
    const rail = document.querySelector(".workspace-rail")!;
    return {
      workspace: bounds(document.querySelector(".list-workspace")),
      filter: bounds(document.querySelector(".list-workspace-filters")),
      pager: bounds(document.querySelector(".tenant-page-pager")),
      rail: bounds(rail), railPosition: getComputedStyle(rail).position,
      pageWidth: document.documentElement.scrollWidth, screenWidth: document.documentElement.clientWidth,
    };
  });
}

for (const key of keys) {
  for (const width of [360, 390, 650, 768, 1024, 1440]) {
    test(`${key} ${width}px filters and page controls remain usable`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      const requests = await openList(page, key);
      const workspace = page.locator(".list-workspace");
      const toggle = page.getByRole("button", { name: "Filtre paneli", exact: true });
      const pager = page.locator(".tenant-page-pager");
      await expect(pager).toBeVisible();
      await expect(page.getByRole("button", { name: "Sayfa 2", exact: true })).toBeEnabled();
      const initial = await geometry(page);
      expect(initial.pageWidth).toBe(initial.screenWidth);
      if (width <= 760) {
        expect(initial.railPosition).toBe("fixed");
        expect(initial.pager!.bottom).toBeLessThan(initial.rail!.top - 5);
      }
      // Standard pages retain required/default values whether their filter panel is open or closed.
      if (width < 880) await expect(toggle).toHaveAttribute("aria-expanded", "false");
      else await expect(toggle).toHaveAttribute("aria-expanded", "true");
      if (width < 880) await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      const filter = workspace.locator(".list-workspace-filters");
      const opened = await geometry(page);
      if (width <= 760) {
        expect(opened.filter!.height).toBeLessThanOrEqual(221);
        expect(opened.pager!.bottom).toBeLessThan(opened.rail!.top - 5);
      }
      const before = await filter.locator("input, select").evaluateAll(elements => elements.map(el => (el as HTMLInputElement).value));
      await toggle.click();
      await expect(filter).toBeHidden();
      await toggle.click();
      const after = await filter.locator("input, select").evaluateAll(elements => elements.map(el => (el as HTMLInputElement).value));
      expect(after).toEqual(before);
      if (key === "hr-leave-requests") {
        const status = filter.locator("#page-input-durumSecimi");
        await status.scrollIntoViewIfNeeded();
        await status.selectOption("Approved");
        await expect.poll(() => requests.some(url => url.includes("status=Approved"))).toBe(true);
        await toggle.click();
        await toggle.click();
        await expect(status).toHaveValue("Approved");
      }
      await toggle.click();
      await page.getByRole("button", { name: "Sayfa 2", exact: true }).click();
      await expect.poll(() => requests.some(url => url.startsWith(urls[key]) && new URL(url,origin).searchParams.get("page")==="2")).toBe(true);
      await expect(page.getByRole("button", { name: "Sayfa 2", exact: true })).toHaveAttribute("aria-current", "page");
    });
  }
}

test("mobile native banking filter starts closed and retains a selected criterion", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openList(page, "native-bank");
  const toggle = page.getByRole("button", { name: "Filtre paneli", exact: true });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  const filter = page.locator(".list-workspace-filters");
  const status = filter.getByRole("combobox", { name: "Durum", exact: true });
  await status.click();
  await page.getByRole("option", { name: "Pasif", exact: true }).click();
  await expect(toggle).toHaveAttribute("aria-description", "1 etkin filtre");
  await toggle.click();
  await toggle.click();
  await expect(status).toContainText("Pasif");
});

test("a mandatory filter stays available initially on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openList(page, "required-filter");
  await expect(page.getByRole("button", { name: "Filtre paneli", exact: true })).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("textbox", { name: "Cari seçimi" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Cari seçimi" })).toHaveAttribute("required", "");
});
