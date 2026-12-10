import { findSecrets } from "../redact.ts";
import { snippet } from "../redact.ts";
import type { Finding } from "../types.ts";
import { langOf } from "./code.ts";

/** Test, example and fixture folders usually hold deliberate test data. Still reported, at low confidence. */
export const TEST_PATH = /(^|\/)(tests?|spec|specs|__tests__|testdata|test-data|fixtures?|examples?|samples?)(\/|$)|[._-](test|spec)\.[a-z]+$/i;

const KIND_TYPE: Record<string, NonNullable<Finding["material"]>["type"]> = {
  "aws-access-key-id": "credential", "aws-secret-access-key": "secret-key", "github-token": "token", "slack-token": "token", jwt: "token",
  "bearer-token": "token", "wireguard-key": "private-key", "k8s-secret-value": "credential", "password-assignment": "password", "connection-string-password": "password",
};
const LABEL: Record<string, string> = {
  "aws-access-key-id": "AWS access key ID", "aws-secret-access-key": "AWS secret access key", "github-token": "GitHub token", "slack-token": "Slack token",
  jwt: "JSON Web Token", "bearer-token": "Bearer token", "wireguard-key": "WireGuard key", "k8s-secret-value": "Kubernetes secret value",
  "password-assignment": "Hard-coded password or secret", "connection-string-password": "Password in a connection string",
};

/** Credentials in plain text. PEM private keys are reported by the x509 detector, which can also name their algorithm. */
export function scanSecrets(file: string, text: string, redacted: string): Omit<Finding, "id">[] {
  const shown = redacted.split("\n");
  const lineOf = (i: number) => text.slice(0, i).split("\n").length;
  const out: Omit<Finding, "id">[] = [];
  const testy = TEST_PATH.test(file);
  for (const s of findSecrets(text, { code: langOf(file) !== null })) {
    if (s.kind === "private-key") continue;
    const line = lineOf(s.index);
    out.push({
      ruleId: `secrets.${s.kind}`, detector: "secrets", file, line, snippet: snippet(shown[line - 1] ?? ""), asset: "related-crypto-material",
      material: { type: KIND_TYPE[s.kind] ?? "credential" }, quantumVulnerable: false, classicallyWeak: false, risk: "secret-exposed",
      confidence: testy ? "low" : s.kind === "password-assignment" || s.kind === "k8s-secret-value" ? "medium" : "high",
      message: `${LABEL[s.kind] ?? "Secret"} committed in plain text.${testy ? " It is in a test or example path, so it is probably test data; confirm it isn't used anywhere real." : " Rotate it and load it from a secrets manager."} It is masked in this report and never sent to any AI model.`,
      replacement: "Rotate, then load from a secrets manager or environment variable",
    });
  }
  return out;
}
