//! Fixed-capacity FIFO ring buffer.
//!
//! Backed by a `Mutex<VecDeque<T>>` rather than a lock-free SPSC queue: std-only,
//! amortized O(1), no `unsafe`, and deterministic under test. Overflow policy is
//! **drop-oldest** (FIFO overwrite): pushing into a full buffer evicts the oldest
//! item and still accepts the new one, reporting the eviction via `Ok(true)`.

use std::collections::VecDeque;
use std::sync::{Mutex, MutexGuard};

use thiserror::Error;

/// Ring buffer failure modes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum RingBufferError {
    /// The buffer is at capacity and cannot accept another item.
    ///
    /// Retained for API compatibility: the drop-oldest overflow policy never
    /// returns it, since an over-full push evicts instead of failing.
    #[error("ring buffer is full")]
    Full,
    /// The buffer holds no items to pop.
    #[error("ring buffer is empty")]
    Empty,
}

/// Drain failure modes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum RingBufferDrainError {
    /// `drain_into` was called with `limit == 0`.
    #[error("drain limit must be greater than zero")]
    ZeroLimit,
    /// The buffer holds no items to drain.
    #[error("ring buffer is empty")]
    Empty,
}

/// Fixed-capacity FIFO over frame-sized items.
#[derive(Debug)]
pub struct RingBuffer<T> {
    inner: Mutex<VecDeque<T>>,
    capacity: usize,
}

impl<T> RingBuffer<T> {
    /// Creates a buffer with room for `capacity` items.
    ///
    /// A capacity of `0` is legal: every push evicts its own item immediately.
    pub fn new(capacity: usize) -> Self {
        Self {
            inner: Mutex::new(VecDeque::new()),
            capacity,
        }
    }

    /// Maximum number of buffered items.
    pub fn capacity(&self) -> usize {
        self.capacity
    }

    /// Pushes an item, dropping the oldest when at capacity.
    ///
    /// Returns `Ok(true)` when an existing item was evicted to make room,
    /// `Ok(false)` when the item was appended without eviction.
    pub fn push(&self, item: T) -> Result<bool, RingBufferError> {
        let mut guard = self.lock();
        if self.capacity == 0 {
            // Nothing can ever be retained: the incoming item is the evictee.
            return Ok(true);
        }
        let mut evicted = false;
        if guard.len() >= self.capacity {
            guard.pop_front();
            evicted = true;
        }
        guard.push_back(item);
        Ok(evicted)
    }

    /// Pops the oldest item, failing with [`RingBufferError::Empty`] when empty.
    pub fn pop(&self) -> Result<T, RingBufferError> {
        let mut guard = self.lock();
        guard.pop_front().ok_or(RingBufferError::Empty)
    }

    /// Number of buffered items.
    pub fn len(&self) -> usize {
        self.lock().len()
    }

    /// Whether the buffer is empty.
    pub fn is_empty(&self) -> bool {
        self.lock().is_empty()
    }

    /// Drains up to `limit` items in FIFO order, removing them from the buffer.
    ///
    /// Errors with [`RingBufferDrainError::ZeroLimit`] for `limit == 0` and
    /// [`RingBufferDrainError::Empty`] when the buffer holds no items.
    pub fn drain_into(&self, limit: usize) -> Result<Vec<T>, RingBufferDrainError> {
        if limit == 0 {
            return Err(RingBufferDrainError::ZeroLimit);
        }
        let mut guard = self.lock();
        if guard.is_empty() {
            return Err(RingBufferDrainError::Empty);
        }
        let take = limit.min(guard.len());
        let mut drained = Vec::with_capacity(take);
        for _ in 0..take {
            // `take <= len` is guaranteed above, so this never yields `None`.
            if let Some(item) = guard.pop_front() {
                drained.push(item);
            }
        }
        Ok(drained)
    }

