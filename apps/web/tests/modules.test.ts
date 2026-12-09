import { describe, expect, it } from "vitest";
import { MODULES, TRACKS } from "@/data/modules";
import { STAGES } from "@/data/stages";
import { questionsFor } from "@/lib/levels";
import { overallPercent, stageStats } from "@/components/Progress";

describe("learning modules", () => {
  it("lesson and quiz ids never collide with the stages (they share one progress record)", () => {
    const ids = TRACKS.flatMap((t) => [t.id, ...t.lessons.map((l) => l.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(TRACKS.slice(0, STAGES.length)).toEqual(STAGES);
  });
  it("each module has level extras for every lesson, a hint per question and 2 expert questions", () => {
    for (const m of MODULES) {
      expect(Object.keys(m.extras ?? {}).sort()).toEqual(m.lessons.map((l) => l.id).sort());
      for (const x of Object.values(m.extras!)) { expect(x.plain.join(" ").length).toBeGreaterThan(80); expect(x.deeper.body.join(" ").length).toBeGreaterThan(150); }
      expect(m.hints).toHaveLength(m.quiz.length);
      expect(m.expert).toHaveLength(2);
      for (const q of [...m.quiz, ...m.expert!]) {
        expect(q.options).toHaveLength(4); expect(new Set(q.options).size).toBe(4);
        expect(q.answer).toBeGreaterThanOrEqual(0); expect(q.answer).toBeLessThan(4);
        expect(q.why.length).toBeGreaterThan(30);
      }
      expect(questionsFor(m, "beginner").every((q) => q.hint)).toBe(true);
      expect(questionsFor(m, "expert")).toHaveLength(m.quiz.length + 2);
      expect(m.sources.length).toBeGreaterThan(2);
      for (const s of m.sources) expect(s.url).toMatch(/^https:\/\//);
    }
  });
  it("module progress counts toward overall progress", () => {
    const m = MODULES[0];
    const before = overallPercent({ lessons: {}, quiz: {} });
    const after = overallPercent({ lessons: Object.fromEntries(m.lessons.map((l) => [l.id, true])), quiz: { [m.id]: 4 } });
    expect(before).toBe(0);
    expect(after).toBeGreaterThan(0);
    expect(stageStats({ lessons: { [m.lessons[0].id]: true }, quiz: {} }, m.id)).toMatchObject({ done: 1, total: m.lessons.length, complete: false });
  });
});
