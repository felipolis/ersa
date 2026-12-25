//! Turns the `.proto` files into Rust. `protox` reads them, so nobody has to install `protoc`.

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let files = ["passes", "rooms", "relay", "calls", "conversation", "device"]
        .map(|name| format!("proto/{name}.proto"));
    println!("cargo:rerun-if-changed=proto");
    let descriptors = protox::compile(&files, ["proto"])?;
    prost_build::Config::new().compile_fds(descriptors)?;
    Ok(())
}
