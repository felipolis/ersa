//! OpenBao, the only place that knows the key that signs passes and the secrets of the services.

use std::{
    collections::BTreeMap,
    time::{Duration, Instant},
};

use base64ct::{Base64, Encoding};
use reqwest::{Method, StatusCode};
use serde::{Deserialize, de::DeserializeOwned};
use serde_json::{Value, json};
use tokio::sync::Mutex;
use zeroize::Zeroizing;

use crate::config::{self, ConfigError};

#[derive(Debug, thiserror::Error)]
pub enum BaoError {
    #[error("OpenBao could not be reached")]
    Unreachable(#[source] reqwest::Error),
    #[error("OpenBao answered {0}")]
    Refused(StatusCode),
    #[error("OpenBao answered something unexpected")]
    Unexpected,
}

pub struct Bao {
    http: reqwest::Client,
    address: String,
    role: String,
    secret: Zeroizing<String>,
    token: Mutex<Option<Token>>,
}

struct Token {
    value: Zeroizing<String>,
    renew_at: Instant,
}

pub struct Signature {
    pub key_version: u32,
    pub bytes: Vec<u8>,
}

#[derive(Deserialize)]
struct Login {
    auth: LoginAuth,
}

#[derive(Deserialize)]
struct LoginAuth {
    client_token: String,
    lease_duration: u64,
}

#[derive(Deserialize)]
struct Answer<T> {
    data: T,
}

#[derive(Deserialize)]
struct Signed {
    signature: String,
}

#[derive(Deserialize)]
struct TransitKey {
    keys: BTreeMap<u32, TransitKeyVersion>,
}

#[derive(Deserialize)]
struct TransitKeyVersion {
    public_key: String,
}

impl Bao {
    pub fn from_env() -> Result<Self, ConfigError> {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(5))
            .build()
            .map_err(|_| ConfigError::Invalid("BAO_ADDR".into()))?;
        Ok(Self {
            http,
            address: config::required("BAO_ADDR")?,
            role: config::required("BAO_ROLE_ID")?,
            secret: config::secret("BAO_SECRET_ID")?,
            token: Mutex::new(None),
        })
    }

    /// Signs without ever seeing the key.
    pub async fn sign(&self, key: &str, bytes: &[u8]) -> Result<Signature, BaoError> {
        let body = json!({ "input": Base64::encode_string(bytes) });
        let path = format!("transit/sign/{key}");
        let signed: Signed = self.call(Method::POST, &path, Some(&body)).await?;
        // "vault:v3:c2lnbmF0dXJl"
        let mut parts = signed.signature.split(':').skip(1);
        let version = parts.next().and_then(|v| v.strip_prefix('v')?.parse().ok());
        let bytes = parts.next().and_then(|encoded| Base64::decode_vec(encoded).ok());
        version
            .zip(bytes)
            .map(|(key_version, bytes)| Signature { key_version, bytes })
            .ok_or(BaoError::Unexpected)
    }

    /// The public half of each version of a signing key.
    pub async fn public_keys(&self, key: &str) -> Result<BTreeMap<u32, Vec<u8>>, BaoError> {
        let path = format!("transit/keys/{key}");
        let found: TransitKey = self.call(Method::GET, &path, None).await?;
        found
            .keys
            .into_iter()
            .map(|(version, key)| Some((version, Base64::decode_vec(&key.public_key).ok()?)))
            .collect::<Option<_>>()
            .ok_or(BaoError::Unexpected)
    }

    pub async fn secret(&self, path: &str, field: &str) -> Result<Zeroizing<String>, BaoError> {
        let found: Answer<BTreeMap<String, String>> =
            self.call(Method::GET, &format!("secret/data/{path}"), None).await?;
        let value = found.data.get(field).ok_or(BaoError::Unexpected)?;
        Ok(Zeroizing::new(value.clone()))
    }

    async fn call<T: DeserializeOwned>(
        &self,
        method: Method,
        path: &str,
        body: Option<&Value>,
    ) -> Result<T, BaoError> {
        let mut fresh = false;
        loop {
            let token = self.token().await?;
            let mut request = self
                .http
                .request(method.clone(), format!("{}/v1/{path}", self.address))
                .header("X-Vault-Token", token.as_str());
            if let Some(body) = body {
                request = request.json(body);
            }
            let response = request.send().await.map_err(BaoError::Unreachable)?;
            match response.status() {
                StatusCode::OK => {
                    let answer: Answer<T> =
                        response.json().await.map_err(|_| BaoError::Unexpected)?;
                    return Ok(answer.data);
                }
                // The session may have been revoked: enter again, once.
                StatusCode::FORBIDDEN if !fresh => {
                    fresh = true;
                    self.token.lock().await.take();
                }
                status => return Err(BaoError::Refused(status)),
            }
        }
    }

    async fn token(&self) -> Result<Zeroizing<String>, BaoError> {
        // Held during the login, so a crowd of requests enters only once.
        let mut token = self.token.lock().await;
        if let Some(token) = token.as_ref().filter(|token| token.renew_at > Instant::now()) {
            return Ok(token.value.clone());
        }
        let body = json!({ "role_id": self.role, "secret_id": self.secret.as_str() });
        let address = format!("{}/v1/auth/approle/login", self.address);
        let response =
            self.http.post(address).json(&body).send().await.map_err(BaoError::Unreachable)?;
        if !response.status().is_success() {
            return Err(BaoError::Refused(response.status()));
        }
        let login: Login = response.json().await.map_err(|_| BaoError::Unexpected)?;
        let value = Zeroizing::new(login.auth.client_token);
        let lifetime = Duration::from_secs(login.auth.lease_duration) * 2 / 3;
        *token = Some(Token { value: value.clone(), renew_at: Instant::now() + lifetime });
        Ok(value)
    }
}
