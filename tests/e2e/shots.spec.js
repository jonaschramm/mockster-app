// Screenshots aller Bildschirme fuer die Sichtpruefung (nur lokal: SHOTS=1).
import { test } from '@playwright/test';

test.skip(!process.env.SHOTS, 'nur mit SHOTS=1');

for (const scheme of ['light', 'dark']) {
  test(`Bildschirme ${scheme}`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: scheme });
    const dir = `.cache/shots/${info.project.name}-${scheme}`;
    const shot = (n) => page.screenshot({ path: `${dir}/${n}.png` });
    await page.goto('./?test&seed=21&teams=' + (process.env.TEAMS || 'Rot,Blau,Gruen,Gelb'));
    await shot('1-start');
    await page.locator('[data-action="new"]').click();
    await shot('2-setup');
    await page.locator('[data-action="start"]').click();
    // ein paar Zuege, damit Zeitleisten wachsen
    for (let k = 0; k < 9; k++) {
      const s = await page.evaluate(() => window.__mockster);
      const g = s.game;
      const tl = g.players[g.turn].timeline;
      const y = s.songs[g.current.songId].year;
      let slot = 0;
      while (slot < tl.length && s.songs[tl[slot]].year <= y) slot++;
      await page.locator(`[data-action="slot"][data-i="${slot}"]`).click();
      await page.locator('[data-action="place"]').click();
      if ((await page.evaluate(() => window.__mockster.game.phase)) === 'placed') await page.locator('[data-action="reveal"]').click();
      await page.locator('[data-action="next"]').click();
    }
    await page.locator('[data-action="play"]').click();
    await page.locator('[data-action="slot"][data-i="1"]').click();
    await shot('3-zug');
    await page.locator('[data-action="place"]').click();
    await page.locator('[data-action="challenge"]').first().click();
    await page.locator('[data-action="cslot"]:not([disabled])').first().click();
    await shot('4-einspruch');
    await page.locator('[data-action="challenge-confirm"]').click();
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
