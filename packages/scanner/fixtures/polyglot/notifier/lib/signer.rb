require "openssl"
require "jwt"

=begin
Old approach, kept for history:
  key = OpenSSL::PKey::RSA.new(1024)
=end

module Notifier
  # Digest::MD5.hexdigest(x) was used for dedupe keys until 2024.
  class Signer
    def initialize
      @key = OpenSSL::PKey::RSA.new(2048)
    end

    def token(payload)
      JWT.encode(payload, @key, "RS256")
    end

    def dedupe_key(msg)
      "msg-#{msg.id}-#{Digest::SHA1.hexdigest(msg.body)}"
    end

    def webhook_sig(body, secret)
      OpenSSL::HMAC.hexdigest("SHA256", secret, body)
    end

    def device_key
      OpenSSL::PKey::EC.generate("prime256v1")
    end
  end
end
