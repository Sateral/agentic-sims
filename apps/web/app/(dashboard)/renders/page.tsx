import { connection } from "next/server";
import { AutoRefresh } from "@/components/auto-refresh";
import { DeleteFailedRenders } from "@/components/delete-renders";
import { NewRenderForm } from "@/components/new-render-form";
import { PageHeader } from "@/components/page-header";
import { RenderTable } from "@/components/render-table";
import { listRenders, listSimulations, workerStatus } from "@/lib/data";

export default async function RendersPage() {
  await connection();
  const [sims, rows, worker] = await Promise.all([listSimulations(), listRenders(), workerStatus()]);
  const failed = rows.filter(({ render }) => render.status === "failed").length;
  const active = rows.filter(({ render }) => render.status === "queued" || render.status === "rendering").length;

  return (
    <>
      <AutoRefresh active={active > 0} intervalMs={worker.online ? 2000 : 15_000} />
      <PageHeader
        title="Renders"
        description={
          !worker.online
            ? "The worker on your PC is off. You can queue videos now, and they render once you run npm run worker."
            : active
              ? `${active} in progress. This page updates on its own.`
              : "Queue a video, then post it from its page."
        }
      >
        {failed > 0 && <DeleteFailedRenders count={failed} />}
      </PageHeader>
      <div className="space-y-6">
        <NewRenderForm simIds={sims.map((s) => s.id)} />
        <RenderTable rows={rows} />
      </div>
    </>
  );
}
