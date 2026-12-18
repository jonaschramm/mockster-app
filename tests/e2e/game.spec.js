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
      const place = page.locator('[data-action="place"]');
      if (await place.count()) await place.click();
    } else if (g.phase === 'placed') {
      const btn = page.locator('[data-action="challenge"]').first();
      if (challenge && (await btn.count())) {
        await btn.click();
        const free = page.locator('[data-action="cslot"]:not([disabled])').first();
        await free.click();
        const confirm = page.locator('[data-action="challenge-confirm"]');
        if (await confirm.count()) await confirm.click();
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
  await expect(page.locator('.score, .zone')).toHaveCount(3);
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
  await expect(page.locator('.score, .zone')).toHaveCount(10);
  // Name wird als Text angezeigt, nicht als HTML.
  await expect(page.locator('.score, .zone').first()).toContainText('Die <b>Lauten</b>');
  for (let t = 0; t < 10; t++) {
    const s = await state(page);
    expect(s.game.turn).toBe(t);
    await page.locator(`[data-action="slot"][data-i="${rightSlot(s)}"]`).click();
    const place = page.locator('[data-action="place"]');
    if (await place.count()) await place.click();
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
  const place = page.locator('[data-action="place"]');
  if (await place.count()) await place.click();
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

// Verdeckte Karte per Finger (Maus) auf die Luecke k der aktiven Reihe ziehen.
async function dragTo(page, k) {
  const from = await page.locator('[data-drag="mystery"]').boundingBox();
  const to = await page.locator(`.zone.turn [data-action="slot"][data-i="${k}"]`).boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await page.mouse.up();
}

// Der Song, der gerade laeuft, darf vor dem Aufdecken nirgends stehen.
async function expectHidden(page) {
  const s = await state(page);
  const song = s.songs[s.game.current.songId];
  const text = await page.locator('#app').innerText();
  // Was schon offen in einer Reihe liegt (gleicher Interpret, gleiches Jahr), darf natuerlich sichtbar sein.
  const open = s.game.players.flatMap((p) => p.timeline).map((id) => s.songs[id]);
  if (!open.some((o) => o.title.includes(song.title))) expect(text).not.toContain(song.title);
  if (!open.some((o) => o.artist.includes(song.artist))) expect(text).not.toContain(song.artist);
  if (!open.some((o) => o.year === song.year)) expect(text).not.toContain(String(song.year));
}

test('Song bleibt bis zum Aufdecken verdeckt', async ({ page }) => {
  await page.goto('./?test&seed=8&teams=A,B,C');
  await page.locator('[data-action="new"]').click();
  await page.locator('[data-action="start"]').click();
  for (let k = 0; k < 6; k++) {
    await expectHidden(page);
    const s = await state(page);
    await page.locator(`[data-action="slot"][data-i="${rightSlot(s)}"]`).click();
    const place = page.locator('[data-action="place"]');
    if (await place.count()) await place.click();
    if ((await state(page)).game.phase === 'placed') {
      await expectHidden(page);
      await page.locator('[data-action="reveal"]').click();
    }
    await page.locator('[data-action="next"]').click();
  }
});

for (const teams of ['Nord,Sued', 'A,B,C', 'A,B,C,D', 'A,B,C,D,E,F', 'A,B,C,D,E,F,G,H,I,J']) {
  test(`Tischmodus ${teams.split(',').length} Teams: Karte ziehen, loslassen, Einspruch, Aufdecken`, async ({ page }, info) => {
    test.skip(info.project.name !== 'ipad', 'nur iPad');
    const errors = watchErrors(page);
    await page.goto(`./?test&seed=11&teams=${teams}`);
    await page.locator('[data-action="new"]').click();
    await expect(page.locator('.seatmap')).toBeVisible();
    await page.locator('[data-action="start"]').click();
    const n = teams.split(',').length;
    await expect(page.locator('.zone')).toHaveCount(n);

    // Jede belegte Seite hat eine Beschriftung, nur die Karte dreht sich.
    await expect(page.locator('[data-drag="mystery"]')).toHaveText('');
    for (let turn = 0; turn < n + 1; turn++) {
      const s = await state(page);
      const g = s.game;
      const zoneDeg = await page.locator(`.zone[data-zone="${g.turn}"]`).evaluate((el) => el.style.getPropertyValue('--a'));
      expect(await page.locator('.mystery').evaluate((el) => el.style.getPropertyValue('--deg'))).toBe(zoneDeg);
      const angles = (selector, prop) => page.locator(selector).evaluateAll((els, key) => els.map(el => el.style.getPropertyValue(key)), prop);
      expect(await angles('.c-label', '--s')).toEqual([...new Set(await angles('.zone', '--a'))]);
      await expectHidden(page);

      // Ziehen und loslassen: richtig in jedem zweiten Zug, sonst ganz vorne oder hinten
      const good = rightSlot(s);
      const tl = g.players[g.turn].timeline.length;
      const slot = turn % 2 ? good : good === 0 ? tl : 0;
      await dragTo(page, slot);
      const after = (await state(page)).game;
      expect(after.phase === 'placed' || after.phase === 'reveal').toBe(true);
      expect(after.current.slot).toBe(slot);

      if (after.phase === 'placed') {
        // ein anderes Team legt Einspruch ein: Karte bleibt bis zur Entscheidung verdeckt
        await expectHidden(page);
        await page.locator('[data-action="challenge"]').first().click();
        await expect(page.locator('[data-action="reveal"]')).toBeDisabled();
        await page.locator('[data-action="cslot"]').first().click();
        await expectHidden(page);
        await page.locator('[data-action="reveal"]').click();
      }
      const song = s.songs[g.current.songId];
      await expect(page.locator('.zone.turn :is(.new,.ghost) .y')).toHaveText(String(song.year));
      await expect(page.locator('.track strong')).toHaveText(song.title);
      await expect(page.locator('.track span')).toHaveText(song.artist);
      await page.locator('[data-action="guess"][data-v="yes"]').click();
      await page.locator('[data-action="next"], [data-action="results"]').click();
      if (await page.locator('[data-action="again"]').count()) break;
    }
    // Daten stimmen: jede Zeitleiste sortiert
    const end = await state(page);
    for (const p of end.game.players) {
      const ys = p.timeline.map((id) => end.songs[id].year);
      expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    }
    expect(errors).toEqual([]);
  });
}

test('Tischmodus: Karte ausserhalb der Reihe loslassen legt nichts fest', async ({ page }, info) => {
  test.skip(info.project.name !== 'ipad', 'nur iPad');
  await page.goto('./?test&seed=3&teams=A,B');
  await page.locator('[data-action="new"]').click();
  await page.locator('[data-action="start"]').click();
  const from = await page.locator('[data-drag="mystery"]').boundingBox();
  await page.mouse.move(from.x + 10, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(from.x + 200, from.y - 60, { steps: 5 });
  await page.mouse.up();
  expect((await state(page)).game.phase).toBe('listen');
  await expect(page.locator('[data-drag="mystery"]')).toBeVisible();
});

test('Vorschau spielt wirklich Ton (Netz, nicht in CI)', async ({ page }, info) => {
  test.skip(!!process.env.CI || info.project.name !== 'desktop', 'braucht Netz, einmal reicht');
  await page.goto('./');
  await page.locator('[data-action="new"]').click();
  await page.locator('[data-action="start"]').click();
  await page.locator('[data-action="play"]').click();
  await expect.poll(async () => (await page.evaluate(() => window.mocksterDebug())).time, { timeout: 15000 }).toBeGreaterThan(1);
  const d = await page.evaluate(() => window.mocksterDebug());
  expect(d.paused).toBe(false);
  expect(d.status.playing).toBe(true);
  await page.locator('[data-action="play"]').click();
  await expect.poll(async () => (await page.evaluate(() => window.mocksterDebug())).paused).toBe(true);
});

test('Tischmodus: Antippen schaltet Ton, Ziehen setzt, Zurücknehmen bleibt sofort bedienbar', async ({ page }, info) => {
  test.skip(info.project.name !== 'ipad', 'nur iPad');
  await page.goto('./?test&seed=11&teams=A,B,C');
  await page.locator('[data-action="new"]').tap();
  await page.locator('[data-action="start"]').tap();
  for (const playing of [true, false]) {
    await page.locator('.mystery').tap();
    expect((await state(page)).audio.playing).toBe(playing);
  }
  await dragTo(page, 0);
  await page.locator('[data-action="unplace"]').tap();
  expect((await state(page)).game.phase).toBe('listen');
});

for (const [width, height] of [[1024, 768], [1180, 820], [1376, 1032]]) {
  test(`Einrichtung ohne Scrollen bei ${width} × ${height}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'ipad', 'nur iPad');
    await page.setViewportSize({ width, height });
    await page.goto('./');
    await page.locator('[data-action="new"]').click();
    for (let n = 2; n <= 10; n++) {
      if (n > 2) await page.locator('[data-action="team-add"]').click();
      const overflow = () => page.locator('#app, .setup-cols > .col').evaluateAll(els =>
        els.some(el => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1));
      expect(await overflow()).toBe(false);
      for (const summary of await page.locator('summary').all()) {
        await summary.click();
        expect(await overflow()).toBe(false);
        await summary.click();
      }
    }
  });
}
