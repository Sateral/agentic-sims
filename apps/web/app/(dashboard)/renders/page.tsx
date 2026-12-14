import { connection } from "next/server";
import { AutoRefresh } from "@/components/auto-refresh";
import { NewRenderForm } from "@/components/new-render-form";
import { PageHeader } from "@/components/page-header";
import { RenderTable } from "@/components/render-table";
import { listRenders, listSimulations } from "@/lib/data";

export default async function RendersPage() {
  await connection();
  const [sims, rows] = await Promise.all([listSimulations(), listRenders()]);
  const active = rows.filter(({ render }) => render.status === "queued" || render.status === "rendering").length;

  return (
    <>
      <AutoRefresh active={active > 0} />
      <PageHeader
        title="Renders"
        description={active ? `${active} in progress. This page updates on its own.` : "Queue a video, then post it from its page."}
      />
      <div className="space-y-6">
        <NewRenderForm sims={sims.map(({ id, name, paramsSchema, defaults }) => ({ id, name, paramsSchema, defaults }))} />
        <RenderTable rows={rows} />
      </div>
    </>
  );
}
