<?php
#[Attribute]
class Audited {}

// md5($password) was how v1 stored passwords. Never again.
# sha1() is also banned here.
function check_token(string $token, string $stored): bool {
    return hash_equals($stored, hash('sha256', $token));
}

function legacy_session_id(string $user): string {
    return md5($user . microtime());
}

function sign_callback(string $body, string $secret): string {
    return hash_hmac('sha1', $body, $secret);
}

class Cache { public function md5(string $k): string { return $k; } }
$c = new Cache();
$c->md5('not a hash call');
