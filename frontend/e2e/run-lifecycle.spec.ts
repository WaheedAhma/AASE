import { expect, test } from "@playwright/test";

const API = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000";

test("landing page is a decision workspace, not a chatbot", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Hard decisions");
  await expect(page.getByText(/Internal Consistency Score/i)).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Open a workspace/i })).toBeVisible();
});

test("create a workspace, start a run, see live state via SSE", async ({ page, request }) => {
  const health = await request.get(`${API}/health`);
  test.skip(!health.ok(), "backend is not running");

  const project = await request.post(`${API}/v1/projects`, {
    data: { name: `E2E ${Date.now()}` },
  });
  expect(project.ok()).toBeTruthy();
  const { id: projectId } = (await project.json()) as { id: string };

  await page.goto(`/workspace/${projectId}/new`);
  await page.getByPlaceholder(/Should we launch Product X/i).fill(
    "Should we launch Product X in Germany this year with a EUR 2M budget?",
  );
  await page.getByRole("button", { name: /Ask the strategy team/i }).click();

  await expect(page.getByTestId("live-status")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("run-state")).toBeVisible();
  const state = await page.getByTestId("run-state").innerText();
  expect(state.length).toBeGreaterThan(2);
});
