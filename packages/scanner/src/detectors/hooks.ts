// Optional capabilities that need Node.js built-ins. The Node entry points (scan.ts) register them; the browser build
// (browser.ts) does not, so the code and config detectors stay free of node:crypto and Buffer.
import type { Finding } from "../types.ts";

/** Parse the base64 `tls.crt` value of a Kubernetes TLS Secret into a certificate finding. */
export type K8sCertParser = (tlsCrtBase64: string, file: string, line: number, shown: string, where: string) => Omit<Finding, "id"> | null;
export const hooks: { k8sCert?: K8sCertParser } = {};
