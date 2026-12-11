// Helm charts: templates hold the structure, values.yaml holds the settings (key algorithm, TLS versions, ...).
// We render `{{ .Values.x.y }}` from the chart's values.yaml, line for line, so the normal Kubernetes and config
// detectors can read the result and every finding keeps the template's line number. Browser-safe: no Node built-ins.

/** The chart folder for a template path ("charts/payments/templates/cert.yaml" → "charts/payments"), else null. */
export function helmChartOf(path: string): string | null {
  const m = path.match(/^(?:(.*)\/)?templates\/(?:[^/]+\/)*[^/]+\.ya?ml$/i);
  return m ? (m[1] ?? "") : null;
}

/** The values file of a chart folder. */
export const valuesPathOf = (chart: string) => (chart ? `${chart}/values.yaml` : "values.yaml");

const unquote = (v: string) => {
  const t = v.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) return t.slice(1, -1);
  return t.replace(/\s+#.*$/, "");
};

/**
 * A small YAML reader for values files: nested maps of scalars, flattened to dotted keys ("certificate.algorithm").
 * Lists, anchors and multi-line strings are skipped; a key we can't read is simply left unrendered.
 */
export function parseValues(text: string): Map<string, string> {
  const out = new Map<string, string>();
  const stack: { indent: number; key: string }[] = [];
  for (const raw of text.split("\n")) {
    if (/^\s*(#|$)/.test(raw) || /^\s*-/.test(raw) || /^---/.test(raw)) continue;
    const m = raw.match(/^(\s*)(["']?)([\w.\/-]+)\2\s*:\s*(.*)$/);
    if (!m) continue;
    const indent = m[1].length;
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    const key = [...stack.map((s) => s.key), m[3]].join(".");
    const v = m[4].replace(/\s+#.*$/, "").trim();
    if (v === "" || v === "|" || v === ">" || v === "|-" || v === ">-") stack.push({ indent, key: m[3] });
    else if (!/^[[{&*]/.test(v)) out.set(key, unquote(v));
  }
  return out;
}

export interface Rendered { text: string; used: Map<number, string[]> }

/** Values that look like credentials are never rendered: they stay templated, and values.yaml itself is scanned for secrets. */
const SECRETISH = /(^|[._-])(key|password|passwd|pass|secret|token|credentials?|api[_-]?key|private[_-]?key)$/i;

const CONTROL = /^\s*\{\{-?\s*(?:if|else|else if|end|with|range|define|block|template|\/\*)[^}]*-?\}\}\s*$/;
const VALUE = /\{\{-?\s*\.Values\.([\w.]+)\s*((?:\|\s*[^|}]+?\s*)*)-?\}\}/g;

/** Render a template's `.Values` references, keeping one output line per input line. Control-only lines become blank. */
export function renderHelm(text: string, values: Map<string, string>): Rendered {
  const used = new Map<number, string[]>();
  const src = text.split("\n");
  // Inside a Secret, rendering would turn templated values into what looks like committed credentials: leave Secrets as written.
  const inSecret: boolean[] = [];
  for (let i = 0, start = 0; i <= src.length; i++) {
    if (i === src.length || /^---/.test(src[i])) {
      const secret = src.slice(start, i).some((l) => /^kind:\s*Secret\s*$/.test(l));
      for (let k = start; k < i; k++) inSecret[k] = secret;
      start = i + 1;
      if (i < src.length) inSecret[i] = false;
    }
  }
  const lines = src.map((line, i) => {
    if (inSecret[i]) return line;
    if (CONTROL.test(line)) return "";
    return line.replace(VALUE, (whole, key: string, pipes: string) => {
      const def = pipes.match(/default\s+(?:"([^"]*)"|'([^']*)'|([\w.-]+))/);
      if (SECRETISH.test(key.split(".").pop()!)) return whole;
      const v = values.get(key) ?? (def ? def[1] ?? def[2] ?? def[3] : undefined);
      if (v === undefined) return whole;
      used.set(i + 1, [...(used.get(i + 1) ?? []), key]);
      return /\bquote\b/.test(pipes) ? `"${v}"` : v;
    });
  });
  return { text: lines.join("\n"), used };
}

/** Read the values.yaml of every chart among these files: a folder counts as a chart when it has templates/ and values.yaml. */
export function helmContext(files: { path: string; text: string }[]): Map<string, Map<string, string>> {
  const charts = new Set(files.map((f) => helmChartOf(f.path)).filter((c): c is string => c !== null));
  const out = new Map<string, Map<string, string>>();
  for (const f of files) for (const c of charts) if (f.path === valuesPathOf(c)) out.set(c, parseValues(f.text));
  return out;
}
