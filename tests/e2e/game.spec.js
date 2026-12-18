// Spielt ganze Partien ueber die Oberflaeche (Testmodus: stumm, Zustand lesbar).
import { test, expect } from '@playwright/test';

function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}

const state = (page) => page.evaluate(() => window.__mockster);

// Richtige Luecke fuer den aktuellen Song in der Zeitleiste des Teams am Zug.
function rightSlot(s) {
  const g = s.game;
  const tl = g.players[g.turn].timeline;
  const y = s.songs[g.current.songId].year;
  for (let i = 0; i <= tl.length; i++) {
    const l = i > 0 ? s.songs[tl[i - 1]].year : -Infinity;
    const r = i < tl.length ? s.songs[tl[i]].year : Infinity;
    if (l <= y && y <= r) return i;
  }
  return 0;
}

async function playToEnd(page, { mistakeEvery = 3, challenge = true, maxSteps = 600 } = {}) {
  let step = 0;
  for (; step < maxSteps; step++) {
    if (await page.locator('[data-action="again"]').count()) break;
    const s = await state(page);
    const g = s.game;
    if (g.phase === 'listen') {
      await page.locator('[data-action="play"]').click();
      const n = g.players[g.turn].timeline.length;
      const good = rightSlot(s);
      const wrong = step % mistakeEvery === 0 && n > 0;
      const slot = wrong ? (good === 0 ? n : 0) : good;
      await page.locator(`[data-action="slot"][data-i="${slot}"]`).click();
      await page.locator('[data-action="place"]').click();
    } else if (g.phase === 'placed') {
      const btn = page.locator('[data-action="challenge"]').first();
      if (challenge && (await btn.count())) {
        await btn.click();
        const free = page.locator('[data-action="cslot"]:not([disabled])').first();
        await free.click();
        await page.locator('[data-action="challenge-confirm"]').click();
      }
      await page.locator('[data-action="reveal"]').click();
    } else if (g.phase === 'reveal' || g.phase === 'over') {
      const guess = page.locator(`[data-action="guess"][data-v="${step % 2 ? 'yes' : 'no'}"]`);
      if (await guess.count()) await guess.click();
      const nx = page.locator('[data-action="next"], [data-action="results"]');
      await nx.click();
    }
  }
  expect(step).toBeLessThan(maxSteps);
}

async function checkFinal(page) {
  const s = await state(page);
  const g = s.game;
  expect(g.phase).toBe('over');
  for (const p of g.players) {
    const ys = p.timeline.map((id) => s.songs[id].year);
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
  }
  const all = g.players.flatMap((p) => p.timeline);
  expect(new Set(all).size).toBe(all.length);
  await expect(page.locator('h1')).toBeVisible();
}

test('3 Teams spielen bis zum Sieg, mit Einspruch', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./?test&seed=7&teams=Rot,Blau,Gruen');
  await page.locator('[data-action="new"]').click();
  await page.locator('[data-action="target"][data-v="5"]').click();
  await page.locator('[data-action="start"]').click();
  await expect(page.locator('.score')).toHaveCount(3);
  await playToEnd(page);
  await checkFinal(page);
  await expect(page.locator('h1')).toContainText(/gewinnt|Gleichstand/);
  await page.screenshot({ path: `test-results/ende-${test.info().project.name}.png`, fullPage: true });
  expect(errors).toEqual([]);
});

test('Solo endet nach 3 Fehlern', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./?test&seed=3&teams=Jona');
  await page.locator('[data-action="new"]').click();
  await expect(page.getByText('Solo: kein Einspruch')).toBeVisible();
  await page.locator('[data-action="start"]').click();
  await playToEnd(page, { mistakeEvery: 1 });
  const s = await state(page);
  expect(s.game.winner.reason).toBe('lives');
  await expect(page.locator('h1')).toContainText('Karten');
  expect(errors).toEqual([]);
});

test('10 Teams: Grenze, Ziel passt sich an, eine Runde', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./?test&seed=11');
  await page.locator('[data-action="new"]').click();
  const add = page.locator('[data-action="team-add"]');
  for (let i = 0; i < 8; i++) await add.click();
  await expect(page.locator('[data-input="team-name"]')).toHaveCount(10);
  await expect(add).toBeDisabled();
  await expect(page.locator('[data-action="target"][data-v="7"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-input="team-name"]').nth(0).fill('Die <b>Lauten</b>');
  await page.locator('[data-action="start"]').click();
  await expect(page.locator('.score')).toHaveCount(10);
  // Name wird als Text angezeigt, nicht als HTML.
  await expect(page.locator('.score').first()).toContainText('Die <b>Lauten</b>');
  for (let t = 0; t < 10; t++) {
    const s = await state(page);
    expect(s.game.turn).toBe(t);
    await page.locator(`[data-action="slot"][data-i="${rightSlot(s)}"]`).click();
    await page.locator('[data-action="place"]').click();
    if ((await state(page)).game.phase === 'placed') await page.locator('[data-action="reveal"]').click();
    await page.locator('[data-action="next"]').click();
  }
  expect((await state(page)).game.round).toBe(2);
  expect(errors).toEqual([]);
});

