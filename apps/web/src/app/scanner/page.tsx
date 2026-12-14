import Link from "next/link";
import ScannerApp from "@/components/scanner/ScannerApp";

export const metadata = {
  title: "QSafe Scanner",
  description: "Find the cryptography a quantum computer would break, plan the migration, and see a full demo report. Runs in your browser.",
};

export default function Page() {
  return (
    <div className="fade-in">
      <p className="text-sm font-medium text-accent">Prototype · source on GitHub · <Link className="underline underline-offset-2" href="/qsafe">about QSafe and pilots</Link></p>
      <h1 className="mt-1 text-3xl font-semibold sm:text-4xl">QSafe Scanner</h1>
      <p className="mt-3 max-w-2xl text-soft">
        A large quantum computer would break RSA, elliptic-curve and Diffie-Hellman cryptography, and data recorded today could be decrypted then.
        QSafe finds where that cryptography lives in code, configuration and vendor contracts. It then ranks each finding, names an owner with evidence,
        and turns it all into a migration plan and a one-page summary for a CISO.
      </p>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        New to this? Start with <Link className="text-accent underline underline-offset-2" href="/learn">how quantum computers break encryption</Link>.
        This is a prototype: the rules are tested on fictional data and a couple of public repositories, not yet on real company systems.
      </p>
      <ScannerApp />
      <details className="card mt-10 p-4 text-sm">
        <summary className="cursor-pointer font-semibold">Run it on a whole repository (command line)</summary>
        <pre className="mono mt-3 overflow-x-auto rounded-lg border border-line bg-bg/60 p-3 text-xs">{`git clone https://github.com/mindyjwu/quantum-playground
cd quantum-playground && npm install
npm run qsafe -- scan ./path/to/repo --sector bank --contracts ./contracts
npm run qsafe -- probe api.example.com ssh://bastion.example.com   # servers you own`}</pre>
        <p className="mt-2 text-soft">
          Scanning runs offline. The command-line tool adds certificate and keystore parsing, owners from CODEOWNERS and git blame, contract review, live checks of servers you list (what TLS and SSH actually negotiate; a browser can't do this), and an optional AI review that is off by default.
          With the AI review, only masked one-line snippets are sent, never secrets, owners or contract text.
        </p>
      </details>
    </div>
  );
}
