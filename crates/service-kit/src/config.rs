//! Settings come from the environment. A secret may also come from a file, which is how
//! containers receive them: `NAME_FILE` points to it.

use std::{env, fs, net::SocketAddr, str::FromStr};

use zeroize::Zeroizing;

#[derive(Debug, thiserror::Error)]
pub enum ConfigError {
    #[error("the setting {0} is missing")]
    Missing(String),
    #[error("the setting {0} is not valid")]
    Invalid(String),
}

pub fn required(name: &str) -> Result<String, ConfigError> {
    env::var(name).ok().filter(|v| !v.is_empty()).ok_or_else(|| ConfigError::Missing(name.into()))
}

pub fn or<T: FromStr>(name: &str, default: T) -> Result<T, ConfigError> {
    match required(name) {
        Ok(value) => value.parse().map_err(|_| ConfigError::Invalid(name.into())),
        Err(_) => Ok(default),
    }
}

/// Every address of the machine, unless `LISTEN` says otherwise.
pub fn listen(port: u16) -> Result<SocketAddr, ConfigError> {
    or("LISTEN", SocketAddr::from(([0, 0, 0, 0], port)))
}

pub fn list(name: &str) -> Result<Vec<String>, ConfigError> {
    Ok(required(name)?.split(',').map(|item| item.trim().to_owned()).collect())
}

pub fn secret(name: &str) -> Result<Zeroizing<String>, ConfigError> {
    let Ok(path) = required(&format!("{name}_FILE")) else {
        return required(name).map(Zeroizing::new);
    };
    let value = Zeroizing::new(
        fs::read_to_string(path).map_err(|_| ConfigError::Invalid(format!("{name}_FILE")))?,
    );
    Ok(Zeroizing::new(value.trim().to_owned()))
}
