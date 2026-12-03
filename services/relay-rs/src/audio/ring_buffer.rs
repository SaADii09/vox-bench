//! Fixed-capacity FIFO ring buffer skeleton.
//!
//! Step 1 ships the shape only: the behavioural bodies are `todo!()` and land
//! in Step 2.

use std::collections::VecDeque;

use thiserror::Error;

/// Ring buffer failure modes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum RingBufferError {
    /// The buffer is at capacity and cannot accept another item.
    #[error("ring buffer is full")]
    Full,
    /// The buffer holds no items to pop.
    #[error("ring buffer is empty")]
    Empty,
}

/// Fixed-capacity FIFO over frame-sized items.
#[derive(Debug)]
pub struct RingBuffer<T> {
    inner: VecDeque<T>,
    capacity: usize,
}

impl<T> RingBuffer<T> {
    /// Creates a buffer with room for `capacity` items.
    pub fn new(capacity: usize) -> Self {
        Self {
            inner: VecDeque::new(),
            capacity,
        }
    }

    /// Maximum number of buffered items.
    pub fn capacity(&self) -> usize {
        self.capacity
    }

    /// Direct access to the backing store (used by Step 2 implementations).
    pub fn inner_mut(&mut self) -> &mut VecDeque<T> {
        &mut self.inner
    }

    /// Pushes an item, failing with [`RingBufferError::Full`] at capacity.
    pub fn push(&mut self, item: T) -> Result<(), RingBufferError> {
        let _ = item;
        todo!()
    }

    /// Pops the oldest item, failing with [`RingBufferError::Empty`] when empty.
    pub fn pop(&mut self) -> Result<T, RingBufferError> {
        todo!()
    }

    /// Number of buffered items.
    pub fn len(&self) -> usize {
        todo!()
    }

    /// Whether the buffer is empty.
    pub fn is_empty(&self) -> bool {
        todo!()
    }
}
