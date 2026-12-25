//! How fast one connection may send. Whoever goes over it is not thrown out: we just stop
//! reading for a moment, and the network itself slows them down.

use std::time::{Duration, Instant};

pub struct Pace {
    /// Cost of one unit, in time.
    each: Duration,
    burst: Duration,
    /// When everything spent so far will have been paid.
    paid_at: Instant,
}

impl Pace {
    pub fn new(per_second: u32, burst: u32) -> Self {
        let each = Duration::from_secs(1) / per_second;
        Self { each, burst: each * burst, paid_at: Instant::now() }
    }

    /// Spends one unit and returns until when to wait, if there is no credit left.
    pub fn spend(&mut self, now: Instant) -> Option<Instant> {
        self.paid_at = self.paid_at.max(now) + self.each;
        (self.paid_at > now + self.burst).then(|| self.paid_at - self.burst)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_burst_passes_and_the_rest_waits() {
        let now = Instant::now();
        let mut pace = Pace::new(10, 5);
        pace.paid_at = now;
        assert!((0..5).all(|_| pace.spend(now).is_none()));
        assert_eq!(pace.spend(now), Some(now + Duration::from_millis(100)));
        assert!(pace.spend(now + Duration::from_secs(2)).is_none());
    }
}
