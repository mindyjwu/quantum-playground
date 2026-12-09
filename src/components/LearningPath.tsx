"use client";
import { useState } from "react";
import { STAGES, type Stage } from "@/data/stages";
import { ProgressBar, overallPercent, stageStats, useProgress } from "./Progress";
import StageView from "./StageView";

export default function LearningPath() {
  const [p, setP, ready] = useProgress();
  const [active, setActive] = useState(STAGES[0].id);
  const stage = STAGES.find((s) => s.id === active) as Stage;
  const pct = ready ? overallPercent(p) : 0;

  const reset = () => { if (window.confirm("Reset all learning progress on this device?")) setP({ lessons: {}, quiz: {}, bonus: {} }); };

  return (
    <div className="mt-6">
      <div className="card p-4">
        <div className="mb-2 flex items-baseline justify-between text-sm">
          <span className="text-soft">Overall progress</span><span className="font-semibold">{pct}%</span>
        </div>
        <ProgressBar percent={pct} label="Overall progress" />
      </div>

      <div role="tablist" aria-label="Stages" className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STAGES.map((s) => {
          const st = stageStats(p, s.id);
          const selected = s.id === active;
          return (
            <button
              key={s.id} role="tab" aria-selected={selected} onClick={() => setActive(s.id)}
              className={`card p-3 text-left transition-colors ${selected ? "!border-accent" : "hover:border-soft"}`}
            >
              <span className="text-xs text-muted">Stage {s.n}</span>
              <span className="block text-sm font-semibold">{s.title}</span>
              <span className="mt-1 block text-xs text-soft">
                {ready ? `${st.done}/${st.total} lessons${st.score !== undefined ? ` · quiz ${st.score}/${st.quizTotal}` : ""}${st.bonus !== undefined ? ` · bonus ${st.bonus}/2` : ""}` : " "}
                {ready && st.complete ? " ✓" : ""}
              </span>
            </button>
          );
        })}
      </div>

      <StageView key={stage.id} stage={stage} heading={`Stage ${stage.n}: ${stage.title}`} progress={p} setProgress={setP} panel />

      <button onClick={reset} className="mt-8 text-sm text-muted underline underline-offset-2 hover:text-ink">Reset progress</button>
    </div>
  );
}
