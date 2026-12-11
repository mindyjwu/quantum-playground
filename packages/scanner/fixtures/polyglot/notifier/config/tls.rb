# TLS for the SMS gateway client.
ctx = OpenSSL::SSL::SSLContext.new
ctx.min_version = OpenSSL::SSL::TLS1_1_VERSION
cipher = OpenSSL::Cipher.new("des-ede3-cbc")
