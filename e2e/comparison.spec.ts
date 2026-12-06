import { test, expect } from "@playwright/test";

test.describe("ThinkWise comparison screen", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  // ── layout ──────────────────────────────────────────────────────────────────

  test("shows the ThinkWise heading", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "ThinkWise" })).toBeVisible();
  });

  test("shows the historical benchmark table", async ({ page }) => {
    await expect(page.getByRole("table", { name: "Historical benchmark" })).toBeVisible();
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

  test("keeps tabs and results within a narrow viewport", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.getByRole("tab", { name: "Interval Coverage" }).click();
    await page.getByRole("button", { name: "Run mock" }).click();
    await expect(page.getByRole("heading", { name: "Comparison results" })).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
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
    await expect(page.getByRole("textbox", { name: "Coding prompt" })).toBeVisible();
  });

  test("run button is disabled on custom tab with empty input", async ({ page }) => {
    await page.getByRole("tab", { name: "Custom" }).click();
    await expect(page.getByRole("button", { name: "Run mock" })).toBeDisabled();
  });

  test("run button is enabled when custom text is entered", async ({ page }) => {
    await page.getByRole("tab", { name: "Custom" }).click();
    await page.getByPlaceholder("Paste your coding prompt here").fill("sort an array");
    await expect(page.getByRole("button", { name: "Run mock" })).toBeEnabled();
  });

  // ── mock mode comparison ──────────────────────────────────────────────────────

  test("running deduplication shows low recommendation", async ({ page }) => {
    await page.getByRole("button", { name: "Run mock" }).click();
    await expect(page.getByText("mock", { exact: true })).toBeVisible();
    await expect(page.getByText("Recommendation")).toBeVisible();
    await expect(page.getByText("low").first()).toBeVisible();
  });

  test("running interval coverage shows medium recommendation", async ({ page }) => {
    await page.getByRole("tab", { name: "Interval Coverage" }).click();
    await page.getByRole("button", { name: "Run mock" }).click();
    await expect(page.getByText("medium").first()).toBeVisible();
  });

  test("running unknown custom prompt shows high recommendation", async ({ page }) => {
    await page.getByRole("tab", { name: "Custom" }).click();
    await page.getByPlaceholder("Paste your coding prompt here").fill("implement a red-black tree");
    await page.getByRole("button", { name: "Run mock" }).click();
    await expect(page.getByText("high").first()).toBeVisible();
  });

  test("shows no-effort-difference banner for high fallback", async ({ page }) => {
    await page.getByRole("tab", { name: "Custom" }).click();
    await page.getByPlaceholder("Paste your coding prompt here").fill("implement a red-black tree");
    await page.getByRole("button", { name: "Run mock" }).click();
    await expect(page.getByText("Both attempts used high effort.", { exact: false })).toBeVisible();
  });

  test("shows the ThinkWise and fixed high attempts after running", async ({ page }) => {
    await page.getByRole("button", { name: "Run mock" }).click();
    await expect(page.getByRole("region", { name: "ThinkWise", exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Fixed high" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Pass" }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Fail" }).first()).toBeVisible();
  });

  test("metrics show unavailable in mock mode", async ({ page }) => {
    await page.getByRole("button", { name: "Run mock" }).click();
    const unavailableItems = page.getByText("unavailable");
    await expect(unavailableItems.first()).toBeVisible();
  });

  // ── verdict buttons ───────────────────────────────────────────────────────────

  test("pass button updates the verdict", async ({ page }) => {
    await page.getByRole("button", { name: "Run mock" }).click();
    const pass = page.getByRole("button", { name: "Pass", exact: true }).first();
    await pass.click();
    await expect(pass).toHaveAttribute("aria-pressed", "true");
  });

  test("fail button updates the verdict", async ({ page }) => {
    await page.getByRole("button", { name: "Run mock" }).click();
    const fail = page.getByRole("button", { name: "Fail", exact: true }).first();
    await fail.click();
    await expect(fail).toHaveAttribute("aria-pressed", "true");
  });

  test("a saved Live pair submits each verdict and keeps the last confirmed verdict on failure", async ({ page }) => {
    const runId = "12345678-abcd-4321-8acd-123456789abc";
    const attempt = {
      status: "completed", answer: "export const answer = 1;", elapsedMs: 50,
      inputTokens: 20, outputTokens: 10, reasoningTokens: 0, verdict: "pending", error: null,
    };
    const updates: unknown[] = [];
    await page.route("**/api/comparison", async (route) => {
      const request = route.request();
      if (request.method() === "POST") {
        expect(request.postDataJSON()).toEqual({ mode: "live", promptId: "deduplication" });
        await route.fulfill({ json: {
          runId, mode: "live", model: "controlled-model", status: "completed", saveError: null,
          prompt: "Deduplicate IDs", recommendation: { effort: "low", rationale: "Standalone deduplication." },
          attempts: [{ ...attempt, effort: "low" }, { ...attempt, effort: "high" }],
        } });
      } else {
        const update = request.postDataJSON();
        updates.push(update);
        await route.fulfill({ status: updates.length === 3 ? 502 : 200, json: update });
      }
    });

    await page.getByRole("button", { name: "Run live" }).click();
    await expect(page.getByText("Prompt and answers saved to Supabase.")).toBeVisible();
    await page.getByRole("button", { name: "Pass", exact: true }).first().click();
    await page.getByRole("button", { name: "Fail", exact: true }).last().click();
    await page.getByRole("button", { name: "Fail", exact: true }).first().click();
    await expect(page.getByRole("alert").filter({ hasText: "Verdict could not be saved." })).toBeVisible();
    await expect(page.locator("span").filter({ hasText: /^pass$/ })).toBeVisible();
    expect(updates).toEqual([
      { runId, attempt: "recommended", verdict: "pass" },
      { runId, attempt: "baseline", verdict: "fail" },
      { runId, attempt: "recommended", verdict: "fail" },
    ]);
  });

  test("switching tabs resets results", async ({ page }) => {
    await page.getByRole("button", { name: "Run mock" }).click();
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

  test("load replay falls back to Mock when a measured capture is unavailable", async ({ page }) => {
    await page.getByRole("button", { name: "Load replay" }).click();
    await expect(page.getByText("mock", { exact: true })).toBeVisible();
    await expect(page.getByText("unavailable").first()).toBeVisible();
  });

  // ── partial failure ───────────────────────────────────────────────────────────

  test("simulate failure shows inconclusive banner", async ({ page }) => {
    await page.getByRole("tab", { name: "Custom" }).click();
    await page.getByPlaceholder("Paste your coding prompt here").fill("sort an array");
    await page.getByLabel("Simulate high-effort failure").check();
    await page.getByRole("button", { name: "Run mock" }).click();
    await expect(page.getByText("inconclusive", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Retry comparison" })).toBeVisible();
  });

  test("failed attempt shows error card", async ({ page }) => {
    await page.getByRole("tab", { name: "Custom" }).click();
    await page.getByPlaceholder("Paste your coding prompt here").fill("sort an array");
    await page.getByLabel("Simulate high-effort failure").check();
    await page.getByRole("button", { name: "Run mock" }).click();
    await expect(page.getByText("This attempt failed")).toBeVisible();
  });
});
