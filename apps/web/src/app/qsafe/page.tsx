import Link from "next/link";
import { Cite } from "@/components/Cited";
import { fact } from "@/data/pqc";
import { BRAND_NAME, DEMO_DIR, FAQ, PILOT_STEPS, PILOT_URL, PROMISES, REPO_URL, STEPS, demoStats } from "@/data/qsafe-landing";

export const metadata = {
  title: `${BRAND_NAME}: post-quantum migration, planned`,
  description: "QSafe finds the cryptography a quantum computer would break in code, configs, certificates and contracts, ranks it, names an owner and writes the migration plan. Runs on your machines.",
  openGraph: { title: `${BRAND_NAME}: post-quantum migration, planned`, description: "Find it, rank it, own it, plan it, track it. A prototype, with its source on GitHub, looking for pilot partners." },
};

const n = (x: number) => x.toLocaleString("en-US");

export default function Page() {
  const d = demoStats();
  const p = d.progress;
  const stats = [
    { value: n(d.findings), label: "findings in a fictional bank's codebase" },
    { value: n(d.p1), label: "rated top priority (P1)" },
    { value: n(d.unowned), label: "with no clear owner yet" },
    { value: `${n(d.effort[0])}–${n(d.effort[1])}`, label: "engineer-days, estimated" },
  ];

  return (
    <div className="fade-in space-y-16">
      {/* Hero */}
      <section className="relative pt-4">
        <p className="text-sm font-medium tracking-wide text-teal uppercase">{BRAND_NAME} · post-quantum migration · prototype</p>
        <h1 className="mt-3 max-w-3xl text-4xl leading-tight font-semibold sm:text-5xl">
          Find every lock a quantum computer could pick. Then plan the change.
        </h1>
        <p className="mt-4 max-w-2xl text-lg text-soft">
          NIST will deprecate RSA, elliptic-curve and Diffie-Hellman cryptography after 2030 and disallow them after 2035.<Cite fact={fact("ir8547-keyestablishment")} />{" "}
          Most organisations don't know where that cryptography lives. {BRAND_NAME} finds it in code, configs, certificates and vendor contracts,
          ranks every finding, names an owner and writes a migration plan your CISO can take to the board.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <a href={PILOT_URL} target="_blank" rel="noopener noreferrer" className="btn btn-primary">Request a pilot ↗</a>
          <Link href="/scanner" className="btn">Try the scanner</Link>
          <a href={`${DEMO_DIR}/ciso-summary.html`} target="_blank" rel="noopener" className="btn">See a sample CISO summary ↗</a>
        </div>
      </section>

      {/* Demo numbers */}
      <section aria-labelledby="demo-h">
        <h2 id="demo-h" className="text-sm font-medium tracking-wide text-muted uppercase">What one scan shows · demo data</h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="card p-4">
              <dd className="font-serif text-3xl font-semibold text-accent">{s.value}</dd>
              <dt className="mt-1 text-sm text-soft">{s.label}</dt>
            </div>
          ))}
        </dl>
        <p className="card mt-3 p-4 text-soft">
          Scan again each quarter and the plan becomes a burn-down. In the demo, from {p.from} to {p.to}{" "}
          <strong className="text-ink">{p.fixed} of the {p.of} findings that needed action were fixed ({p.percent}%)</strong>, {p.added === 0 ? "no new ones appeared" : `${p.added} new ones appeared`},
          and top-priority findings fell from {p.p1From} to {p.p1To}.{" "}
          <a className="text-accent underline underline-offset-2" href={`${DEMO_DIR}/progress.html`} target="_blank" rel="noopener">Open the progress report ↗</a>
        </p>
        <p className="mt-2 text-xs text-muted">All numbers come from <code className="mono">{d.repo}</code>, a fictional codebase built for testing. No real company data is used anywhere on this site.</p>
      </section>

      {/* Why now */}
      <section aria-labelledby="why-h">
        <h2 id="why-h" className="text-2xl font-semibold sm:text-3xl">Why now</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <div className="card p-5">
            <h3 className="font-semibold">Data stolen today can be read later</h3>
            <p className="mt-2 text-sm text-soft">
              Attackers can record encrypted traffic now and decrypt it once a large quantum computer exists. Anything that must stay secret for years,
              such as account data, health records or government contracts, is already exposed. That is why key exchange comes first in the plan.
            </p>
          </div>
          <div className="card p-5">
            <h3 className="font-semibold">The deadlines are set</h3>
            <p className="mt-2 text-sm text-soft">
              US federal high-value systems must move to post-quantum key exchange by 31 Dec 2030<Cite fact={fact("eo-kem-2030")} /> and to post-quantum signatures by 2031.<Cite fact={fact("eo-sig-2031")} />{" "}
              A proposed rule would extend the 2030 date to covered federal contractors.<Cite fact={fact("eo14412-far-2030")} /> The replacement standards have been final since 2024.<Cite fact={fact("fips203-date")} />
            </p>
          </div>
          <div className="card p-5">
            <h3 className="font-semibold">The hard part is finding it</h3>
            <p className="mt-2 text-sm text-soft">
              Cryptography hides in libraries, server configs, certificates, cloud key settings and supplier contracts, and the people who set it up have often moved on.
              A migration starts with an inventory and an owner for every item, which is exactly what {BRAND_NAME} produces.
            </p>
          </div>
        </div>
        <p className="mt-3 text-sm text-muted">
          More dates, each checked against its source, on the <Link className="text-accent underline underline-offset-2" href="/learn/pqc">post-quantum standards page</Link>.
        </p>
      </section>

      {/* How it works */}
      <section aria-labelledby="how-h">
        <h2 id="how-h" className="text-2xl font-semibold sm:text-3xl">How it works</h2>
        <ol className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {STEPS.map((s) => (
            <li key={s.n} className="card flex flex-col p-5">
              <span aria-hidden="true" className="font-serif text-2xl text-teal">{s.n}</span>
              <h3 className="mt-1 text-lg font-semibold">{s.title}</h3>
              <p className="mt-2 flex-1 text-sm text-soft">{s.text}</p>
              <a className="mt-3 text-sm text-accent underline underline-offset-2" href={s.output.href} target="_blank" rel="noopener">
                Sample: {s.output.label} ↗
              </a>
            </li>
          ))}
        </ol>
      </section>

      {/* Privacy promises */}
      <section aria-labelledby="trust-h">
        <h2 id="trust-h" className="text-2xl font-semibold sm:text-3xl">Your code stays yours</h2>
        <p className="mt-2 max-w-2xl text-soft">A tool that reads your cryptography sees your most sensitive files. These rules are built in and tested, not settings you have to remember.</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {PROMISES.map((x) => (
            <div key={x.title} className="card p-5">
              <h3 className="font-semibold">{x.title}</h3>
              <p className="mt-2 text-sm text-soft">{x.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Pilot */}
      <section id="pilot" aria-labelledby="pilot-h" className="card scroll-mt-24 border-accent/40 p-6 sm:p-8">
        <h2 id="pilot-h" className="text-2xl font-semibold sm:text-3xl">Run a pilot</h2>
        <p className="mt-2 max-w-2xl text-soft">
          {BRAND_NAME} is looking for a few early partners in banking, healthcare and government supply chains to try it on real systems.
        </p>
        <ol className="mt-5 space-y-3">
          {PILOT_STEPS.map((s, i) => (
            <li key={s} className="flex gap-3">
              <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line text-sm text-teal">{i + 1}</span>
              <span className="pt-0.5 text-soft">{s}</span>
            </li>
          ))}
        </ol>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <a href={PILOT_URL} target="_blank" rel="noopener noreferrer" className="btn btn-primary">Request a pilot ↗</a>
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="btn">Read the source ↗</a>
        </div>
        <p className="mt-3 text-xs text-muted">The request form is a GitHub issue, so it's public: describe your situation in general terms and we'll arrange a private conversation.</p>
      </section>

      {/* FAQ */}
      <section aria-labelledby="faq-h">
        <h2 id="faq-h" className="text-2xl font-semibold sm:text-3xl">Straight answers</h2>
        <div className="mt-5 space-y-3">
          {FAQ.map((f) => (
            <details key={f.q} className="card p-4">
              <summary className="cursor-pointer font-semibold">{f.q}</summary>
              <p className="mt-2 text-sm text-soft">
                {f.a}
                {f.link && (
                  <>
                    {" "}
                    <a className="text-accent underline underline-offset-2" href={f.link.href} target="_blank" rel="noopener">{f.link.label} ↗</a>
                  </>
                )}
              </p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
