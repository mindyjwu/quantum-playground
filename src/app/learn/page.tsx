import Link from "next/link";
import LearningPath from "@/components/LearningPath";
import { MODULES } from "@/data/modules";

export const metadata = { title: "Learning Path" };

export default function Page() {
  return (
    <div className="fade-in">
      <h1 className="text-3xl font-semibold sm:text-4xl">Learning Path</h1>
      <p className="mt-3 max-w-2xl text-soft">
        Four stages, each with short lessons (the real math included) and a quiz. Mark lessons complete as you go; progress is saved in your browser.
      </p>
      <section aria-labelledby="modules" className="mt-6">
        <h2 id="modules" className="text-sm font-semibold tracking-wide text-teal uppercase">Deep-dive modules: quantum and security</h2>
        <ul className="mt-2 grid gap-3 sm:grid-cols-2">
          {MODULES.map((m) => (
            <li key={m.id}>
              <Link href={`/learn/${m.slug}`} className="card group block h-full p-4 transition-colors hover:border-accent">
                <span className="text-xs text-muted">{m.lessons.length} lessons · demos · quiz</span>
                <span className="mt-1 block font-semibold group-hover:text-accent">{m.title}</span>
                <span className="mt-1 block text-sm text-soft">{m.tagline}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <LearningPath />
    </div>
  );
}
