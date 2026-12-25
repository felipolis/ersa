//! How much one address may ask for. The address itself is never kept: only a hash made with a
//! random salt that disappears every day.

use std::{
    net::{IpAddr, Ipv6Addr},
    time::Duration,
};

use ersa_service_kit::store::{Connection, fits};
use hmac::{Hmac, KeyInit, Mac};
use redis::{AsyncCommands, RedisResult, Script};
use sha2::Sha256;

const SALT: &str = "salt";
const SALT_LIFETIME: Duration = Duration::from_secs(24 * 60 * 60);
const MINUTE: Duration = Duration::from_secs(60);

#[derive(Clone, Copy)]
pub enum Action {
    Create,
    Join,
    Other,
}

impl Action {
    fn rule(self) -> (&'static str, u32, Duration) {
        match self {
            Self::Create => ("create", 30, 60 * MINUTE),
            Self::Join => ("join", 60, 60 * MINUTE),
            Self::Other => ("other", 120, MINUTE),
        }
    }
}

pub struct Limits {
    redis: Connection,
    /// Multiplies every limit. Tests open hundreds of rooms from a single address.
    scale: u32,
}

impl Limits {
    pub fn new(redis: Connection, scale: u32) -> Self {
        Self { redis, scale }
    }

    pub async fn allow(&self, action: Action, address: Option<IpAddr>) -> RedisResult<bool> {
        let (name, limit, window) = action.rule();
        // Without the proxy's header everybody shares one counter, which is the safe side.
        let address = address.map_or_else(Vec::new, whole_connection);
        let salt = self.salt().await?;
        let mac = Hmac::<Sha256>::new_from_slice(&salt).expect("HMAC takes a key of any size");
        let hash = mac.chain_update(address).finalize().into_bytes();
        let who: String = hash[..12].iter().map(|byte| format!("{byte:02x}")).collect();
        let limit = limit.saturating_mul(self.scale);
        fits(&mut self.redis.clone(), &format!("limit:{name}:{who}"), limit, window).await
    }

    async fn salt(&self) -> RedisResult<Vec<u8>> {
        let mut redis = self.redis.clone();
        if let Some(salt) = redis.get(SALT).await? {
            return Ok(salt);
        }
        // Two copies may get here together: the first one decides.
        Script::new(
            "redis.call('SET', KEYS[1], ARGV[1], 'NX', 'EX', ARGV[2])
             return redis.call('GET', KEYS[1])",
        )
        .key(SALT)
        .arg(&rand::random::<[u8; 32]>()[..])
        .arg(SALT_LIFETIME.as_secs())
        .invoke_async(&mut redis)
        .await
    }
}

/// In IPv6 a single home owns 2^64 addresses, so they count as one.
fn whole_connection(address: IpAddr) -> Vec<u8> {
    match address.to_canonical() {
        IpAddr::V4(address) => address.octets().to_vec(),
        IpAddr::V6(address) => {
            let prefix = u128::from(address) >> 64 << 64;
            Ipv6Addr::from(prefix).octets().to_vec()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_whole_ipv6_home_counts_as_one() {
        let of = |text: &str| whole_connection(text.parse().unwrap());
        assert_eq!(of("2001:db8::1"), of("2001:db8::ffff:1"));
        assert_ne!(of("2001:db8::1"), of("2001:db8:0:1::1"));
        assert_ne!(of("203.0.113.1"), of("203.0.113.2"));
        assert_eq!(of("::ffff:203.0.113.1"), of("203.0.113.1"));
    }
}
