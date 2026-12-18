// Screenshots aller Bildschirme fuer die Sichtpruefung (nur lokal: SHOTS=1).
import { test } from '@playwright/test';

test.skip(!process.env.SHOTS, 'nur mit SHOTS=1');

for (const scheme of ['light', 'dark']) {
  test(`Bildschirme ${scheme}`, async ({ page }, info) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ colorScheme: scheme });
    const dir = `.cache/shots/${info.project.name}-${scheme}`;
    const shot = (n) => page.screenshot({ path: `${dir}/${n}.png` });
    await page.goto('./?test&seed=21&teams=' + (process.env.TEAMS || 'Rot,Blau,Gruen,Gelb'));
    await shot('1-start');
    await page.locator('[data-action="new"]').click();
    await shot('2-setup');
    await page.locator('[data-action="start"]').click();
    const tap = async (sel) => {
      const l = page.locator(sel).first();
      if (await l.count()) await l.click();
    };
    // ein paar Zuege, damit Zeitleisten wachsen
    for (let k = 0; k < 9; k++) {
      const s = await page.evaluate(() => window.__mockster);
      const g = s.game;
      const tl = g.players[g.turn].timeline;
      const y = s.songs[g.current.songId].year;
      let slot = 0;
      while (slot < tl.length && s.songs[tl[slot]].year <= y) slot++;
      await page.locator(`[data-action="slot"][data-i="${slot}"]`).click();
      await tap('[data-action="place"]');
      if ((await page.evaluate(() => window.__mockster.game.phase)) === 'placed') await tap('[data-action="reveal"]');
      await page.locator('[data-action="next"]').click();
    }
    await page.locator('[data-action="play"]').click();
    await shot('3-zug');
    const mystery = page.locator('[data-drag="mystery"]');
    if (await mystery.count()) {
      // Tischmodus: Karte halb in die Reihe gezogen
      const from = await mystery.boundingBox();
      const to = await page.locator('.zone.turn [data-action="slot"][data-i="1"]').boundingBox();
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
      await shot('3b-ziehen');
      await page.mouse.up();
    } else {
      await page.locator('[data-action="slot"][data-i="1"]').click();
      await tap('[data-action="place"]');
    }
    await tap('[data-action="challenge"]');
    await shot('4-einspruch');
    await tap('[data-action="cslot"]:not([disabled])');
    await tap('[data-action="challenge-confirm"]');
    await shot('5-nach-einspruch');
    await page.locator('[data-action="reveal"]').click();
    await page.waitForTimeout(400);
    await shot('6-aufdecken');
    await page.locator('[data-action="menu"]').click();
    await page.waitForTimeout(400);
    await shot('7-menue');
    await page.locator('[data-action="quit-ask"]').click();
    await page.locator('[data-action="quit"]').click();
    await shot('8-ende');
  });
}