test('Spielstand ueberlebt Neuladen', async ({ page }) => {
  await page.goto('./?test&seed=5&teams=A,B');
  await page.locator('[data-action="new"]').click();
  await page.locator('[data-action="start"]').click();
  const s1 = await state(page);
  await page.locator(`[data-action="slot"][data-i="${rightSlot(s1)}"]`).click();
  await page.locator('[data-action="place"]').click();
  if ((await state(page)).game.phase === 'placed') await page.locator('[data-action="reveal"]').click();
  await page.locator('[data-action="next"]').click();
  const before = (await state(page)).game;
  await page.reload();
  await expect(page.locator('[data-action="resume"]')).toBeVisible();
  await page.locator('[data-action="resume"]').click();
  const after = (await state(page)).game;
  expect(after.turn).toBe(before.turn);
  expect(after.current.songId).toBe(before.current.songId);
  expect(after.players.map((p) => p.timeline)).toEqual(before.players.map((p) => p.timeline));
});

test('Joker: ueberspringen und Menue beenden', async ({ page }) => {
  await page.goto('./?test&seed=9&teams=A,B');
  await page.locator('[data-action="new"]').click();
  await page.locator('[data-action="start"]').click();
  const first = (await state(page)).game.current.songId;
  await page.locator('[data-action="skip"]').click();
  const s = await state(page);
  expect(s.game.current.songId).not.toBe(first);
  expect(s.game.players[0].jokers).toBe(1);
  await page.locator('[data-action="menu"]').click();
  await page.locator('[data-action="quit-ask"]').click();
  await page.locator('[data-action="quit"]').click();
  await expect(page.locator('[data-action="again"]')).toBeVisible();
  await page.locator('[data-action="again"]').click();
  await expect(page.locator('[data-action="play"]')).toBeVisible();
});

test('Leerer Stapel: Spiel endet sauber mit Rangliste', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./?test&seed=2&teams=A,B');
  await page.locator('[data-action="new"]').click();
  // nur die 50er: kleiner Stapel, hohes Ziel
  await page.locator('summary', { hasText: 'Jahrzehnte' }).click();
  for (const d of [1960, 1970, 1980, 1990, 2000, 2010, 2020]) await page.locator(`[data-action="decade"][data-v="${d}"]`).click();
  await page.locator('[data-action="target"][data-v="15"]').click();
  await page.locator('[data-action="start"]').click();
  // immer ueberspringen bzw. falsch setzen, bis der Stapel leer ist
  await playToEnd(page, { mistakeEvery: 1, challenge: false, maxSteps: 400 });
  const s = await state(page);
  expect(s.game.winner.reason).toBe('deck');
  await expect(page.locator('[data-action="again"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Tischmodus: Bildschirm dreht sich zum Team am Zug und zum Einspruch', async ({ page }, info) => {
  test.skip(info.project.name === 'handy', 'nur auf grossen Bildschirmen');
  const errors = watchErrors(page);
  await page.goto('./?test&seed=5&teams=Hier,Drueben');
  await page.locator('[data-action="new"]').click();
  await page.locator('[data-action="table"][data-v="true"]').click();
  // Team 1 sitzt hier, Team 2 gegenueber (Standard), Team 2 einmal hin und zurueck schalten
  await expect(page.locator('[data-action="side"][data-i="1"]')).toHaveText('gegenüber');
  await page.locator('[data-action="side"][data-i="1"]').click();
  await expect(page.locator('[data-action="side"][data-i="1"]')).toHaveText('hier');
  await page.locator('[data-action="side"][data-i="1"]').click();
  await page.locator('[data-action="start"]').click();

  const flipped = () => page.evaluate(() => document.body.classList.contains('flip'));
  expect(await flipped()).toBe(false);

  // Team 1 setzt, Team 2 legt Einspruch ein: Bildschirm dreht sich zu Team 2
  let s = await state(page);
  await page.locator(`[data-action="slot"][data-i="${rightSlot(s)}"]`).click();
  await page.locator('[data-action="place"]').click();
  await page.locator('[data-action="challenge"]').first().click();
  expect(await flipped()).toBe(true);
  await page.locator('[data-action="challenge-cancel"]').click();
  expect(await flipped()).toBe(false);
  await page.locator('[data-action="reveal"]').click();
  await page.locator('[data-action="next"]').click();

  // Team 2 ist dran: gedreht; Klicks funktionieren auch gedreht
  expect(await flipped()).toBe(true);
  s = await state(page);
  await page.locator(`[data-action="slot"][data-i="${rightSlot(s)}"]`).click();
  await page.locator('[data-action="place"]').click();
  if ((await state(page)).game.phase === 'placed') await page.locator('[data-action="reveal"]').click();
  await page.locator('[data-action="next"]').click();
  expect(await flipped()).toBe(false);

  // Ergebnis zeigt wieder zur eigenen Seite
  await page.locator('[data-action="menu"]').click();
  await page.locator('[data-action="quit-ask"]').click();
  await page.locator('[data-action="quit"]').click();
  expect(await flipped()).toBe(false);
  expect(errors).toEqual([]);
});
