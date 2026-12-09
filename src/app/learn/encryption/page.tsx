import type { Metadata } from "next";
import ModulePage from "@/components/ModulePage";
import ShorDemo from "@/components/ShorDemo";
import GroverDemo from "@/components/GroverDemo";
import MoscaCalculator from "@/components/MoscaCalculator";
import { ENCRYPTION } from "@/data/modules";

export const metadata: Metadata = { title: ENCRYPTION.title, description: ENCRYPTION.tagline };

export default function Page() {
  return <ModulePage id={ENCRYPTION.id} demos={{ shor: <ShorDemo />, grover: <GroverDemo />, mosca: <MoscaCalculator /> }} />;
}
