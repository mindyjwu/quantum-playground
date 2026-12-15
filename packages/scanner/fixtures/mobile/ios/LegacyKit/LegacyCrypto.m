#import <Foundation/Foundation.h>
#import <CommonCrypto/CommonCrypto.h>
#import <Security/Security.h>

// LegacyKit: kept for the 2019 card-reader protocol. Do not call CC_MD5() in new code.
@implementation LegacyCrypto

+ (NSData *)md5:(NSData *)input {
    unsigned char out[CC_MD5_DIGEST_LENGTH];
    CC_MD5(input.bytes, (CC_LONG)input.length, out);
    return [NSData dataWithBytes:out length:CC_MD5_DIGEST_LENGTH];
}

+ (NSData *)encryptPin:(NSData *)pin key:(NSData *)key {
    size_t moved = 0;
    NSMutableData *out = [NSMutableData dataWithLength:pin.length + kCCBlockSize3DES];
    CCCrypt(kCCEncrypt, kCCAlgorithm3DES,
            kCCOptionECBMode | kCCOptionPKCS7Padding,
            key.bytes, kCCKeySize3DES, NULL, pin.bytes, pin.length, out.mutableBytes, out.length, &moved);
    return out;
}

+ (NSData *)wrap:(NSData *)secret with:(SecKeyRef)publicKey {
    return (__bridge_transfer NSData *)SecKeyCreateEncryptedData(publicKey, kSecKeyAlgorithmRSAEncryptionPKCS1, (__bridge CFDataRef)secret, NULL);
}

+ (void)configure:(SSLContextRef)ctx {
    SSLSetProtocolVersionMin(ctx, kTLSProtocol1);
}

@end
