use std::collections::VecDeque;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use async_trait::async_trait;
use label_printer::{Direction, Error, Paper, PrintJob, Session, Settings, Transport, WireFrame};

// Wire responses recorded as fixture bytes from the oracle command/dto contract.
// The simple ACK example is also documented by the NIIMBOT Community Wiki.
const REPLIES: &[&str] = &[
    "5555c20103c0aaaa",                         // V3 connection
    "5555b50d00000000000000000000000204beaaaa", // printer status data
    "555548011059aaaa",                         // B1 model id, short form
    "555531010131aaaa",
    "555533010133aaaa",
    "555502010102aaaa",
    "555504010104aaaa",
    "555514010114aaaa",
    "5555e40101e4aaaa",
    "5555b3040001320084aaaa", // copy 1, printing 50%
    "5555b30400026464b5aaaa", // copy 2
    "5555f40101f4aaaa",
];

#[derive(Default)]
struct Log {
    writes: Vec<Vec<u8>>,
    closed: bool,
}

struct Fake {
    log: Arc<Mutex<Log>>,
    replies: VecDeque<Vec<u8>>,
    fail_write: Option<usize>,
}

#[async_trait]
impl Transport for Fake {
    async fn write(&mut self, frame: &WireFrame, _: Duration) -> Result<(), Error> {
        let mut log = self.log.lock().unwrap();
        log.writes.push(frame.as_bytes().to_vec());
        if self.fail_write == Some(log.writes.len()) {
            Err(Error::Disconnected)
        } else {
            Ok(())
        }
    }

    async fn read(&mut self, _: Duration) -> Result<Vec<u8>, Error> {
        match self.replies.pop_front() {
            Some(bytes) => Ok(bytes),
            None => std::future::pending().await,
        }
    }

    async fn close(&mut self) -> Result<(), Error> {
        self.log.lock().unwrap().closed = true;
        Ok(())
    }
}

fn fixture() -> (Arc<Mutex<Log>>, Fake) {
    let log = Arc::new(Mutex::new(Log::default()));
    let replies = REPLIES
        .iter()
        .map(|bytes| hex::decode(bytes).unwrap())
        .collect();
    (
        Arc::clone(&log),
        Fake {
            log,
            replies,
            fail_write: None,
        },
    )
}

fn settings() -> Settings {
    Settings {
        width: 8,
        height: 1,
        direction: Direction::Top,
        density: 3,
        paper: Paper::WithGaps,
        copies: 2,
    }
}

fn job() -> PrintJob {
    PrintJob::prepare(vec![255; 8], settings()).unwrap()
}

#[test]
fn rejects_invalid_geometry_pixels_and_settings() {
    let valid = settings();
    for invalid in [
        Settings { width: 0, ..valid },
        Settings { width: 7, ..valid },
        Settings {
            width: 392,
            ..valid
        },
        Settings { height: 0, ..valid },
        Settings {
            direction: Direction::Left,
            ..valid
        },
        Settings {
            direction: Direction::Left,
            height: 392,
            ..valid
        },
        Settings {
            density: 0,
            ..valid
        },
        Settings {
            density: 6,
            ..valid
        },
        Settings { copies: 0, ..valid },
        Settings {
            copies: 32768,
            ..valid
        },
    ] {
        assert!(matches!(
            PrintJob::prepare(vec![0; 8], invalid),
            Err(Error::InvalidJob(_))
        ));
    }
    assert!(PrintJob::prepare(vec![254; 8], valid).is_err());
    assert!(PrintJob::prepare(vec![0; 7], valid).is_err());
}

#[tokio::test(start_paused = true)]
async fn status_sequence_matches_oracle_with_fragmented_input() {
    let (log, mut fake) = fixture();
    let hello = fake.replies.front_mut().unwrap().split_off(3);
    fake.replies.insert(1, hello);
    // A complete page-index notice may share a read with the awaited ACK.
    let mut bundle = hex::decode("5555e0020001e3aaaa").unwrap();
    bundle.extend(&fake.replies[9]);
    fake.replies[9] = bundle;
    let job = job();
    let session = Session::new(fake)
        .send(&job, Some(job.confirm()), || false)
        .await
        .unwrap();
    session.close().await.unwrap();

    let oracle: serde_json::Value = serde_json::from_str(include_str!("b1-extra.json")).unwrap();
    let requests = oracle["extra_requests"].as_array().unwrap();
    let mut expected: Vec<_> = job.packets().map(hex::encode).collect();
    expected.splice(
        1..1,
        requests[..2]
            .iter()
            .map(|item| item.as_str().unwrap().to_owned()),
    );
    let end = expected.len() - 1;
    expected.splice(
        end..end,
        std::iter::repeat_n(requests[2].as_str().unwrap().to_owned(), 2),
    );
    let log = log.lock().unwrap();
    assert_eq!(
        log.writes.iter().map(hex::encode).collect::<Vec<_>>(),
        expected
    );
    assert!(log.closed);
}

