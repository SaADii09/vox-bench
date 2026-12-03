//! Audio frame types and ring buffer.

pub mod frame;
pub mod ring_buffer;

pub use frame::{
    AudioFrame, FrameMetadata, BITS_PER_SAMPLE, BYTES_PER_FRAME, CHANNELS, FRAME_DURATION_MS,
    METADATA_INTERVAL, SAMPLES_PER_FRAME, SAMPLE_RATE_HZ,
};
pub use ring_buffer::{RingBuffer, RingBufferDrainError, RingBufferError};
