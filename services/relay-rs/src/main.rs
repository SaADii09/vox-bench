//! VoxBench relay binary: axum serve on `0.0.0.0:8080` with graceful shutdown.

use tokio::signal;

use relay_rs::api;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt::init();

    // Pin the hop-timestamp origin at process start so every reported
    // nanosecond is relative to it, whatever order traffic arrives in.
    let start_instant = relay_rs::timestamp::start_instant();
    tracing::info!("relay-rs hop clock pinned at {start_instant:?}");

    let app = api::router();

    let listener = tokio::net::TcpListener::bind("0.0.0.0:8080").await?;
    tracing::info!("relay-rs listening on {}", listener.local_addr()?);

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await?;

    tracing::info!("relay-rs shut down cleanly");
    Ok(())
}

/// Completes on Ctrl+C (all platforms) or SIGTERM (unix).
async fn shutdown_signal() {
    let ctrl_c = async {
        signal::ctrl_c()
            .await
            .expect("failed to install Ctrl+C handler");
    };

    #[cfg(unix)]
    let terminate = async {
        signal::unix::signal(signal::unix::SignalKind::terminate())
            .expect("failed to install SIGTERM handler")
            .recv()
            .await;
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => tracing::info!("Ctrl+C received, draining connections"),
        _ = terminate => tracing::info!("SIGTERM received, draining connections"),
    }
}
