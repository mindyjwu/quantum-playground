using System.Security.Authentication;
using System.Security.Cryptography;

namespace Acme.Reporting;

// RSA.Create(1024) in a comment is not a finding.
public static class ReportCrypto
{
    public static RSA SigningKey() => RSA.Create(2048);
    public static ECDsa ExportKey() => ECDsa.Create(ECCurve.NamedCurves.nistP384);
    public static byte[] LegacyChecksum(byte[] data) => SHA1.HashData(data);
    public static SymmetricAlgorithm ArchiveCipher() => TripleDES.Create();
    public static SslProtocols Protocols = SslProtocols.Tls12;
    public static MLKem NextGen() => MLKem.GenerateKey(MLKemAlgorithm.MLKem768);
}
