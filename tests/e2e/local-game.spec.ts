import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { PreviewServer } from "vite";
import { serveGame } from "../../apps/web/play.ts";
import { writeTestProject } from "../support/porymap-project.ts";

let server: PreviewServer;
let temporary: string;

test.beforeAll(async () => {
  temporary = await mkdtemp(join(tmpdir(), "poketrole-e2e-"));
  server = await serveGame(await writeTestProject(temporary), 0);
});

test.afterAll(async () => {
  await server?.close();
  if (temporary) await rm(temporary, { recursive: true, force: true });
});

function position(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("poketrole/test-import/0.1.0") ?? "null")?.position);
}

test("gioca dal progetto locale e ripristina i progressi", async ({ page }) => {
  const local = server.resolvedUrls!.local[0];
  const origin = new URL(local).origin;
  const external: string[] = [];
  const errors: string[] = [];
  await page.context().route("**/*", (route) => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    external.push(route.request().url());
    return route.abort();
  });
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto(local);
  const canvas = page.getByLabel("Mappa di gioco");
  await expect(page.getByRole("heading", { name: "Mappa A" })).toBeVisible();
  await expect(canvas).toBeFocused();
  await expect(canvas).toHaveAttribute("width", "80");
  await expect(canvas).toHaveAttribute("height", "64");
  const sample = await canvas.evaluate((element: HTMLCanvasElement) =>
    [...element.getContext("2d")!.getImageData(24, 28, 1, 1).data]);
  expect(sample).toEqual([230, 96, 60, 255]);

  await page.keyboard.press("ArrowUp");
  await expect.poll(() => position(page)).toMatchObject({ x: 1, y: 1 });
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => position(page)).toMatchObject({ x: 2, y: 1 });
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("e");
  await expect(page.getByRole("status")).toHaveText("Test di interazione.");
  await page.keyboard.press("e");

  for (let step = 0; step < 3; step++) await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("heading", { name: "Mappa B" })).toBeVisible();
  for (let step = 0; step < 2; step++) await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("heading", { name: "Mappa C" })).toBeVisible();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("heading", { name: "Mappa B" })).toBeVisible();

  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("status")).toHaveText("Hai raccolto Oggetto di test.");
  await page.getByRole("button", { name: "Continua" }).click();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("status")).toHaveText(/Creatura di test/);
  const capture = page.getByRole("button", { name: "Cattura" });
  await expect(capture).toBeDisabled();
  await page.getByRole("button", { name: "Attacca" }).click();
  await page.getByRole("button", { name: "Attacca" }).click();
  await capture.click();
  await expect(page.getByRole("status")).toHaveText("Hai catturato Creatura di test.");

  await page.reload();
  await expect(page.getByRole("heading", { name: "Mappa B" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Progressi" })).toContainText("Oggetto di test");
  await expect(page.getByRole("complementary", { name: "Progressi" })).toContainText("Creatura di test");
  await expect.poll(() => position(page)).toEqual({ mapId: "MAP_B", x: 3, y: 3 });
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});
