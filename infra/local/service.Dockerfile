# The three services in one image; the command chooses which one runs. `pnpm clean:all` finds what
# Docker keeps of this by the names of the images, the stages and the packages.
FROM rust:1.100.0-slim-trixie AS ersa-build
WORKDIR /ersa
COPY Cargo.toml Cargo.lock rust-toolchain.toml ./
COPY crates crates
COPY services services
COPY tools/build-vault tools/build-vault
COPY e2e/services e2e/services
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/usr/local/cargo/git \
    --mount=type=cache,target=/ersa/target \
    cargo build --release --locked -p rooms -p relay -p calls \
    && mkdir /services && cp target/release/rooms target/release/relay target/release/calls /services/

FROM gcr.io/distroless/cc-debian13:nonroot AS ersa-service
COPY --from=ersa-build /services /services
