import type { Stage } from "./stages";
import { STAGES } from "./stages";

/**
 * Learning modules: self-contained deep dives that share the Learning Path's progress tracker (lesson ids and the quiz
 * score live in the same qp.progress.v1 record). A module is a Stage with n = 0 and its level extras kept alongside.
 */
export type Module = Stage & { slug: string; tagline: string; /** Short label for the star map. */ short: string };

export const ENCRYPTION: Module = {
  id: "mod-encryption", slug: "encryption", n: 0,
  title: "Why quantum breaks encryption", short: "Breaking encryption",
  tagline: "Shor, Grover, and why some data is already at risk today.",
  blurb: "Two quantum algorithms matter for security. One breaks today's public-key cryptography outright; the other only weakens symmetric keys. You'll run both, then work out whether your own data is exposed.",
  lessons: [
    {
      id: "enc1", title: "Two kinds of locks",
      body: [
        "Almost all encrypted traffic uses two kinds of cryptography together. Public-key cryptography (RSA, and elliptic-curve schemes such as ECDH and ECDSA) lets two strangers agree on a secret and prove who they are. Symmetric cryptography (AES) then encrypts the actual data with that shared secret, and hash functions (SHA-256) fingerprint it.",
        "Public-key schemes rest on maths problems believed to be hard for ordinary computers: factoring a large number (RSA) and computing discrete logarithms (Diffie–Hellman, elliptic curves). Shor's algorithm solves both efficiently on a large enough quantum computer, which is why they are the ones to replace.",
        "Symmetric ciphers and hashes have no such structure to exploit. The best known quantum attack is Grover's search, which gives only a square-root speed-up. Doubling the key length cancels it.",
      ],
      math: ["RSA:   n = p·q, hard to recover p, q        →  Shor: broken", "ECC:   Q = k·G, hard to recover k            →  Shor: broken", "AES-k: search 2^k keys                       →  Grover: ~2^(k/2) steps"],
    },
    {
      id: "enc2", title: "Shor's trick: factoring is finding a rhythm", demo: "shor",
      body: [
        "Pick a number a that shares no factor with N. The remainders of a, a², a³, … after dividing by N repeat with some period r. If r is even, and a^(r/2) isn't −1 mod N, then gcd(a^(r/2) − 1, N) and gcd(a^(r/2) + 1, N) are factors of N. So factoring reduces to finding r.",
        "For a 2048-bit N, the period is far too long to find by listing powers. The quantum computer puts a register into a superposition of every x at once, computes a^x mod N into a second register, and applies a quantum Fourier transform. Measuring then gives a number y that is close to a multiple of 2^t/r. Ordinary continued fractions turn y into r.",
        "A run can fail (y = 0, an odd r, or the unlucky case a^(r/2) ≡ −1). Then you simply run again with another a. The same idea, applied to discrete logarithms, breaks elliptic-curve cryptography.",
      ],
      math: ["N = 15, a = 7:  7^x mod 15 = 1, 7, 4, 13, 1, 7, …   so r = 4", "7^(4/2) = 49 ≡ 4 (mod 15)", "gcd(4 − 1, 15) = 3,  gcd(4 + 1, 15) = 5   →  15 = 3 × 5"],
    },
    {
      id: "enc3", title: "Grover: why AES-256 stays safe", demo: "grover",
      body: [
        "Grover's algorithm finds one marked item among N in about (π/4)·√N steps, instead of N/2 on average. Applied to guessing a k-bit key, that is about 2^(k/2) steps: a 128-bit key behaves like a 64-bit one, and a 256-bit key like a 128-bit one.",
        "Those steps must run one after another on an error-corrected machine, and splitting the search across P machines only helps by a factor of √P (Zalka, 1997). That's why the standard advice is to use AES-256 where long-term protection matters, while symmetric cryptography as a whole is not considered broken.",
      ],
      math: ["P(success after k steps) = sin²((2k+1)·θ),   sin θ = 1/√N", "best k ≈ (π/4)·√N", "AES-256 under Grover: ≈ 2^128 sequential steps"],
    },
    {
      id: "enc4", title: "Harvest now, decrypt later", demo: "mosca",
      body: [
        "An attacker doesn't need a quantum computer today to cause harm later. Encrypted traffic can be recorded now and stored until it can be decrypted. That's a problem for anything that must stay secret for years: health records, financial data, trade secrets, government information.",
        "Michele Mosca's rule of thumb: let x be how long the data must stay secret, y how long your migration takes, and z how long until a cryptographically relevant quantum computer (CRQC) exists. If x + y > z, data you protect with today's public-key cryptography will still need protecting when it can be broken.",
      ],
      math: ["x + y > z   ⇒   exposed for (x + y − z) years"],
    },
    {
      id: "enc5", title: "How close is a quantum computer that breaks RSA?",
      body: [
        "Nobody knows when a cryptographically relevant quantum computer (CRQC) will exist, and anyone who gives you a confident year is guessing. What has changed is the estimated size of the machine. In 2019 Gidney and Ekerå estimated RSA-2048 could be factored in about eight hours with 20 million noisy qubits. In May 2025 Gidney estimated less than a week with fewer than a million noisy qubits.",
        "That estimate assumes a 0.1% gate error rate and a 1 microsecond error-correction cycle across the whole machine, well beyond any device built so far. The honest summary: the target got about 20 times smaller on paper, the engineering gap is still large, and migration takes years, which is why standards bodies set deadlines now.",
      ],
      math: ["2019: ~20 million noisy qubits, ~8 hours", "2025: < 1 million noisy qubits, < 1 week (0.1% gate error, 1 µs cycle)"],
    },
  ],
  quiz: [
    { q: "Which of these would Shor's algorithm break outright on a large quantum computer?", options: ["AES-256 encryption", "An RSA-2048 key exchange", "SHA-256 hashing", "A one-time pad"], answer: 1, why: "Shor efficiently factors and computes discrete logarithms, the problems RSA and elliptic-curve cryptography rely on. AES and SHA-256 face only Grover's square-root speed-up; a one-time pad is information-theoretically secure." },
    { q: "Shor's algorithm turns factoring N into which problem?", options: ["Searching every possible factor at once", "Finding the period r of aˣ mod N", "Guessing the private key one bit at a time", "Sorting the digits of N"], answer: 1, why: "If you know the period r (and it's even, with a^(r/2) ≢ −1), gcd(a^(r/2) ± 1, N) gives factors. The quantum Fourier transform finds r." },
    { q: "Against Grover's algorithm, AES-256 offers roughly how much security?", options: ["256 bits", "128 bits", "64 bits", "None: it's broken"], answer: 1, why: "Grover needs about 2^(k/2) steps for a k-bit key, so a 256-bit key gives about 128 bits of security, still far out of reach." },
    { q: "Data must stay secret for 10 years, migration will take 5 years, and you assume a CRQC in 12 years. By Mosca's inequality:", options: ["You're safe, since 10 < 12", "You're at risk: 10 + 5 > 12, about 3 years of exposure", "Only the migration time matters", "Quantum risk only applies to data encrypted after the CRQC exists"], answer: 1, why: "x + y = 15 exceeds z = 12. Data recorded near the end of the migration would still need protection for 3 years after a CRQC appears." },
    { q: "Gidney's 2025 estimate for factoring RSA-2048 assumes:", options: ["A machine that exists today", "Under a million noisy qubits with a 0.1% gate error rate, running for under a week", "20 million perfect qubits", "A classical supercomputer with quantum assistance"], answer: 1, why: "The estimate is under a million noisy qubits and under a week, assuming 0.1% gate errors and a 1 µs error-correction cycle. No such machine exists yet." },
  ],
  hints: [
    "Which lock relies on factoring or discrete logarithms?",
    "Look at the repeating sequence in the demo. What do you need to know about it?",
    "Grover's speed-up is a square root. What is √(2^256)?",
    "Add the shelf life and the migration time, then compare.",
    "Which number in the 2025 estimate is about the machine, not the maths?",
  ],
  expert: [
    { q: "Why does splitting a Grover key search across P quantum computers help so little?", options: ["Quantum computers cannot communicate", "Each machine searches 1/P of the space in √(N/P) steps, a saving of only √P per machine", "Grover cannot be run more than once", "Entanglement between machines is required"], answer: 1, why: "Zalka (1997) showed Grover is optimal and can't be parallelized better than dividing the space, so P machines each need ≈ (π/4)√(N/P) steps." },
    { q: "Shor with N = 15, a = 7, t = 8 measures y = 128. Continued fractions of 128/256 give only 1/2. What should the classical step do?", options: ["Give up and declare failure", "Try small multiples of the candidate: 2 fails (7² ≢ 1), 4 works (7⁴ ≡ 1)", "Use r = 128", "Measure the work register instead"], answer: 1, why: "y/2ᵗ ≈ s/r with s = 2 shares a factor with r = 4, so the fraction reduces to 1/2. Checking multiples of the candidate recovers r = 4." },
  ],
  extras: {
    enc1: {
      plain: ["There are two kinds of locks online. One kind lets strangers set up a secret (like RSA). The other kind does the everyday locking once you share a secret (like AES). A big enough quantum computer could pick the first kind of lock, but would only slow down a little when trying to pick the second kind."],
      deeper: { title: "Hidden subgroups", body: ["Factoring and discrete logarithms are both instances of the abelian hidden subgroup problem, which the quantum Fourier transform solves efficiently. Lattice problems (behind ML-KEM and ML-DSA) correspond to non-abelian or otherwise unstructured cases where no efficient quantum algorithm is known, which is part of why they were chosen as replacements."] },
    },
    enc2: {
      plain: ["Shor found a clever shortcut: instead of trying factors one by one, look for a repeating rhythm in a sequence of numbers. Once you know how long the rhythm is, a bit of school maths gives the factors. Quantum computers are good at hearing rhythms, using a tool called the Fourier transform."],
      deeper: { title: "Why 2ᵗ ≥ N²", body: ["With t counting qubits, Shor's analysis shows that if 2ᵗ ≥ N² then with constant probability the measured y satisfies |y/2ᵗ − s/r| ≤ 1/2^(t+1), close enough for continued fractions to recover s/r exactly, since two fractions with denominators below N differ by more than 1/N². When gcd(s, r) > 1 you get a divisor of r, which is why checking small multiples (or combining two runs with an lcm) helps."], math: ["|y/2ᵗ − s/r| ≤ 1/2^(t+1),   2ᵗ ≥ N²   ⇒   s/r is a convergent of y/2ᵗ"] },
    },
    enc3: {
      plain: ["Grover's search is like finding a name in an unsorted phone book. A normal computer checks entries one by one. A quantum computer can find it in about the square root of the number of entries. That sounds huge, but for a 256-bit key the square root is still an impossibly large number."],
      deeper: { title: "Optimality and the cost of a step", body: ["Grover's √N query count is optimal for unstructured search (Bennett, Bernstein, Brassard, Vazirani; Zalka). In practice each 'step' is a full AES evaluation as a reversible quantum circuit on error-corrected qubits, which adds large constant factors, so estimates of a real Grover attack on AES-128 are far above the bare 2^64."] },
    },
    enc5: {
      plain: ["Experts have found ways to break RSA with a much smaller quantum computer than they used to think. But that smaller computer is still far bigger and more reliable than anything built today. Nobody can say exactly when it will exist, so it's safest to start switching early."],
      deeper: { title: "Reading resource estimates", body: ["A resource estimate fixes a hardware model (error rate, cycle time, connectivity) and optimizes the algorithm and error correction for it. Falling qubit counts come from better arithmetic circuits, magic-state cultivation and denser storage of idle qubits, often traded against longer runtimes. Compare estimates only under the same hardware assumptions."] },
    },
    enc4: {
      plain: ["Someone could copy your encrypted messages today, keep them, and read them years from now when quantum computers are big enough. So if a secret needs to last a long time, you need to switch to new locks well before those computers arrive."],
      deeper: { title: "Mosca's inequality as a planning tool", body: ["x is set by business, legal and contractual retention needs; y is dominated by inventory, vendor dependencies and certification cycles rather than the algorithms themselves; z is uncertain, so a responsible plan treats it as a distribution and asks what probability of breach it is willing to accept, not a single date."] },
    },
  },
  sources: [
    { label: "Shor (1995), Polynomial-time algorithms for prime factorization and discrete logarithms on a quantum computer", url: "https://arxiv.org/abs/quant-ph/9508027" },
    { label: "Grover (1996), A fast quantum mechanical algorithm for database search", url: "https://arxiv.org/abs/quant-ph/9605043" },
    { label: "Zalka (1997), Grover's quantum searching algorithm is optimal", url: "https://arxiv.org/abs/quant-ph/9711070" },
    { label: "Vandersypen et al. (2001), Experimental realization of Shor's quantum factoring algorithm using NMR", url: "https://arxiv.org/abs/quant-ph/0112176" },
    { label: "Martín-López et al. (2011), Shor's algorithm using qubit recycling (factoring 21)", url: "https://arxiv.org/abs/1111.4147" },
    { label: "Smolin, Smith, Vargo (2013), Pretending to factor large numbers on a quantum computer", url: "https://arxiv.org/abs/1301.7007" },
    { label: "Gidney (2025), How to factor 2048 bit RSA integers with less than a million noisy qubits", url: "https://arxiv.org/abs/2505.15917" },
    { label: "Mosca (2015), Cybersecurity in an era with quantum computers: will we be ready? (IACR ePrint; not re-checked, host unreachable from our build)", url: "https://eprint.iacr.org/2015/1075" },
  ],
};

