"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { MODULES } from "@/data/modules";
import { ProgressBar, stageStats, useProgress } from "./Progress";
import StageView from "./StageView";

/** A learning module page: its own progress bar, then the shared lesson/quiz view. Progress is the same record the Learning Path uses. */
export default function ModulePage({ id, demos }: { id: string; demos?: Record<string, ReactNode> }) {
  const m = MODULES.find((x) => x.id === id)!;
  const [p, setP, ready] = useProgress();
  const st = stageStats(p, m.id);
  const pct = ready ? Math.round(((st.done + (st.score !== undefined ? 1 : 0)) / (st.total + 1)) * 100) : 0;
  return (
    <div className="fade-in">
      <p className="text-sm"><Link className="text-accent underline underline-offset-2" href="/learn">Learning Path</Link> <span className="text-muted">/ Modules</span></p>
      <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">{m.title}</h1>
      <p className="mt-3 max-w-2xl text-soft">{m.tagline}</p>
      <div className="card mt-5 p-4">
        <div className="mb-2 flex items-baseline justify-between text-sm">
          <span className="text-soft">Module progress</span>
          <span className="font-semibold" data-testid="module-progress">{ready ? `${st.done}/${st.total} lessons${st.score !== undefined ? ` · quiz ${st.score}/${st.quizTotal}` : ""}` : " "}</span>
        </div>
        <ProgressBar percent={pct} label="Module progress" />
      </div>
      <StageView stage={m} heading="Lessons" progress={p} setProgress={setP} demos={demos} />
    </div>
  );
}
