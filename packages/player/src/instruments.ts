import { INSTRUMENTS_FILE, loadInstruments } from "@reels/audio";

let loading: Promise<void> | null = null;

/** Downloads the recorded instruments once. After a failure the next call tries again. */
export function fetchInstruments(): Promise<void> {
  loading ??= (async () => {
    const response = await fetch(INSTRUMENTS_FILE);
    if (!response.ok) throw new Error(`The instruments could not be downloaded (${response.status})`);
    loadInstruments(new Uint8Array(await response.arrayBuffer()));
  })().catch((err) => {
    loading = null;
    throw err;
  });
  return loading;
}
