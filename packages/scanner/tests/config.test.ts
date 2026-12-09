import { describe, expect, it } from "vitest";
import { scanText } from "../src/scan.js";

const run = (file: string, src: string) => scanText(file, Buffer.from(src), src).filter((f) => f.detector !== "secrets");
const ids = (file: string, src: string) => run(file, src).map((f) => `${f.ruleId}:${f.risk}`);

const CASES: [string, string, string, string[]][] = [
  // nginx / Apache / OpenSSL
  ["nginx weak protocols", "nginx.conf", "ssl_protocols TLSv1.2 TLSv1.3;", ["nginx.ssl_protocols:info"]],
  ["nginx TLS 1.0", "site.conf", "  ssl_protocols TLSv1 TLSv1.2;", ["nginx.ssl_protocols:classically-weak"]],
  ["nginx hybrid group", "site.conf", "ssl_ecdh_curve X25519MLKEM768:X25519;", ["nginx.ssl_ecdh_curve:hybrid"]],
  ["nginx classical group", "site.conf", "ssl_ecdh_curve secp384r1;", ["nginx.ssl_ecdh_curve:quantum-vulnerable"]],
  ["nginx auto curve", "site.conf", "ssl_ecdh_curve auto;", []],
  ["nginx ciphers", "site.conf", "ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:RC4-SHA;", ["nginx.ssl_ciphers:classically-weak"]],
  ["nginx commented", "site.conf", "# ssl_protocols SSLv3;", []],
  ["apache explicit", "httpd.conf", "SSLProtocol -all +TLSv1.2 +TLSv1.3", ["apache.SSLProtocol:info"]],
  ["apache all", "httpd.conf", "SSLProtocol all -SSLv3 -TLSv1 -TLSv1.1", ["apache.SSLProtocol:info"]],
  ["openssl groups", "openssl.cnf", "Groups = X25519MLKEM768:x25519", ["openssl.groups:hybrid"]],
  ["openssl rsa bits", "openssl.cnf", "default_bits = 2048", ["openssl.default_bits:quantum-vulnerable"]],
  ["not a config file", "main.rs", "ssl_protocols TLSv1;", []],
  // SSH
  ["ssh hybrid kex", "sshd_config", "KexAlgorithms mlkem768x25519-sha256,curve25519-sha256", ["ssh.KexAlgorithms:hybrid"]],
  ["ssh classical kex", "ssh_config", "KexAlgorithms curve25519-sha256", ["ssh.KexAlgorithms:quantum-vulnerable"]],
  ["ssh sha1 kex", "sshd_config", "KexAlgorithms +diffie-hellman-group1-sha1", ["ssh.KexAlgorithms:classically-weak"]],
  ["ssh host key", "sshd_config", "HostKey /etc/ssh/ssh_host_ecdsa_key", ["ssh.HostKey:quantum-vulnerable"]],
  ["ssh ciphers ok", "sshd_config", "Ciphers chacha20-poly1305@openssh.com", ["ssh.Ciphers:info"]],
  ["ssh MACs ok", "sshd_config", "MACs hmac-sha2-512-etm@openssh.com", []],
  // VPN
  ["strongswan classic", "ipsec.conf", "  ike=aes256-sha256-ecp384", ["ipsec.ike:quantum-vulnerable"]],
  ["strongswan hybrid", "swanctl.conf", "proposals = aes256gcm16-prfsha384-ecp384-ke1_mlkem768", ["ipsec.proposals:hybrid"]],
  ["libreswan dh ids", "ipsec.conf", "ike=aes256-sha2;dh14", ["ipsec.ike:quantum-vulnerable"]],
  ["openvpn aes", "server.ovpn", "cipher AES-256-GCM", ["openvpn.cipher:info"]],
  ["openvpn ecdh", "client.ovpn", "ecdh-curve secp384r1", ["openvpn.ecdh-curve:quantum-vulnerable"]],
  ["wireguard with psk", "wg0.conf", "[Interface]\nPrivateKey = REPLACE\n[Peer]\nPresharedKey = REPLACE\n", ["wireguard.handshake:hybrid"]],
  // Terraform / CloudFormation
  ["kms rsa", "main.tf", 'resource "aws_kms_key" "k" {\n  customer_master_key_spec = "RSA_3072"\n}', ["kms.key_spec:quantum-vulnerable"]],
  ["kms hmac", "main.tf", 'resource "aws_kms_key" "k" {\n  key_spec = "HMAC_256"\n}', ["kms.key_spec:quantum-safe"]],
  ["tf tls_private_key default ecdsa curve", "main.tf", 'resource "tls_private_key" "k" {\n  algorithm = "ECDSA"\n}', ["tf.tls_private_key:quantum-vulnerable"]],
  ["tf commented", "main.tf", 'resource "aws_kms_key" "k" {\n  # key_spec = "RSA_2048"\n}', []],
  ["elb modern", "lb.tf", 'resource "aws_lb_listener" "l" {\n  ssl_policy = "ELBSecurityPolicy-TLS13-1-2-2021-06"\n}', ["aws.elb.ssl_policy:quantum-vulnerable"]],
  ["cfn json", "stack.json", '{"AWSTemplateFormatVersion":"2010-09-09","Resources":{"K":{"Type":"AWS::KMS::Key","Properties":{\n"KeySpec": "ECC_SECG_P256K1"}}}}', ["kms.key_spec:quantum-vulnerable"]],
  ["yaml without aws markers", "values.yaml", "KeySpec: RSA_2048", []],
  // Kubernetes
  ["k8s secret placeholders", "s.yaml", "apiVersion: v1\nkind: Secret\nmetadata:\n  name: x\nstringData:\n  token: ${TOKEN}\n", ["k8s.secret:info"]],
  ["cert-manager default", "c.yaml", "apiVersion: cert-manager.io/v1\nkind: Certificate\nmetadata:\n  name: web\nspec:\n  secretName: web-tls\n", ["k8s.cert-manager.privateKey:quantum-vulnerable"]],
  ["k8s non-secret kinds ignored", "d.yaml", "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\n", []],
];

describe("config detectors", () => {
  it.each(CASES)("%s", (_name, file, src, want) => {
    expect(ids(file, src)).toEqual(want);
  });

  it("parses Apache's 'all' minus exclusions", () => {
    const [f] = run("httpd.conf", "SSLProtocol all -SSLv3");
    expect(f.protocol?.versions).toEqual(["TLS 1.0", "TLS 1.1", "TLS 1.2", "TLS 1.3"]);
    expect(f.confidence).toBe("medium");
  });

  it("knows the cert-manager default is RSA-2048 but says it is assumed", () => {
    const [f] = run("c.yaml", "apiVersion: cert-manager.io/v1\nkind: Certificate\nmetadata:\n  name: web\n");
    expect(f.algorithm?.name).toBe("RSA-2048");
    expect(f.confidence).toBe("low");
  });

  it("lists the TLS groups on protocol findings for the CBOM", () => {
    const [f] = run("site.conf", "ssl_ecdh_curve X25519MLKEM768:X25519;");
    expect(f.protocol?.groups).toEqual(["X25519MLKEM768", "X25519"]);
  });
});
