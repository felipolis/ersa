//! Compiles the vault to WebAssembly and writes the JavaScript and TypeScript around it. Being part
//! of the workspace, nobody has to install a tool of the right version first.

use std::{
    env,
    error::Error,
    path::{Path, PathBuf},
    process::Command,
};

use wasm_bindgen_cli_support::Bindgen;

const PROFILE: &str = "vault";
const PLATFORM: &str = "wasm32-unknown-unknown";

fn main() -> Result<(), Box<dyn Error>> {
    let project = Path::new(env!("CARGO_MANIFEST_DIR")).ancestors().nth(2).ok_or("no project")?;
    compile(project)?;
    let mut bindgen = Bindgen::new();
    bindgen
        .web(true)?
        .typescript(true)
        .omit_default_module_path(true)
        .remove_name_section(true)
        .remove_producers_section(true)
        .input_path(project.join("target").join(PLATFORM).join(PROFILE).join("ersa_vault.wasm"));
    bindgen.generate(project.join("crates/vault/pkg"))?;
    Ok(())
}

/// Without the paths of this computer inside. They would tell who built the vault, and nobody else
/// could build the same file to compare.
fn compile(project: &Path) -> Result<(), Box<dyn Error>> {
    let sysroot = Command::new("rustc").args(["--print", "sysroot"]).output()?.stdout;
    let rust = PathBuf::from(String::from_utf8(sysroot)?.trim());
    let cargo = match env::var_os("CARGO_HOME") {
        Some(path) => path.into(),
        None => env::home_dir().ok_or("no home")?.join(".cargo"),
    };
    let hide = |here: &Path, name: &str| format!("--remap-path-prefix={}={name}", here.display());
    let flags = [hide(project, "/ersa"), hide(&cargo, "/cargo"), hide(&rust, "/rust")];

    let built = Command::new("cargo")
        .args(["build", "--locked", "--package", "ersa-vault"])
        .args(["--profile", PROFILE, "--target", PLATFORM])
        // Unlike `RUSTFLAGS`, takes paths with spaces.
        .env("CARGO_ENCODED_RUSTFLAGS", flags.join("\x1f"))
        .current_dir(project)
        .status()?;
    if built.success() { Ok(()) } else { Err("the vault does not compile".into()) }
}
