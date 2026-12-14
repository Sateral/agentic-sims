import { connection } from "next/server";
import { listRenders, listSimulations } from "@/lib/data";
import { NewRenderForm } from "@/components/new-render-form";
import { RenderTable } from "@/components/render-table";
import { AutoRefresh } from "@/components/auto-refresh";

export default async function RendersPage() {
  await connection();
  const [sims, rows] = await Promise.all([listSimulations(), listRenders()]);
  const active = rows.some(({ render }) => render.status === "queued" || render.status === "rendering");

  return (
    <div className="space-y-8">
      <AutoRefresh active={active} />
      <h1 className="text-xl font-semibold">Renders</h1>
      <NewRenderForm sims={sims.map(({ id, name, paramsSchema, defaults }) => ({ id, name, paramsSchema, defaults }))} />
      <RenderTable rows={rows} />
    </div>
  );
}
