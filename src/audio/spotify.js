// Spotify im Browser: Login per PKCE (ohne Secret), Web API, Web Playback SDK
// für "dieser Browser" und Spotify Connect für andere Geräte (Handy-App, Box).
export const CLIENT_ID = '54131291255648998a3815cef4f4b7de';
const SCOPES = 'streaming user-read-private user-read-playback-state user-modify-playback-state';
const KEY = 'mockster.spotify';
const VERIFIER = 'mockster.spotify.verifier';

const redirectUri = () => location.origin + location.pathname;

function b64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || null;
  } catch {
    return null;
  }
}
function save(tok) {
  if (tok) localStorage.setItem(KEY, JSON.stringify(tok));
  else localStorage.removeItem(KEY);
}

export function isLoggedIn() {
  return !!load()?.refresh_token;
}

export async function login() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  sessionStorage.setItem(VERIFIER, verifier);
  const url = new URL('https://accounts.spotify.com/authorize');
  url.search = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    redirect_uri: redirectUri(),
    code_challenge_method: 'S256',
    code_challenge: challenge,
    scope: SCOPES,
  });
  location.assign(url.toString());
}

let session = 0; // steigt beim Abmelden, damit spaete Refresh-Antworten nichts mehr speichern

export function logout() {
  session++;
  save(null);
}

// Beim Start aufrufen: verarbeitet ?code=... nach dem Login.
export async function handleRedirect() {
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  const error = params.get('error');
  if (!code && !error) return null;
  history.replaceState(null, '', redirectUri());
  if (error) return { error };
  const verifier = sessionStorage.getItem(VERIFIER);
  sessionStorage.removeItem(VERIFIER);
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri(),
      client_id: CLIENT_ID,
      code_verifier: verifier || '',
    }),
  });
  const tok = await r.json();
  if (!r.ok) return { error: tok.error_description || tok.error || 'token' };
  tok.expires_at = Date.now() + tok.expires_in * 1000;
  save(tok);
  return { ok: true };
}

let refreshing = null;
export async function getToken() {
  const tok = load();
  if (!tok) throw new Error('nicht angemeldet');
  if (Date.now() < tok.expires_at - 60_000) return tok.access_token;
  const mySession = session;
  refreshing ??= (async () => {
    const r = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: tok.refresh_token, client_id: CLIENT_ID }),
    });
    const t = await r.json().catch(() => ({}));
    if (mySession !== session) throw new Error('abgemeldet');
    if (!r.ok) {
      if (t.error === 'invalid_grant') {
        save(null);
        throw new Error('Spotify-Anmeldung abgelaufen. Bitte neu verbinden.');
      }
      throw new Error('Spotify gerade nicht erreichbar. Gleich nochmal versuchen.');
    }
    save({ ...tok, ...t, expires_at: Date.now() + t.expires_in * 1000 });
    return t.access_token;
  })().finally(() => (refreshing = null));
  return refreshing;
}

export async function api(path, opts = {}) {
  const r = await fetch('https://api.spotify.com/v1' + path, {
    ...opts,
    headers: { Authorization: 'Bearer ' + (await getToken()), 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  if (r.status === 204 || r.status === 202) return null;
  const text = await r.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!r.ok) {
    const err = new Error(data?.error?.message || 'Spotify-Fehler ' + r.status);
    err.status = r.status;
    err.reason = data?.error?.reason;
    throw err;
  }
  return data;
}

export async function me() {
  return api('/me');
}

export async function devices() {
  const d = await api('/me/player/devices');
  return (d?.devices || []).filter((x) => !x.is_restricted);
}

// Web Playback SDK funktioniert nur in Desktop-Browsern.
export function sdkSupported() {
  const mobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
  return !mobile && 'requestMediaKeySystemAccess' in navigator;
}

let sdkPromise = null;
function loadSdk() {
  sdkPromise ??= new Promise((resolve, reject) => {
    if (window.Spotify) return resolve(window.Spotify);
    window.onSpotifyWebPlaybackSDKReady = () => resolve(window.Spotify);
    const s = document.createElement('script');
    s.src = 'https://sdk.scdn.co/spotify-player.js';
    s.onerror = () => reject(new Error('Spotify-Player konnte nicht geladen werden'));
    document.head.appendChild(s);
  });
  return sdkPromise;
}

// Erzeugt ein Abspielgeraet "Mockster" in diesem Browser.
export async function createBrowserDevice(onError) {
  const Spotify = await loadSdk();
  const player = new Spotify.Player({
    name: 'Mockster',
    getOAuthToken: (cb) => getToken().then(cb, () => cb('')),
    volume: 0.85,
  });
  const ready = new Promise((resolve, reject) => {
    player.addListener('ready', ({ device_id }) => resolve(device_id));
    player.addListener('initialization_error', ({ message }) => reject(new Error(message)));
    player.addListener('authentication_error', ({ message }) => reject(new Error(message)));
    player.addListener('account_error', () => reject(new Error('Ganze Songs im Browser brauchen Spotify Premium')));
    setTimeout(() => reject(new Error('Spotify-Player antwortet nicht')), 15000);
  });
  player.addListener('playback_error', ({ message }) => onError?.(message));
  const ok = await player.connect();
  if (!ok) throw new Error('Spotify-Player konnte nicht verbinden');
  const deviceId = await ready;
  return { player, deviceId };
}

export async function playOn(deviceId, trackId, positionMs = 0) {
  await api('/me/player/play?device_id=' + encodeURIComponent(deviceId), {
    method: 'PUT',
    body: JSON.stringify({ uris: ['spotify:track:' + trackId], position_ms: positionMs }),
  });
  // Song wiederholen statt nach dem Ende etwas anderes zu spielen (best effort).
  api('/me/player/repeat?state=track&device_id=' + encodeURIComponent(deviceId), { method: 'PUT' }).catch(() => {});
}

export async function pauseOn(deviceId) {
  await api('/me/player/pause?device_id=' + encodeURIComponent(deviceId), { method: 'PUT' }).catch((e) => {
    if (e.status !== 403 && e.status !== 404) throw e;
  });
}

export async function resumeOn(deviceId) {
  await api('/me/player/play?device_id=' + encodeURIComponent(deviceId), { method: 'PUT' });
}
