//! VoxBench audio relay (`relay-rs`).
//!
//! Step 1 scaffold: module skeletons only. Behaviour lands in Step 2
//! (deterministic chaos injection) and Step 3 (WebSocket relay loop).

pub mod api;
pub mod audio;
pub mod chaos;
pub mod relay;
pub mod timestamp;

pub use relay::{VirtualLatencies, VirtualVoiceSink};
