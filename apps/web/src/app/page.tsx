import Link from "next/link";
import Constellation from "@/components/Constellation";
import StartHere from "@/components/StartHere";
import { TourButton } from "@/components/Tour";
import { REAL_WORLD } from "@/data/realworld";
import { RESOURCES } from "@/data/resources";
import { PUZZLES } from "@/lib/puzzles";
import { TOURS } from "@/data/tours";

const SECTIONS = [
  { href: "/learn", title: "Learning Path", tag: "4 stages · quizzes", text: "Foundations → Qubits & Gates → Algorithms → Real-World Applications, with the actual math and a progress tracker." },
  { href: "/play", title: "Circuit Puzzles", tag: `${PUZZLES.length} puzzles · 3 levels`, text: "Reach a target quantum state in as few gates as you can. Every par is proven minimal by exhaustive search." },
  { href: "/demos", title: "Interactive Demos", tag: "5 simulators", text: "Rotate a qubit, measure it, entangle a Bell pair, wire a circuit and add noise, and catch an eavesdropper in a quantum key exchange." },
  { href: "/build-lab", title: "Build Lab", tag: "4 hands-on labs", text: "Run a circuit on real IBM hardware, test a Bell inequality, and try Cirq and PennyLane. Starter code included." },
  { href: "/think-bigger", title: "Think Bigger", tag: "opportunities · your goals", text: "Where the field is heading, where the opportunities are, a hype check, and a space for your own quantum goals." },
  { href: "/qsafe", title: "QSafe", tag: "startup prototype · pilots", text: "Find the cryptography a quantum computer would break, in code, configs and contracts, and turn it into a migration plan with owners." },
  { href: "/resources", title: "Resource Library", tag: `${RESOURCES.length} curated picks`, text: "Videos, courses, podcasts and books, filterable by format, level and cost." },
  { href: "/mindy", title: "Mindy's Space", tag: "notebook · portfolio", text: "Why this site exists, how it was built, what I'm learning, and what's next." },
  { href: "/guide", title: "Guide & Tours", tag: `${TOURS.length} guided tours`, text: "New to all this? Step-by-step tours show you what to click and what each idea means, in plain language." },
  { href: "/real-world", title: "Quantum in the Real World", tag: `${REAL_WORLD.length} technologies`, text: "What's already in your pocket, what's emerging, and what's still experimental — with the caveats." },
];

export default function Home() {
  return (
    <div className="fade-in space-y-10">
      <section className="relative pt-4">
        <div className="horizon" aria-hidden="true"><span className="halo" /><span className="ring" /><span className="disk" /></div>
        <div className="relative z-10">
        <p className="mb-3 text-sm font-medium tracking-wide text-teal uppercase">Learn it · Simulate it · See what's real</p>
        <h1 className="max-w-3xl text-4xl leading-tight font-semibold sm:text-5xl">
          A quantum playground for people who build things.
        </h1>
        <p className="mt-4 max-w-2xl text-lg text-soft">
          You already think in data and systems. This is a hands-on way to see how qubits work, what quantum technology actually does today,
          and where a career or company could plug in, without the hype.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/learn" className="btn btn-primary">Start the learning path</Link>
          <Link href="/demos" className="btn">Jump to the demos</Link>
          <TourButton id="start">New here? Take the 2-minute tour</TourButton>
        </div>
        </div>
      </section>

      <StartHere />

      <Constellation />

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SECTIONS.map((s) => (
          <Link key={s.href} href={s.href} className="card group p-5 transition-colors hover:border-accent">
            <p className="text-xs text-muted">{s.tag}</p>
            <h2 className="mt-1 text-xl font-semibold group-hover:text-accent">{s.title}</h2>
            <p className="mt-2 text-sm text-soft">{s.text}</p>
          </Link>
        ))}
      </section>
    </div>
  );
}