    /// Locks the backing deque, recovering the guard if a holder panicked.
    fn lock(&self) -> MutexGuard<'_, VecDeque<T>> {
        self.inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ring_push_pop_order() {
        let ring: RingBuffer<u32> = RingBuffer::new(4);

        assert_eq!(ring.push(1), Ok(false));
        assert_eq!(ring.push(2), Ok(false));
        assert_eq!(ring.len(), 2);
        assert!(!ring.is_empty());

        assert_eq!(ring.pop(), Ok(1));
        assert_eq!(ring.pop(), Ok(2));
        assert_eq!(ring.pop(), Err(RingBufferError::Empty));
        assert!(ring.is_empty());
        assert_eq!(ring.len(), 0);
    }

    #[test]
    fn ring_capacity_overflow_drop_oldest() {
        let ring: RingBuffer<u32> = RingBuffer::new(3);
        assert_eq!(ring.capacity(), 3);

        assert_eq!(ring.push(1), Ok(false));
        assert_eq!(ring.push(2), Ok(false));
        assert_eq!(ring.push(3), Ok(false));
        assert_eq!(ring.len(), 3);

        // Both overflow pushes evict one oldest item each.
        assert_eq!(ring.push(4), Ok(true));
        assert_eq!(ring.push(5), Ok(true));
        assert_eq!(ring.len(), 3);

        assert_eq!(ring.pop(), Ok(3));
        assert_eq!(ring.pop(), Ok(4));
        assert_eq!(ring.pop(), Ok(5));
        assert_eq!(ring.pop(), Err(RingBufferError::Empty));
    }

    #[test]
    fn ring_wraparound_sequence() {
        let ring: RingBuffer<usize> = RingBuffer::new(10);
        for i in 0..100 {
            assert!(ring.push(i).is_ok());
        }
        assert_eq!(ring.len(), 10);

        let mut kept = Vec::with_capacity(10);
        while let Ok(item) = ring.pop() {
            kept.push(item);
        }
        assert_eq!(kept, (90..100).collect::<Vec<_>>());
        assert!(ring.is_empty());
    }

    #[test]
    fn ring_len_is_empty() {
        let ring: RingBuffer<&str> = RingBuffer::new(2);
        assert_eq!(ring.capacity(), 2);
        assert!(ring.is_empty());
        assert_eq!(ring.len(), 0);

        assert_eq!(ring.push("a"), Ok(false));
        assert_eq!(ring.len(), 1);
        assert!(!ring.is_empty());

        assert_eq!(ring.pop(), Ok("a"));
        assert_eq!(ring.len(), 0);
        assert!(ring.is_empty());
    }

    #[test]
    fn ring_pop_empty_error() {
        let ring: RingBuffer<u8> = RingBuffer::new(4);
        assert_eq!(ring.pop(), Err(RingBufferError::Empty));
    }

    #[test]
    fn ring_drain_into_limit() {
        let ring: RingBuffer<u32> = RingBuffer::new(8);
        for i in 0..5 {
            assert_eq!(ring.push(i), Ok(false));
        }

        // FIFO order, bounded by the limit.
        assert_eq!(ring.drain_into(3), Ok(vec![0, 1, 2]));
        assert_eq!(ring.len(), 2);
        assert!(!ring.is_empty());

        // A limit larger than the length drains everything that remains.
        assert_eq!(ring.drain_into(10), Ok(vec![3, 4]));
        assert!(ring.is_empty());
    }

    #[test]
    fn ring_drain_empty_error() {
        let ring: RingBuffer<u32> = RingBuffer::new(4);
        assert_eq!(ring.drain_into(2), Err(RingBufferDrainError::Empty));
    }

    #[test]
    fn ring_drain_zero_limit_error() {
        let ring: RingBuffer<u32> = RingBuffer::new(4);
        assert_eq!(ring.push(7), Ok(false));
        assert_eq!(ring.drain_into(0), Err(RingBufferDrainError::ZeroLimit));
        // The rejected drain must not have consumed the item.
        assert_eq!(ring.len(), 1);
        assert_eq!(ring.pop(), Ok(7));
    }
}
