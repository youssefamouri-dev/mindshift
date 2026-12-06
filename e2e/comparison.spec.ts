import { test, expect } from "@playwright/test";

test.describe("ThinkWise comparison screen", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  // ── layout ──────────────────────────────────────────────────────────────────

  test("shows the ThinkWise heading", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "ThinkWise" })).toBeVisible();
  });

  test("shows the historical benchmark card", async ({ page }) => {
    await expect(page.getByText("Historical Benchmark")).toBeVisible();
    await expect(page.getByText("GPQA Diamond")).toBeVisible();
    await expect(page.getByText("5.01 Wh")).toBeVisible();
    await expect(page.getByText("21.72 Wh")).toBeVisible();
  });

  // ── prompt selector ──────────────────────────────────────────────────────────

  test("shows three prompt tabs", async ({ page }) => {
    await expect(page.getByRole("tab", { name: "Deduplication" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Interval Coverage" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Custom" })).toBeVisible();
  });

  test("deduplication tab shows prompt and criteria", async ({ page }) => {
    await expect(page.getByText("uniqueInOrder").first()).toBeVisible();
    await expect(page.getByText("Return the distinct IDs in first-seen order.")).toBeVisible();
  });

  test("interval coverage tab shows prompt and criteria", async ({ page }) => {
    await page.getByRole("tab", { name: "Interval Coverage" }).click();
    await expect(page.getByText("totalCoveredMinutes").first()).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "half-open interval" })).toBeVisible();
  });

  test("custom tab shows textarea", async ({ page }) => {
    await page.getByRole("tab", { name: "Custom" }).click();
    await expect(page.getByPlaceholder("Paste your coding prompt here")).toBeVisible();
  });

  test("run button is disabled on custom tab with empty input", async ({ page }) => {
    await page.getByRole("tab", { name: "Custom" }).click();
    await expect(page.getByRole("button", { name: "Run comparison" })).toBeDisabled();
  });

  test("run button is enabled when custom text is entered", async ({ page }) => {
    await page.getByRole("tab", { name: "Custom" }).click();
    await page.getByPlaceholder("Paste your coding prompt here").fill("sort an array");
    await expect(page.getByRole("button", { name: "Run comparison" })).toBeEnabled();
  });

  // ── mock mode comparison ──────────────────────────────────────────────────────

  test("running deduplication shows low recommendation", async ({ page }) => {
    await page.getByRole("button", { name: "Run comparison" }).click();
    await expect(page.getByText("mock", { exact: false })).toBeVisible();
    await expect(page.getByText("Recommendation")).toBeVisible();
    await expect(page.getByText("low").first()).toBeVisible();
  });

  test("running interval coverage shows medium recommendation", async ({ page }) => {
    await page.getByRole("tab", { name: "Interval Coverage" }).click();
    await page.getByRole("button", { name: "Run comparison" }).click();
    await expect(page.getByText("medium").first()).toBeVisible();
  });

  test("running unknown custom prompt shows high recommendation", async ({ page }) => {
    await page.getByRole("tab", { name: "Custom" }).click();
    await page.getByPlaceholder("Paste your coding prompt here").fill("implement a red-black tree");
    await page.getByRole("button", { name: "Run comparison" }).click();
    await expect(page.getByText("high").first()).toBeVisible();
  });

  test("shows no-effort-difference banner for high fallback", async ({ page }) => {
    await page.getByRole("tab", { name: "Custom" }).click();
    await page.getByPlaceholder("Paste your coding prompt here").fill("implement a red-black tree");
    await page.getByRole("button", { name: "Run comparison" }).click();
    await expect(page.getByText("effort difference to compare")).toBeVisible();
  });

  test("shows two answer cards after running", async ({ page }) => {
    await page.getByRole("button", { name: "Run comparison" }).click();
    await expect(page.getByRole("button", { name: "Pass" }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Fail" }).first()).toBeVisible();
  });

  test("metrics show unavailable in mock mode", async ({ page }) => {
    await page.getByRole("button", { name: "Run comparison" }).click();
    const unavailableItems = page.getByText("unavailable");
    await expect(unavailableItems.first()).toBeVisible();
  });

  // ── verdict buttons ───────────────────────────────────────────────────────────

  test("pass button updates verdict badge", async ({ page }) => {
    await page.getByRole("button", { name: "Run comparison" }).click();
    await page.getByRole("button", { name: "Pass" }).first().click();
    await expect(page.getByText("pass").first()).toBeVisible();
  });

  test("fail button updates verdict badge", async ({ page }) => {
    await page.getByRole("button", { name: "Run comparison" }).click();
    await page.getByRole("button", { name: "Fail" }).first().click();
    await expect(page.getByText("fail").first()).toBeVisible();
  });

  test("switching tabs resets results", async ({ page }) => {
    await page.getByRole("button", { name: "Run comparison" }).click();
    await expect(page.getByText("Recommendation")).toBeVisible();
    await page.getByRole("tab", { name: "Interval Coverage" }).click();
    await expect(page.getByText("Recommendation")).not.toBeVisible();
  });

  // ── replay mode ───────────────────────────────────────────────────────────────

  test("load replay button is visible on prepared tabs", async ({ page }) => {
    await expect(page.getByRole("button", { name: "Load replay" })).toBeVisible();
  });

  test("load replay button is not visible on custom tab", async ({ page }) => {
    await page.getByRole("tab", { name: "Custom" }).click();
    await expect(page.getByRole("button", { name: "Load replay" })).not.toBeVisible();
  });

  test("load replay shows real metrics", async ({ page }) => {
    await page.getByRole("button", { name: "Load replay" }).click();
    await expect(page.getByText("1183 ms")).toBeVisible();
  });

  // ── partial failure ───────────────────────────────────────────────────────────

  test("simulate failure shows inconclusive banner", async ({ page }) => {
    await page.getByRole("tab", { name: "Custom" }).click();
    await page.getByPlaceholder("Paste your coding prompt here").fill("sort an array");
    await page.getByLabel("Simulate high-effort failure").check();
    await page.getByRole("button", { name: "Run comparison" }).click();
    await expect(page.getByText("inconclusive")).toBeVisible();
  });

  test("failed attempt shows error card", async ({ page }) => {
    await page.getByRole("tab", { name: "Custom" }).click();
    await page.getByPlaceholder("Paste your coding prompt here").fill("sort an array");
    await page.getByLabel("Simulate high-effort failure").check();
    await page.getByRole("button", { name: "Run comparison" }).click();
    await expect(page.getByText("This attempt failed")).toBeVisible();
  });
});
