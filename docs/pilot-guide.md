# QSafe pilot guide: the first 15 minutes

This guide gets one repository from zero to a migration plan you can read. You need either **Docker** or
**Node.js 20+** (22.13+ to read PDF contracts). Nothing else is installed.

**What QSafe does and doesn't do**
- It reads files and writes reports into a folder you choose. **It changes nothing**: suggested fixes are written to
  a patch file for you to review.
- **By default it makes no network connections.** The only exceptions are ones you turn on: the AI review with
  Claude (`--ai`), and live server checks (`qsafe probe`, `--probe`).
- Secrets it finds (private keys, passwords, tokens) are **masked** in every report.

## 1. Install (2 minutes)

Pick one.

**Docker.** Get the image:

```bash
docker pull ghcr.io/mindyjwu/qsafe:0.1.0
```

**Single file.** Download `qsafe.mjs` and `SHA256SUMS` from the
[releases page](https://github.com/mindyjwu/quantum-playground/releases), then check the file before running it:

```bash
grep ' qsafe.mjs$' SHA256SUMS | sha256sum -c -        # macOS: ... | shasum -a 256 -c -
node qsafe.mjs --version
```

**License.** QSafe is under the Apache License 2.0 (`LICENSE` on the releases page). `THIRD_PARTY_NOTICES.txt` lists the
six packages bundled into `qsafe.mjs` (the Anthropic SDK, pdf.js and four small helpers) with their licenses, all
permissive: Apache 2.0, MIT and Unlicense. That's usually what a legal or procurement review asks for first. The
container image carries the same three files in `/opt/qsafe/`.

The Docker image holds the same `qsafe.mjs` file, with the same checksum. It isn't minified, so your security team can
read what it runs.

**From source.** `git clone https://github.com/mindyjwu/quantum-playground && cd quantum-playground && npm install`,
then use `npm run qsafe --` wherever this guide says `qsafe`.

## 2. Scan one repository (3 minutes)

From the repository's folder. Pick the sector closest to yours (`general`, `bank`, `healthcare` or `federal`): it sets
the deadlines, the regulatory references and how long data must stay secret.

**Docker**, with the network switched off so nothing can leave:

```bash
docker run --rm --network none --user "$(id -u):$(id -g)" \
  -v "$PWD:/scan:ro" -v "$PWD/qsafe-report:/out" \
  ghcr.io/mindyjwu/qsafe:0.1.0 scan /scan --out /out --sector bank
```

The repository is mounted read-only; reports go to `./qsafe-report`. (On Windows PowerShell, use `${PWD}` and leave
out `--user`.)

**Single file:**

```bash
node qsafe.mjs scan . --sector bank
```

The last lines summarise what was found and list the reports.

## 3. Read the results (8 minutes)

Open these, in this order:

1. **`qsafe-report/ciso-summary.html`**: one page for leadership. What was found, the top five items, the next 90
   days, the NIST deadlines, and **"How sure we are"**, which says what was and wasn't covered.
2. **`qsafe-report/migration-plan.html`** (or `.csv` for a spreadsheet): every item, grouped in waves:
   - **Wave 0**: fix now. Exposed secrets and cryptography that's already weak today.
   - **Wave 1**: key exchange and encryption. Traffic recorded today could be decrypted by a future quantum
     computer ("harvest now, decrypt later"), so this comes first.
   - **Wave 2**: signatures and certificates.
   - **Wave 3**: monitor and verify.

   Each item has a score whose points are listed, an owner **with the evidence for it** (CODEOWNERS, git blame), a
   rough effort range, and a named replacement. Check the evidence before you trust an owner.
3. **"Can we migrate yet?"** in the migration plan: which of your crypto libraries and runtimes can already do
   post-quantum cryptography at the version you use.
4. **"Certificates: reissue by"** in the migration plan: a date for every certificate, with the reason. Import
   `qsafe-report/certificates.ics` into your team calendar.
5. **`fixes.patch`**: mechanical edits (TLS versions, cipher lists, hybrid key exchange settings). Review it, then
   `git apply` what you want, or nothing.

Other files: `cbom.cdx.json` (a CycloneDX cryptographic bill of materials for your inventory tools),
`qsafe.sarif` (for GitHub code scanning), `findings.json` and `plan.json` (everything, as data).

## 4. Optional next steps (2 minutes each)

**Check live servers you own.** Config files say what should happen; a load balancer or CDN decides what does.
Copy [`servers.txt`](../packages/scanner/examples/servers.txt), list your servers (one per line, owner optional), then:

```bash
node qsafe.mjs probe --targets servers.txt --sector bank
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/w" -w /w ghcr.io/mindyjwu/qsafe:0.1.0 probe --targets servers.txt --out /w/qsafe-live
```

This needs network access to those servers. It records whether they negotiate hybrid post-quantum key exchange
(X25519MLKEM768), which old TLS versions they accept, their certificate, and SSH key exchange. It doesn't log in.
**Only list systems you own or are authorised to test**; ranges and wildcards are refused.

**Scan several repositories at once.** Clone them side by side, copy
[`repos.txt`](../packages/scanner/examples/repos.txt), list them (one per line, team optional), then:

```bash
node qsafe.mjs portfolio --repos repos.txt --sector bank
docker run --rm --network none --user "$(id -u):$(id -g)" -v "$PWD:/w" -w /w ghcr.io/mindyjwu/qsafe:0.1.0 portfolio --repos repos.txt --sector bank --out /w/qsafe-portfolio
```

Open `qsafe-portfolio/portfolio.html`: repositories most urgent first, totals per team, certificates found in more
than one repository, and libraries that block several at once. Each repository's full report is in
`qsafe-portfolio/repos/`. For Docker, keep the repositories and `repos.txt` inside the folder you mount.

**Scan a container image.** The image is what runs, so it can hold what the repository doesn't: an old OpenSSL from
the base image, a key a later layer deleted (it is still inside), a library pulled in at build time.

```bash
docker save your-service:latest -o your-service.tar
node qsafe.mjs scan your-service.tar --sector bank
```

Nothing from the image is unpacked or run. The report names the layer that added each finding.

**Review contracts.** Add `--contracts ./contracts` (DOCX, PDF, text) to flag clauses that lock you into
quantum-vulnerable cryptography. The results are a triage aid for Legal, not legal advice.

**Gate pull requests.** The repository includes a GitHub Action that fails a pull request only on *new* findings. See
the [scanner README](../packages/scanner/README.md#ci-and-github-code-scanning).

**AI review (off by default).** `--ai-dry-run` writes the exact requests and sends nothing. `--ai --provider ollama`
uses a model on your own machine. `--ai` with Claude sends masked one-line snippets, never secrets, owners or contract
text. Before relying on any model, `qsafe eval-ai` measures how often it dismisses real issues.

## 5. Tell us what you think

Nothing is sent back to us automatically. Reports contain file paths and short code snippets (with secrets
masked), so **review anything before you share it**. What helps most:

- Which items are **real**, which are **noise**, and what's **missing** that you know is there?
- Is the order right? Would you start with Wave 0 and Wave 1?
- Is the CISO summary something you could put in front of leadership as it is?

## Troubleshooting

| Message | What to do |
|---|---|
| `can't write reports to …` | The report folder isn't writable, e.g. the repository is mounted read-only. Pass `--out` with a writable folder (Docker: mount one at `/out` and add `--out /out`). |
| `PDF support needs … Node.js 22.13+` | Use Node.js 22.13 or later, or the Docker image, or leave PDFs out. |
| No owners from git blame in Docker | Mount the repository's root (the folder with `.git`), not a sub-folder. Owners from CODEOWNERS still work. |
| `not probed: timed out` | The server didn't answer from where QSafe ran: a firewall, VPN or wrong port. Probes are direct and won't work through an intercepting proxy. |
