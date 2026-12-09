import type { Metadata } from "next";
import ModulePage from "@/components/ModulePage";
import { DeadlineTimeline, MigrationTable, StandardsExplorer } from "@/components/PqcExplorer";
import { PQC } from "@/data/modules";

export const metadata: Metadata = { title: PQC.title, description: PQC.tagline };

export default function Page() {
  return <ModulePage id={PQC.id} demos={{ standards: <StandardsExplorer />, migration: <MigrationTable />, deadlines: <DeadlineTimeline /> }} />;
}
