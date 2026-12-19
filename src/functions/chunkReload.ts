// Pages load as separate files. Sometimes the phone can't load one: a deploy
// replaced it, or the browser kept a broken copy in its cache. Once a page's
// file fails, the browser won't try it again until the app reloads, so the
// only way back is to fetch a fresh copy and reload once.

const CHUNK_ERROR =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i;

export const isChunkError = (err: unknown) =>
  err instanceof Error && CHUNK_ERROR.test(err.message);

// The file the browser couldn't load, from the error message.
export const chunkUrl = (err: unknown) =>
  err instanceof Error
    ? (err.message.match(/https?:\/\/\S+?\.(?:js|css)\b/)?.[0] ?? null)
    : null;

const RETRY_KEY = "chunk-reload-at";
// One automatic reload per minute, so a file that's really gone shows the
// error screen instead of reloading forever.
const RETRY_GAP_MS = 60_000;

function readRetry() {
  try {
    return Number(sessionStorage.getItem(RETRY_KEY) || 0);
  } catch {
    return 0;
  }
}

function writeRetry(at: number) {
  try {
    sessionStorage.setItem(RETRY_KEY, String(at));
  } catch {
    // Without storage we can't tell a second failure apart; don't reload.
    return false;
  }
  return true;
}

export function canRetry(now = Date.now()) {
  return now - readRetry() >= RETRY_GAP_MS;
}

// Replace the browser's cached copies with fresh ones, then reload.
export async function refreshAndReload(err: unknown) {
  const urls = [chunkUrl(err), "/"].filter(Boolean) as string[];
  await Promise.all(
    urls.map((url) =>
      fetch(url, { cache: "reload", credentials: "same-origin" }).catch(
        () => null,
      ),
    ),
  );
  location.reload();
}

// Wrap a page import: when its file fails to load, refresh and reload once.
export function withChunkRetry<T>(load: () => Promise<T>) {
  return () =>
    load().catch((err: unknown) => {
      if (!isChunkError(err) || !canRetry() || !writeRetry(Date.now()))
        throw err;
      void refreshAndReload(err);
      // Keep showing the loading state until the reload happens.
      return new Promise<T>(() => {});
    });
}
