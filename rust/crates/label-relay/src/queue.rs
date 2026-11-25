use std::collections::VecDeque;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

use tokio::sync::{broadcast, mpsc};

use crate::error::{RelayError, Result};
use crate::messages::ReviewJob;

/// In-memory review queue plus fan-out to the UI and to the browser WebSocket.
pub struct ReviewQueue {
    max: usize,
    inner: Mutex<VecDeque<ReviewJob>>,
    ui: broadcast::Sender<ReviewJob>,
    terminal_gen: AtomicU64,
    terminal: Mutex<Option<(u64, mpsc::Sender<String>)>>,
}

impl ReviewQueue {
    #[must_use]
    pub fn new(max: usize) -> Self {
        let (ui, _) = broadcast::channel(max.max(1));
        Self {
            max: max.max(1),
            inner: Mutex::new(VecDeque::new()),
            ui,
            terminal_gen: AtomicU64::new(0),
            terminal: Mutex::new(None),
        }
    }

    pub fn subscribe_ui(&self) -> broadcast::Receiver<ReviewJob> {
        self.ui.subscribe()
    }

    pub fn ui_subscribers(&self) -> usize {
        self.ui.receiver_count()
    }

    pub fn len(&self) -> usize {
        self.inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .len()
    }

    pub fn terminal_socket_connected(&self) -> bool {
        self.terminal
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .is_some()
    }

    /// A consumer exists: native UI subscriber or `/ws/terminal` client.
    pub fn has_consumer(&self) -> bool {
        self.ui_subscribers() > 0 || self.terminal_socket_connected()
    }

    /// Replace the browser terminal. The previous connection is dropped.
    pub fn connect_terminal(&self) -> (u64, mpsc::Receiver<String>) {
        let gen = self.terminal_gen.fetch_add(1, Ordering::SeqCst) + 1;
        let (tx, rx) = mpsc::channel(self.max);
        let mut slot = self
            .terminal
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        *slot = Some((gen, tx));
        (gen, rx)
    }

    pub fn disconnect_terminal(&self, gen: u64) {
        let mut slot = self
            .terminal
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if slot.as_ref().is_some_and(|(g, _)| *g == gen) {
            *slot = None;
        }
    }

    /// Enqueue for review only. Never prints.
    pub async fn enqueue(&self, job: ReviewJob) -> Result<usize> {
        if !self.has_consumer() {
            return Err(RelayError::NoTerminal);
        }
        let queued = job.queued_count();
        {
            let mut q = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            if q.len() >= self.max {
                return Err(RelayError::QueueFull);
            }
            q.push_back(job.clone());
        }
        let _ = self.ui.send(job.clone());
        let payload = serde_json::to_string(&job).map_err(|_| RelayError::InvalidJson)?;
        let tx = {
            self.terminal
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner)
                .as_ref()
                .map(|(_, tx)| tx.clone())
        };
        if let Some(tx) = tx {
            if tx.send(payload).await.is_err() && self.ui_subscribers() == 0 {
                self.pop_last_if_matches(&job);
                return Err(RelayError::NoTerminal);
            }
        }
        Ok(queued)
    }

    fn pop_last_if_matches(&self, job: &ReviewJob) {
        let mut q = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if q.back() == Some(job) {
            q.pop_back();
        }
    }

    /// Drop remaining jobs oldest-first when the server shuts down.
    pub fn discard_all_ordered(&self) -> Vec<ReviewJob> {
        let mut q = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        q.drain(..).collect()
    }
}
