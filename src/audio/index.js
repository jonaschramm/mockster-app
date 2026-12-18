// Einheitlicher Abspieler für alle Tonquellen.
//   preview         30-Sekunden-Vorschau von iTunes, ohne Konto
//   spotify-browser ganzer Song im Browser (Web Playback SDK, Premium)
//   spotify-device  ganzer Song auf einem Spotify-Gerät (Handy-App, Box)
//   test            stumm, für automatische Tests
import * as sp from './spotify.js';

const previewCache = new Map();
const artCache = new Map();
const spIdCache = new Map();

// Cover aus iTunes, falls die Songliste keins hat.
export const artFor = (id) => artCache.get(id) || null;

function keepArt(song, hit) {
  if (hit?.artworkUrl100) artCache.set(song.id, hit.artworkUrl100.replace('100x100', '300x300'));
}

const resolvedUrls = new Map();

async function previewUrl(song) {
  if (previewCache.has(song.id)) return previewCache.get(song.id);
  const p = (async () => {
    if (song.it) {
      const r = await fetch(`https://itunes.apple.com/lookup?id=${song.it}&country=DE`);
      const d = await r.json();
      const hit = d.results?.[0];
      keepArt(song, hit);
      if (hit?.previewUrl) return hit.previewUrl;
    }
    const term = encodeURIComponent(`${song.artist} ${song.title}`);
    const r = await fetch(`https://itunes.apple.com/search?entity=song&country=DE&limit=5&term=${term}`);
    const d = await r.json();
    const hit = d.results?.find((x) => x.previewUrl);
    if (!hit) throw new Error('Keine Vorschau für diesen Song');
    keepArt(song, hit);
    return hit.previewUrl;
  })();
  previewCache.set(song.id, p);
  p.then((url) => resolvedUrls.set(song.id, url), () => previewCache.delete(song.id));
  return p;
}

// Spotify-Track-ID: aus der Songliste oder zur Laufzeit gesucht.
async function spotifyId(song) {
  if (song.sp) return song.sp;
  if (spIdCache.has(song.id)) return spIdCache.get(song.id);
  const q = encodeURIComponent(`track:"${song.title}" artist:"${song.artist}"`);
  const d = await sp.api(`/search?type=track&market=from_token&limit=5&q=${q}`);
  const id = d?.tracks?.items?.[0]?.id;
  if (!id) throw new Error('Song nicht auf Spotify gefunden');
  spIdCache.set(song.id, id);
  return id;
}

export function createAudio({ mode, deviceId = null, browserDevice = null }) {
  let listeners = [];
  let status = { playing: false, loading: false, error: null, songId: null };
  const set = (patch) => {
    status = { ...status, ...patch };
    listeners.forEach((f) => f(status));
  };

  // Ein einziges Audio-Element, damit iOS es nach dem ersten Tippen freigibt.
  const el = mode === 'preview' ? new Audio() : null;
  if (el) {
    el.preload = 'auto';
    el.loop = true;
    el.addEventListener('playing', () => set({ playing: true, loading: false }));
    el.addEventListener('pause', () => set({ playing: false }));
    el.addEventListener('error', () => set({ playing: false, loading: false, error: 'Vorschau konnte nicht laden' }));
  }

  // Jeder Abspielauftrag bekommt eine Nummer; veraltete Auftraege brechen nach jedem await ab.
  let job = 0;

  async function play(song) {
    const my = ++job;
    const stale = () => my !== job;
    set({ loading: true, error: null, songId: null });
    try {
      if (mode === 'test') {
        set({ playing: true, loading: false, songId: song.id });
      } else if (mode === 'preview') {
        // Ist die URL schon da, play() direkt im Tipp aufrufen (wichtig fuer iOS).
        let url = resolvedUrls.get(song.id);
        if (!url) {
          url = await previewUrl(song);
          if (stale()) return;
        }
        if (el.src !== url) el.src = url;
        el.currentTime = 0;
        const pr = el.play();
        set({ songId: song.id });
        await pr;
        if (stale()) el.pause();
      } else {
        const id = await spotifyId(song);
        if (stale()) return;
        if (mode === 'spotify-browser') {
          browserDevice.player.activateElement?.();
          await sp.playOn(browserDevice.deviceId, id);
        } else {
          if (!deviceId) throw new Error('Kein Spotify-Gerät gewählt. Neues Spiel starten und Gerät wählen.');
          await sp.playOn(deviceId, id);
        }
        if (stale()) return stopRemote();
        set({ playing: true, loading: false, songId: song.id });
      }
    } catch (e) {
      if (stale()) return;
      let msg = e.message || String(e);
      if (e.status === 404) msg = 'Spotify-Gerät nicht erreichbar. Spotify dort öffnen und erneut tippen.';
      if (e.status === 403) msg = 'Spotify erlaubt das Abspielen nicht. Premium nötig?';
      if (e.name === 'NotAllowedError') msg = 'Zum Abspielen bitte noch einmal tippen.';
      set({ playing: false, loading: false, error: msg, songId: null });
    }
  }

  async function stopRemote() {
    try {
      if (mode === 'spotify-browser') await browserDevice.player.pause();
      else if (mode === 'spotify-device' && deviceId) await sp.pauseOn(deviceId);
    } catch {
      /* egal */
    }
  }

  async function toggle(song) {
    if (status.songId !== song.id) return play(song);
    if (mode === 'test') return set({ playing: !status.playing });
    if (mode === 'preview') return status.playing ? el.pause() : el.play().catch(() => play(song));
    try {
      if (mode === 'spotify-browser') {
        await browserDevice.player.togglePlay();
        set({ playing: !status.playing });
      } else if (status.playing) {
        await sp.pauseOn(deviceId);
        set({ playing: false });
      } else {
        await sp.resumeOn(deviceId);
        set({ playing: true });
      }
    } catch (e) {
      set({ error: e.message });
    }
  }

  async function stop() {
    job++; // laufende Ladevorgaenge verwerfen
    const was = status.playing || status.loading;
    set({ playing: false, loading: false, songId: null });
    if (!was) return;
    if (mode === 'preview') el.pause();
    else await stopRemote();
  }

  return {
    mode,
    element: el,
    get status() {
      return status;
    },
    prepare(song) {
      if (mode !== 'preview' || !song) return;
      previewUrl(song).then(
        (url) => {
          // Quelle vorab setzen, solange nichts anderes laeuft.
          if (!status.playing && !status.loading && el.src !== url) {
            el.src = url;
            el.load();
          }
        },
        () => {},
      );
    },
    play,
    toggle,
    stop,
    onChange(f) {
      listeners.push(f);
      return () => (listeners = listeners.filter((x) => x !== f));
    },
  };
}
