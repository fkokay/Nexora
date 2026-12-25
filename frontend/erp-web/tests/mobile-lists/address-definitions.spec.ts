import { expect, test, type Page } from "@playwright/test";
import { mockApi } from "./fixtureData.js";

const origin = "http://127.0.0.1:5302";
async function openAddresses(page: Page) {
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if (route.request().method() !== "GET") return route.abort();
    return route.fulfill({ json: mockApi("address-definitions", url.href) });
  });
  await page.goto("/tests/mobile-lists/fixture.html?screen=address-definitions");
  await expect(page.getByRole("heading", { name: "Ankara ilçeleri" })).toBeVisible();
  await expect(page.locator(".cld-district-footer")).toHaveText("40 ilçe gösteriliyor");
}
async function measure(page: Page) {
  return page.evaluate(() => {
    const layout = document.querySelector<HTMLElement>(".cld-layout")!;
    const province = document.querySelector<HTMLElement>(".cld-province-list")!;
    const districts = document.querySelector<HTMLElement>(".cld-grid .advanced-grid-scroll")!;
    const heading = document.querySelector<HTMLElement>(".cld-heading h1")!;
    const newProvince = document.querySelector<HTMLElement>(".cld-provinces .cld-head-action")!;
    const newDistrict = document.querySelector<HTMLElement>(".cld-head-actions > .primary")!;
    return {
      top: layout.getBoundingClientRect().top, bottom: layout.getBoundingClientRect().bottom,
      height: layout.getBoundingClientRect().height, viewport: window.innerHeight,
      provinceHeight: province.clientHeight, provinceScroll: province.scrollHeight,
      districtHeight: districts.clientHeight, districtScroll: districts.scrollHeight,
      heading: getComputedStyle(heading).fontSize,
      provinceButton: { color: getComputedStyle(newProvince).backgroundColor, height: newProvince.getBoundingClientRect().height },
      districtButton: { color: getComputedStyle(newDistrict).backgroundColor, height: newDistrict.getBoundingClientRect().height },
      scrollWidth: document.documentElement.scrollWidth, screenWidth: document.documentElement.clientWidth,
    };
  });
}

for (const [width, height] of [[1024, 768], [1440, 900], [1440, 1100]]) {
  test(`address definitions ${width} x ${height}: both lists fill their workspace`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openAddresses(page);
    await expect.poll(() => page.locator(".cld-layout").evaluate(element =>
      (element as HTMLElement).style.getPropertyValue("--list-workspace-height"))).not.toBe("");
    const result = await measure(page);
    console.log(JSON.stringify(result));
    expect(result.viewport - result.bottom).toBeGreaterThanOrEqual(15);
    expect(result.viewport - result.bottom).toBeLessThanOrEqual(30);
    expect(result.districtHeight).toBeGreaterThan(height - 420);
    expect(result.provinceScroll).toBeGreaterThan(result.provinceHeight);
    expect(result.districtScroll).toBeGreaterThan(result.districtHeight);
    expect(result.heading).toBe("20px");
    expect(result.provinceButton).toEqual(result.districtButton);
    expect(result.scrollWidth).toBe(result.screenWidth);
    await page.getByRole("searchbox", { name: "İlçe ara" }).fill("QA İlçe 39");
    await expect(page.locator(".cld-district-footer")).toHaveText("1 ilçe gösteriliyor");
    await expect(page.getByText("QA İlçe 39", {exact:true})).toBeVisible();
    const filtered = await measure(page);
    expect(filtered.height).toBeCloseTo(result.height, 0);
    await page.getByRole("button", { name: /İstanbul/ }).click();
    await expect(page.getByRole("heading", { name: "İstanbul ilçeleri" })).toBeVisible();
    await expect(page.getByText("Kadıköy", {exact:true})).toBeVisible();
    await page.getByRole("button", { name: "Yeni ilçe", exact:true }).click();
    await expect(page.getByRole("dialog", { name: "İlçe tanımı" })).toBeVisible();
    await page.getByRole("button", { name: "Vazgeç", exact:true }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
  });
}
test("mobile address definition keeps compact province selector and legible grid", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAddresses(page);
  const change = page.getByRole("button", { name: "İl değiştir" });
  await expect(change).toBeVisible();
  await expect(change).toHaveAttribute("aria-expanded", "false");
  await change.click();
  await expect(page.getByRole("button", { name: "İlleri gizle" })).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("button", { name: /İstanbul/ }).click();
  await expect(page.getByRole("heading", { name: "İstanbul ilçeleri" })).toBeVisible();
  await expect(page.getByText("Kadıköy", {exact:true})).toBeVisible();
  expect(await page.locator(".cld-heading h1").evaluate(element => getComputedStyle(element).fontSize)).toBe("20px");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expect(page.getByRole("button", { name: "İl değiştir" })).toHaveAttribute("aria-expanded", "false");
});
