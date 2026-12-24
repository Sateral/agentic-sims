import "server-only";
import { getAccount, renderCounts, workerStatus } from "@reels/services";
import { simulationList } from "./simulations";
import { workerState } from "./worker";

/** What the sidebar shows on every page: the simulations, the active render count, the YouTube account and the worker. */
export async function sidebarData() {
  const [counts, youtube, worker] = await Promise.all([renderCounts(), getAccount("youtube"), workerStatus()]);
  // Only ids and names, so pages do not download the simulations just for the sidebar.
  const sims = simulationList.map(({ id, name }) => ({ id, name }));
  return { sims, activeRenders: (counts.queued ?? 0) + (counts.rendering ?? 0), youtube, worker: workerState(worker) };
}
