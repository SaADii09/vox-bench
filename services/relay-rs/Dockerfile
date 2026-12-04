# VoxBench relay (Rust / axum) — production image.
# Multi-stage: build with the pinned toolchain, ship a slim runtime.
FROM rust:1-slim-bookworm AS builder
WORKDIR /src
# Manifest first so dependency layers cache across source changes.
COPY Cargo.toml Cargo.lock ./
COPY src ./src
RUN cargo build --release --locked --bin relay-rs

FROM debian:bookworm-slim AS runtime
RUN useradd --create-home --uid 10001 voxbench
COPY --from=builder /src/target/release/relay-rs /usr/local/bin/relay-rs
USER voxbench
EXPOSE 8080
# The relay binds 0.0.0.0:8080 (see src/main.rs); hosts that inject a PORT
# environment variable must map their public port onto the container's 8080.
CMD ["relay-rs"]