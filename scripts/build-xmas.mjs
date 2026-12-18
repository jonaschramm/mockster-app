// Weihnachtslieder fuer das Genre "Weihnachten". Jahr = Erstveroeffentlichung des Songs durch diesen Kuenstler.
// Spotify liefert ID und Cover, iTunes die Hoerprobe. Ergebnis: data/xmas.json, Abweichungen in .cache/xmas-check.json.
//   node scripts/build-xmas.mjs
import fs from 'node:fs';
import { api } from './spotify-api.mjs';
import { cleanTitle, norm } from './build-favorites.mjs';

const LIST = [
  ['Bing Crosby', 'White Christmas', 1942, 'intl'],
  ['Judy Garland', 'Have Yourself a Merry Little Christmas', 1944, 'intl'],
  ['Nat King Cole', 'The Christmas Song', 1946, 'intl'],
  ['Gene Autry', 'Rudolph the Red-Nosed Reindeer', 1949, 'intl'],
  ['Eartha Kitt', 'Santa Baby', 1953, 'intl'],
  ['Bobby Helms', 'Jingle Bell Rock', 1957, 'intl'],
  ['Elvis Presley', 'Blue Christmas', 1957, 'intl'],
  ['Brenda Lee', "Rockin' Around the Christmas Tree", 1958, 'intl'],
  ['Chuck Berry', 'Run Rudolph Run', 1958, 'intl'],
  ['Dean Martin', 'Let It Snow! Let It Snow! Let It Snow!', 1959, 'intl'],
  ['Dean Martin', "Baby, It's Cold Outside", 1959, 'intl'],
  ['Andy Williams', "It's the Most Wonderful Time of the Year", 1963, 'intl'],
  ['The Ronettes', 'Sleigh Ride', 1963, 'intl'],
  ['Darlene Love', 'Christmas (Baby Please Come Home)', 1963, 'intl'],
  ['The Beach Boys', 'Little Saint Nick', 1963, 'intl'],
  ['Burl Ives', 'A Holly Jolly Christmas', 1964, 'intl'],
  ['Stevie Wonder', 'What Christmas Means to Me', 1967, 'intl'],
  ['José Feliciano', 'Feliz Navidad', 1970, 'intl'],
  ['The Jackson 5', 'Santa Claus Is Coming to Town', 1970, 'intl'],
  ['Donny Hathaway', 'This Christmas', 1970, 'intl'],
  ['John Lennon', 'Happy Xmas (War Is Over)', 1971, 'intl'],
  ['Slade', 'Merry Xmas Everybody', 1973, 'intl'],
  ['Wizzard', 'I Wish It Could Be Christmas Everyday', 1973, 'intl'],
  ['Elton John', 'Step Into Christmas', 1973, 'intl'],
  ['Mud', 'Lonely This Christmas', 1974, 'intl'],
  ['Greg Lake', 'I Believe in Father Christmas', 1975, 'intl'],
  ['Boney M.', "Mary's Boy Child / Oh My Lord", 1978, 'intl'],
  ['Paul McCartney', 'Wonderful Christmastime', 1979, 'intl'],
  ['Jona Lewie', 'Stop the Cavalry', 1980, 'intl'],
  ['The Waitresses', 'Christmas Wrapping', 1981, 'intl'],
  ['The Pretenders', '2000 Miles', 1983, 'intl'],
  ['Wham!', 'Last Christmas', 1984, 'intl'],
  ['Band Aid', "Do They Know It's Christmas?", 1984, 'intl'],
  ['Queen', "Thank God It's Christmas", 1984, 'intl'],
  ["Shakin' Stevens", 'Merry Christmas Everyone', 1985, 'intl'],
  ['Bryan Adams', 'Christmas Time', 1985, 'intl'],
  ['Chris Rea', 'Driving Home for Christmas', 1986, 'intl'],
  ['The Pogues', 'Fairytale of New York', 1987, 'intl'],
  ['Run-DMC', 'Christmas in Hollis', 1987, 'intl'],
  ['Cliff Richard', 'Mistletoe and Wine', 1988, 'intl'],
  ['Mariah Carey', 'All I Want for Christmas Is You', 1994, 'intl'],
  ['*NSYNC', 'Merry Christmas, Happy Holidays', 1998, 'intl'],
  ["Destiny's Child", '8 Days of Christmas', 2001, 'intl'],
  ['Melanie Thornton', 'Wonderful Dream (Holidays Are Coming)', 2001, 'intl'],
  ['The Darkness', "Christmas Time (Don't Let the Bells End)", 2003, 'intl'],
  ['Sarah Connor', 'Christmas in My Heart', 2005, 'intl'],
  ['Coldplay', 'Christmas Lights', 2010, 'intl'],
  ['Michael Bublé', "It's Beginning to Look a Lot Like Christmas", 2011, 'intl'],
  ['Justin Bieber', 'Mistletoe', 2011, 'intl'],
  ['Kelly Clarkson', 'Underneath the Tree', 2013, 'intl'],
  ['Leona Lewis', 'One More Sleep', 2013, 'intl'],
  ['Ariana Grande', 'Santa Tell Me', 2014, 'intl'],
  ['Sia', 'Snowman', 2017, 'intl'],
  ['Gwen Stefani', 'You Make It Feel Like Christmas', 2017, 'intl'],
  ['Taylor Swift', 'Christmas Tree Farm', 2019, 'intl'],
  ['Ed Sheeran', 'Merry Christmas', 2021, 'intl'],
  ['Rolf Zuckowski und seine Freunde', 'In der Weihnachtsbäckerei', 1987, 'de'],
  ['Frank Schöbel', 'Weihnachten in Familie', 1985, 'de'],
  ['Peter Alexander', 'Weißer Winterwald', 1965, 'de'],
  ['Die Roten Rosen', 'Weihnachtsmann vom Dach', 1998, 'de'],
  ['Udo Jürgens', 'Merry Christmas allerseits', 2010, 'de'],
  ['Wincent Weiss', 'Weihnachten mit Dir', 2024, 'de'],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const head = (t) => norm(cleanTitle(t).replace(/\s*\(.*$/, '').replace(/\s+[-–]\s+.*$/, ''));
const same = (a, b) => head(a) === head(b) || norm(cleanTitle(a)) === norm(b);
const flat = (a) => norm(a).replace(/^the /, '').replace(/ /g, '');
const artistOk = (artists, want) => artists.some((a) => flat(a.name) === flat(want) || flat(want).startsWith(flat(a.name)));

const existing = [...JSON.parse(fs.readFileSync('data/songs.json')), ...JSON.parse(fs.readFileSync('data/mix.json'))];
const known = new Set(existing.map((s) => head(s.title) + '|' + norm(s.artist)));
const out = [];
const check = [];
for (const [artist, title, year, lang] of LIST) {
  if (known.has(head(title) + '|' + norm(artist))) {
    check.push({ artist, title, note: 'schon im Spiel' });
    continue;
  }
  const q = encodeURIComponent(`track:${title.replace(/[()!?/]/g, ' ')} artist:${artist.replace(/[*!]/g, '')}`);
  const res = (await api(`/search?type=track&market=DE&limit=10&q=${q}`)).tracks.items;
  const hits = res
    .filter((t) => same(t.name, title) && artistOk(t.artists, artist.replace('*', '')) && !/live|remix|karaoke|instrumental/i.test(t.name))
    .map((t) => ({ t, y: Number(t.album.release_date.slice(0, 4)), comp: t.album.album_type === 'compilation' }))
    // Originalversion bevorzugen: keine Duette, die der Liste fehlen, keine Sampler, dann das frueheste Album
    .map((h) => ({ ...h, extra: h.t.artists.length > 1 && !artist.includes('&') ? 1 : 0 }))
    .sort((a, b) => a.extra - b.extra || a.comp - b.comp || a.y - b.y);
  if (!hits.length) {
    check.push({ artist, title, note: 'nicht gefunden', got: res.slice(0, 3).map((t) => t.artists[0].name + ' - ' + t.name) });
    await sleep(400);
    continue;
  }
  const { t, y } = hits[0];
  let it = null;
  const r = await fetch('https://itunes.apple.com/search?entity=song&country=DE&limit=10&term=' + encodeURIComponent(artist.replace('*', '') + ' ' + head(title)));
  if (r.ok) {
    const x = (await r.json()).results.find((x) => x.previewUrl && same(x.trackName, title) && norm(x.artistName).includes(norm(artist.replace('*', '')).split(' ')[0]));
    it = x ? x.trackId : null;
  }
  out.push({ id: 'sp-' + t.id, title, artist, year, lang, sp: t.id, ...(it ? { it } : {}), img: t.album.images.find((i) => i.width === 300)?.url || t.album.images[0]?.url, g: ['xmas'] });
  if (Math.abs(y - year) > 1) check.push({ artist, title, year, spotify: y, album: t.album.name });
  console.log(year, artist, '-', title, '| Spotify', y, it ? '| Probe' : '| ohne Probe');
  await sleep(3100);
}
fs.writeFileSync('data/xmas.json', JSON.stringify(out, null, 1) + '\n');
fs.writeFileSync('.cache/xmas-check.json', JSON.stringify(check, null, 1));
console.log('fertig', out.length, 'Songs,', check.length, 'zum Pruefen');