export const PQC: Module = {
  id: "mod-pqc", slug: "pqc", n: 0,
  title: "NIST post-quantum standards", short: "PQC standards",
  tagline: "What replaces RSA and elliptic curves, how big it is, and who has to move by when.",
  blurb: "The replacements are standardized and already in your browser. This module covers what each standard does, what it replaces, and the real deadlines. Every number links to its official source, and anything we couldn't confirm is marked unverified.",
  lessons: [
    {
      id: "pqc1", title: "Meet the new standards", demo: "standards",
      body: [
        "On 13 August 2024 NIST published three final post-quantum standards. FIPS 203 (ML-KEM) replaces RSA and Diffie–Hellman key exchange. FIPS 204 (ML-DSA) is the general-purpose signature. FIPS 205 (SLH-DSA) is a slower, hash-based signature kept as a hedge in case lattice maths is ever weakened.",
        "Two more are on the way but not published, not even as drafts, as of December 2026: FN-DSA (planned FIPS 206, a compact signature based on Falcon) and HQC (a backup key-exchange algorithm based on error-correcting codes, selected in March 2025).",
        "The trade-off is size. An ML-KEM-768 public key is 1,184 bytes against about 256 for RSA-2048; an ML-DSA-65 signature is 3,309 bytes against 64 for ECDSA P-256. Bandwidth, certificate chains and small devices feel this, which is why parameter choice matters.",
      ],
      math: ["ML-KEM-768:  public key 1184 B · ciphertext 1088 B  (category 3)", "ML-DSA-65:   public key 1952 B · signature 3309 B   (category 3)", "SLH-DSA-128s: public key 32 B · signature 7856 B   (category 1)"],
    },
    {
      id: "pqc2", title: "Before → after: what replaces what", demo: "migration",
      body: [
        "Everything Shor breaks moves: RSA, Diffie–Hellman and ECDH go to ML-KEM; RSA, ECDSA, EdDSA and DSA signatures go to ML-DSA (or SLH-DSA for long-lived roots). Symmetric crypto mostly stays: NIST still accepts AES-128, and AES-256 is the safe default for long-lived data.",
        "Most real deployments go through a hybrid stage: run a classical and a post-quantum algorithm together, so the connection is safe as long as either holds. Chrome has used X25519 + ML-KEM-768 for TLS since Chrome 131.",
        "Some findings in a crypto inventory are urgent for reasons that have nothing to do with quantum: SHA-1, MD5 and 3DES are weak against ordinary computers today. Keep the two kinds of risk separate so neither gets ignored.",
      ],
    },
    {
      id: "pqc3", title: "Deadlines: who has to move, and when", demo: "deadlines",
      body: [
        "Deadlines come in different strengths. A mandate binds a specific group (US federal agencies, National Security Systems, contractors under a final rule). A standard says what NIST will approve. Guidance and industry roadmaps set expectations but bind no one.",
        "The anchors: NIST IR 8547 (final, October 2026) deprecates quantum-vulnerable public-key algorithms after 2030 and disallows them after 2035. Executive Order 14412 (June 2026) requires federal high-value and high-impact systems to use post-quantum key establishment by 31 December 2030 and signatures by 31 December 2031.",
        "For a bank, hospital or contractor, the practical message is the same: inventory first, because you cannot migrate what you haven't found, and suppliers will start asking for it.",
      ],
    },
  ],
  quiz: [
    { q: "Which standard replaces RSA and ECDH for agreeing on a shared key?", options: ["FIPS 204 (ML-DSA)", "FIPS 203 (ML-KEM)", "FIPS 205 (SLH-DSA)", "AES-256"], answer: 1, why: "ML-KEM is a key-encapsulation mechanism, the drop-in for key establishment. ML-DSA and SLH-DSA are signatures; AES is symmetric." },
    { q: "Why does SLH-DSA exist alongside ML-DSA?", options: ["It is faster and smaller", "It relies only on hash functions, a hedge if lattice assumptions break", "It replaces AES", "It's only for key exchange"], answer: 1, why: "SLH-DSA's security rests on hash functions alone. Its signatures are much larger and slower, but it doesn't depend on lattices." },
    { q: "Under NIST IR 8547 (final), when are quantum-vulnerable RSA and ECDSA disallowed?", options: ["Already, since 2024", "After 2030", "After 2035", "Never"], answer: 2, why: "IR 8547 deprecates them after 2030 and disallows them after 2035." },
    { q: "Your scanner finds SHA-1 in a signing pipeline. How should the report classify it?", options: ["Broken by Shor", "Classically weak today, separate from quantum risk", "Safe: hashes aren't affected", "Only a problem after 2035"], answer: 1, why: "SHA-1 has practical collision attacks on ordinary computers. It's urgent now, and NIST disallows it in FIPS-validated modules after 2030, but it isn't a quantum finding." },
  ],
  hints: [
    "KEM stands for key-encapsulation mechanism.",
    "What does the 'H' in SLH-DSA stand for?",
    "Deprecated first, disallowed five years later.",
    "Could someone attack it today without a quantum computer?",
  ],
  expert: [
    { q: "A TLS handshake uses X25519MLKEM768. An attacker records it and later has a CRQC. What do they learn?", options: ["Everything: X25519 is broken", "Nothing: the session key also depends on the ML-KEM secret", "Only the certificate", "The ML-KEM private key"], answer: 1, why: "In a hybrid exchange the session key combines both shared secrets. Breaking X25519 alone doesn't reveal it, as long as ML-KEM holds." },
    { q: "Why can signature migration lag key-exchange migration without a 'harvest now' risk?", options: ["Signatures are already quantum-safe", "A signature only needs to be unforgeable while it's being verified; recorded signatures can't be 'decrypted' later", "Signatures use AES", "Browsers don't check signatures"], answer: 1, why: "Harvest-now-decrypt-later targets confidentiality. A forged signature only matters once a CRQC exists, though long-lived roots and firmware keys still need early planning." },
  ],
  extras: {
    pqc1: {
      plain: ["Scientists picked new kinds of locks that quantum computers can't pick. One kind sets up secrets (ML-KEM), and two kinds sign things to prove who made them (ML-DSA and SLH-DSA). The new locks are bigger, a bit like swapping a small key for a large one, but they work."],
      deeper: { title: "Security categories", body: ["NIST rates each parameter set against a reference attack: category 1 is at least as hard as a key search on AES-128, category 3 as AES-192, category 5 as AES-256. Choosing 768 over 512 buys margin against future cryptanalysis of lattices, not just against quantum computers."] },
    },
    pqc2: {
      plain: ["Old locks that quantum computers can break get swapped for new ones. For a while, many systems use an old lock and a new lock together, so even if one fails the other still protects you."],
      deeper: { title: "Crypto-agility", body: ["The lesson of earlier migrations (DES, MD5, SHA-1) is that the algorithm swap is the easy part; finding every use, every hard-coded parameter and every vendor dependency is the hard part. Designs that name algorithms in configuration rather than code make the next change cheaper."] },
    },
    pqc3: {
      plain: ["Governments have set dates for switching to the new locks. Some dates are rules that certain organisations must follow; others are advice. Either way, finding all your old locks is the first step."],
      deeper: { title: "Reading a mandate", body: ["Check three things: who it binds (the EO excludes National Security Systems, which follow NSA's CNSA 2.0), what it actually requires (a proposed FAR rule is not yet binding), and whether the date is for starting, preferring or exclusively using the new algorithms."] },
    },
  },
  sources: [
    { label: "NIST FIPS 203: ML-KEM (Aug 2024)", url: "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.203.pdf" },
    { label: "NIST FIPS 204: ML-DSA (Aug 2024)", url: "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.204.pdf" },
    { label: "NIST FIPS 205: SLH-DSA (Aug 2024)", url: "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.205.pdf" },
    { label: "NIST IR 8547 (final, Oct 2026): Transition to Post-Quantum Cryptography Standards", url: "https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf" },
    { label: "NIST: HQC selected (Mar 2025)", url: "https://www.nist.gov/news-events/news/2025/03/nist-selects-hqc-fifth-algorithm-post-quantum-encryption" },
    { label: "Executive Order 14412 (Jun 2026)", url: "https://www.whitehouse.gov/presidential-actions/2026/06/securing-the-nation-against-advanced-cryptographic-attacks/" },
    { label: "OMB M-26-15 (Jun 2026)", url: "https://www.whitehouse.gov/wp-content/uploads/2026/06/M-26-15-Execution-of-the-Migration-to-Post-Quantum-Cryptography.pdf" },
    { label: "Chrome Quantum-resistant Root Program policy (Dec 2026)", url: "https://googlechrome.github.io/chromerootprogram/cqrp/policy" },
  ],
};

export const MODULES: Module[] = [ENCRYPTION, PQC];

/** Everything the progress tracker counts: the four stages, then the modules. */
export const TRACKS: Stage[] = [...STAGES, ...MODULES];

export const moduleBySlug = (slug: string) => MODULES.find((m) => m.slug === slug);