#[tokio::test(start_paused = true)]
async fn absent_or_wrong_confirmation_never_writes() {
    let first = job();
    let second = job();
    for token in [None, Some(second.confirm())] {
        let (log, fake) = fixture();
        let error = Session::new(fake).send(&first, token, || false).await;
        assert!(matches!(error, Err(Error::ConfirmationRequired)));
        assert!(log.lock().unwrap().writes.is_empty());
    }
}

#[tokio::test(start_paused = true)]
async fn timeout_and_corrupted_or_unexpected_reply_stop_at_handshake() {
    let job = job();
    for case in ["timeout", "checksum", "unexpected", "tail"] {
        let (log, mut fake) = fixture();
        match case {
            "timeout" => fake.replies.clear(),
            "checksum" => fake.replies[0][5] ^= 1,
            "unexpected" => fake.replies[0] = hex::decode(REPLIES[3]).unwrap(),
            "tail" => fake.replies[0][7] = 0,
            _ => unreachable!(),
        }
        let result = Session::new(fake)
            .send(&job, Some(job.confirm()), || false)
            .await;
        match case {
            "timeout" => assert!(matches!(result, Err(Error::Timeout))),
            "unexpected" => assert!(matches!(result, Err(Error::UnexpectedResponse { .. }))),
            _ => assert!(matches!(result, Err(Error::InvalidFrame))),
        }
        let log = log.lock().unwrap();
        assert_eq!(log.writes.len(), 1);
        assert!(log.closed);
    }
}

#[tokio::test(start_paused = true)]
async fn refuses_model_and_printer_failure_before_sending_image() {
    for (index, response, writes) in [(2, "5555480210015baaaa", 3), (3, "555531010030aaaa", 4)] {
        let (log, mut fake) = fixture();
        fake.replies[index] = hex::decode(response).unwrap();
        let job = job();
        let result = Session::new(fake)
            .send(&job, Some(job.confirm()), || false)
            .await;
        if index == 2 {
            assert!(matches!(result, Err(Error::UnsupportedModel(0x1001))));
        } else {
            assert!(matches!(result, Err(Error::Refused(0x21))));
        }
        assert_eq!(log.lock().unwrap().writes.len(), writes);
    }
}

#[tokio::test(start_paused = true)]
async fn disconnect_during_image_does_not_resume_or_retry() {
    let (log, mut fake) = fixture();
    fake.fail_write = Some(9);
    let job = job();
    let result = Session::new(fake)
        .send(&job, Some(job.confirm()), || false)
        .await;
    assert!(
        matches!(result, Err(Error::Uncertain(error)) if matches!(*error, Error::Disconnected))
    );
    let log = log.lock().unwrap();
    assert_eq!(log.writes.len(), 9);
    assert!(log.closed);
}

#[tokio::test(start_paused = true)]
async fn status_timeout_or_printer_error_leaves_outcome_uncertain() {
    let job = job();
    for reply in [None, Some("5555db0102d8aaaa"), Some("5555b30100b2aaaa")] {
        let (log, mut fake) = fixture();
        fake.replies.truncate(9);
        if let Some(bytes) = reply {
            fake.replies.push_back(hex::decode(bytes).unwrap());
        }
        let result = Session::new(fake)
            .send(&job, Some(job.confirm()), || false)
            .await;
        let Err(Error::Uncertain(error)) = result else {
            panic!("a failure during status polling must be uncertain");
        };
        match reply {
            None => assert!(matches!(*error, Error::Timeout)),
            Some(bytes) if bytes.starts_with("5555db") => {
                assert!(matches!(*error, Error::Printer(2)))
            }
            Some(_) => assert!(matches!(*error, Error::Refused(0xa3))),
        }
        let log = log.lock().unwrap();
        assert_eq!(log.writes.len(), 11);
        assert_eq!(log.writes.last().unwrap()[2], 0xa3);
        assert!(log.closed);
    }
}

#[tokio::test(start_paused = true)]
async fn cancel_before_first_write_and_during_page() {
    let job = job();
    for limit in [0, 9] {
        let (log, fake) = fixture();
        let result = Session::new(fake)
            .send(&job, Some(job.confirm()), || {
                log.lock().unwrap().writes.len() >= limit
            })
            .await;
        if limit == 0 {
            assert!(matches!(result, Err(Error::Cancelled)));
        } else {
            assert!(
                matches!(result, Err(Error::Uncertain(error)) if matches!(*error, Error::Cancelled))
            );
        }
        let log = log.lock().unwrap();
        assert_eq!(log.writes.len(), limit);
        assert!(log.closed);
    }
}
