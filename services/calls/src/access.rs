//! The password format that coturn understands (`use-auth-secret`): the name says when it ends
//! and the password is a signature of the name.

use base64ct::{Base64, Encoding};
use ersa_protocol::calls::AccessReply;
use hmac::{Hmac, KeyInit, Mac};
use sha1::Sha1;
use zeroize::Zeroizing;

const LIFETIME_MS: u64 = 4 * 60 * 60 * 1000;

pub struct Access {
    secret: Zeroizing<String>,
    urls: Vec<String>,
}

impl Access {
    pub fn new(secret: Zeroizing<String>, urls: Vec<String>) -> Self {
        Self { secret, urls }
    }

    pub fn issue(&self, now_ms: u64) -> AccessReply {
        let expires_at_ms = now_ms + LIFETIME_MS;
        // The random part keeps two calls of the same person from being recognised as such.
        let username = format!("{}:{:016x}", expires_at_ms / 1000, rand::random::<u64>());
        let credential = self.credential(&username);
        AccessReply { urls: self.urls.clone(), username, credential, expires_at_ms }
    }

    /// coturn only accepts SHA-1 here. It is used as a signature with a secret key, which the
    /// known collisions of SHA-1 do not affect.
    fn credential(&self, username: &str) -> String {
        let mac = Hmac::<Sha1>::new_from_slice(self.secret.as_bytes())
            .expect("HMAC takes a key of any size");
        Base64::encode_string(&mac.chain_update(username).finalize().into_bytes())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_password_is_the_one_coturn_expects() {
        let access = Access::new(Zeroizing::new("secret".into()), vec![]);
        // printf '1700000000:ersa' | openssl dgst -sha1 -hmac secret -binary | base64
        assert_eq!(access.credential("1700000000:ersa"), "T6LWRiebbH6O7pAetHrEBgBSLpQ=");
    }
}
