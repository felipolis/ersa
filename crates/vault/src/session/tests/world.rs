//! Two devices and a server, all in memory, with a clock that only moves when told to.

use std::collections::{BTreeMap, VecDeque};

use ersa_protocol::{
    Message,
    passes::Seat,
    relay::{
        ClientFrame, Closed, Envelope, Pong, Presence, Ready, ServerFrame, Stored, client_frame,
        server_frame,
    },
    rooms::{
        ChallengeReply, CloseRequest, CreateRequest, JoinRequest, Problem, SeatReply, SeatRequest,
        problem,
    },
};

use crate::{
    api::{BodyView, Command, Effect, Input, MessageView, Record, Route, View},
    keys,
    session::{Session, return_request},
};

const HOUR_MS: u64 = 60 * 60 * 1000;

pub struct Device {
    pub session: Session,
    /// What is really on the device: the locator, the sealed records and the sealed pieces.
    locator: Vec<u8>,
    pub records: BTreeMap<String, Vec<u8>>,
    pub pieces: BTreeMap<(String, u32), Vec<u8>>,
    pub file: Vec<u8>,
    pub view: Option<View>,
    pub messages: BTreeMap<String, MessageView>,
    pub others: Vec<Effect>,
    connected: bool,
    /// Without network, requests fail and nothing is sent.
    pub network: bool,
    /// Nothing gets through, and nobody is told.
    pub silent: bool,
    pub closed_app: bool,
}

impl Device {
    fn new(session: Session) -> Self {
        Self {
            locator: session.locator(),
            session,
            records: BTreeMap::new(),
            pieces: BTreeMap::new(),
            file: Vec::new(),
            view: None,
            messages: BTreeMap::new(),
            others: Vec::new(),
            connected: false,
            network: true,
            silent: false,
            closed_app: false,
        }
    }

    pub fn view(&self) -> &View {
        self.view.as_ref().expect("the device already showed something")
    }

    pub fn texts(&self) -> Vec<String> {
        let mut messages: Vec<_> = self.messages.values().collect();
        messages.sort_by_key(|m| m.position);
        messages
            .iter()
            .filter_map(|m| match &m.body {
                BodyView::Text { text } => Some(text.clone()),
                _ => None,
            })
            .collect()
    }
}

#[derive(Default)]
struct Room {
    exists: bool,
    entry_hash: Vec<u8>,
    seat_keys: [Option<Vec<u8>>; 2],
    shares: [Vec<u8>; 2],
    expires_at_ms: u64,
}

pub struct World {
    pub now_ms: u64,
    pub devices: Vec<Device>,
    room: Room,
    inboxes: [BTreeMap<u64, Vec<u8>>; 2],
    /// Everything the server ever saw, for the tests that look at it.
    pub seen_by_server: Vec<Vec<u8>>,
    /// Lets a test change or lose what goes through the server.
    pub tamper: Option<fn(&mut Envelope) -> bool>,
    pending: VecDeque<(usize, Input)>,
    pub requests: Vec<Route>,
}

impl World {
    pub fn new(host: Session) -> Self {
        let mut world = Self {
            now_ms: 1_000_000,
            devices: vec![Device::new(host)],
            room: Room::default(),
            inboxes: Default::default(),
            seen_by_server: Vec::new(),
            tamper: None,
            pending: VecDeque::new(),
            requests: Vec::new(),
        };
        world.give(0, Input::Start);
        world
    }

    /// Two people already talking.
    pub fn talking(needs_code: bool) -> Self {
        let mut world = Self::new(Session::host(needs_code));
        let code = world.devices[0].view().code.clone().unwrap_or_default();
        world.join(&code);
        world
    }

    pub fn join(&mut self, code: &str) {
        let fragment = self.devices[0].view().fragment.clone().expect("the invite is open");
        self.devices.push(Device::new(Session::guest(&fragment, code).unwrap()));
        self.give(self.devices.len() - 1, Input::Start);
    }

    pub fn tell(&mut self, device: usize, command: Command) {
        self.give(device, Input::Command { command });
    }

    pub fn say(&mut self, device: usize, text: &str) {
        self.tell(device, Command::SendText { text: text.to_owned() });
    }

    /// Leaves a command for the next time the world moves.
    pub fn queue(&mut self, device: usize, command: Command) {
        self.pending.push_back((device, Input::Command { command }));
    }

    pub fn give(&mut self, device: usize, input: Input) {
        self.pending.push_back((device, input));
        self.settle();
    }

    /// Runs until nothing else happens at this instant.
    pub fn settle(&mut self) {
        while let Some((device, input)) = self.pending.pop_front() {
            if self.devices[device].closed_app {
                continue;
            }
            let effects = self.devices[device].session.handle(input, self.now_ms);
            for effect in effects {
                self.carry_out(device, effect);
            }
        }
    }

    pub fn pass_time(&mut self, ms: u64) {
        let end = self.now_ms + ms;
        while self.now_ms < end {
            self.now_ms = (self.now_ms + (ms / 40).max(200)).min(end);
            for device in 0..self.devices.len() {
                self.pending.push_back((device, Input::Tick));
            }
            self.settle();
        }
    }

    pub fn drop_network(&mut self, device: usize) {
        self.devices[device].network = false;
        self.hang_up(device);
        self.settle();
    }

    pub fn return_network(&mut self, device: usize) {
        self.devices[device].network = true;
        self.give(device, Input::Nudge);
    }

    /// The page disappears: only what is on the device survives.
    pub fn close_app(&mut self, device: usize) {
        self.devices[device].closed_app = true;
        self.hang_up(device);
        self.settle();
    }

    /// Returns false when the conversation can no longer be opened.
    pub fn open_app(&mut self, device: usize) -> bool {
        let request = return_request(&self.devices[device].locator).unwrap();
        let (status, reply) = self.answer(Route::Seat, &request);
        if status != 200 {
            return false;
        }
        let old = &mut self.devices[device];
        let records: Vec<_> = old
            .records
            .iter()
            .map(|(name, sealed)| Record { name: name.clone(), sealed: sealed.clone() })
            .collect();
        let session = Session::restore(&old.locator, &reply, &records, self.now_ms).unwrap();
        old.session = session;
        old.closed_app = false;
        old.messages.clear();
        old.view = None;
        self.give(device, Input::Start);
        true
    }

    fn hang_up(&mut self, device: usize) {
        if std::mem::take(&mut self.devices[device].connected) {
            self.pending.push_back((device, Input::Disconnected));
            self.announce(device);
        }
    }

    fn seat(device: usize) -> usize {
        device.min(1)
    }

    fn carry_out(&mut self, device: usize, effect: Effect) {
        let me = &mut self.devices[device];
        match effect {
            Effect::Request { route, body } => {
                self.requests.push(route);
                let online = self.devices[device].network;
                let (status, body) = if online { self.answer(route, &body) } else { (0, vec![]) };
                self.pending.push_back((device, Input::Reply { route, status, body }));
            }
            Effect::Connect if me.silent => {}
            Effect::Connect => {
                me.connected = me.network;
                let input = if me.network { Input::Connected } else { Input::Disconnected };
                self.pending.push_back((device, input));
            }
            Effect::Disconnect => self.hang_up(device),
            Effect::Send { frame } => {
                if me.connected {
                    self.relay(device, &frame);
                }
            }
            Effect::Save { puts, deletes } => {
                me.records.extend(puts.into_iter().map(|record| (record.name, record.sealed)));
                for name in deletes {
                    me.records.remove(&name);
                }
            }
            Effect::Erase => {
                me.records.clear();
                me.pieces.clear();
                me.messages.clear();
            }
            Effect::Wake { at_ms } => {
                assert!(at_ms > self.now_ms, "never asks to wake in the past")
            }
            Effect::View { view } => me.view = Some(*view),
            Effect::Message { message } => {
                me.messages.insert(message.key.clone(), message);
            }
            Effect::PrepareFile { transfer, pieces } => {
                let parts: Vec<_> = me.file.chunks(ersa_protocol::PIECE_BYTES).collect();
                assert_eq!(parts.len(), pieces as usize);
                for (index, part) in parts.into_iter().enumerate() {
                    let index = index as u32;
                    let sealed = me.session.seal_piece(&transfer, index, part).unwrap();
                    me.pieces.insert((transfer.clone(), index), sealed);
                }
                self.pending.push_back((device, Input::FilePrepared { transfer }));
            }
            Effect::ReadPiece { transfer, index } => {
                let sealed = me.pieces[&(transfer.clone(), index)].clone();
                self.pending.push_back((device, Input::PieceRead { transfer, index, sealed }));
            }
            Effect::StorePiece { transfer, index, sealed } => {
                me.pieces.insert((transfer.clone(), index), sealed);
                self.pending.push_back((device, Input::PieceStored { transfer, index }));
            }
            Effect::DropPieces { transfer } => me.pieces.retain(|(name, _), _| *name != transfer),
            other => me.others.push(other),
        }
    }

    fn answer(&mut self, route: Route, body: &[u8]) -> (u16, Vec<u8>) {
        let problem = |code: problem::Code| (409, Problem { code: code.into() }.encode_to_vec());
        let seat_reply = |room: &Room, share: Vec<u8>, now_ms| {
            let reply = SeatReply {
                pass: b"pass".to_vec(),
                key_share: share,
                expires_at_ms: room.expires_at_ms,
                now_ms,
            };
            (200, reply.encode_to_vec())
        };
        if self.room.exists && self.now_ms >= self.room.expires_at_ms {
            self.room = Room::default();
        }
        match route {
            Route::Challenge => {
                (200, ChallengeReply { challenge: vec![1; 16], difficulty: 4 }.encode_to_vec())
            }
            Route::Create => {
                let request = CreateRequest::decode(body).unwrap();
                self.room = Room {
                    exists: true,
                    entry_hash: request.entry_hash,
                    seat_keys: [Some(request.seat_key_hash), None],
                    shares: [request.key_share, vec![]],
                    expires_at_ms: self.now_ms + 24 * HOUR_MS,
                };
                seat_reply(&self.room, vec![], self.now_ms)
            }
            Route::Join => {
                let request = JoinRequest::decode(body).unwrap();
                if !self.room.exists {
                    return problem(problem::Code::Gone);
                }
                if keys::sha256(&request.entry_proof)[..] != self.room.entry_hash {
                    return problem(problem::Code::Refused);
                }
                let taken = &self.room.seat_keys[1];
                if taken.as_ref().is_some_and(|key| *key != request.seat_key_hash) {
                    return problem(problem::Code::Taken);
                }
                self.room.seat_keys[1] = Some(request.seat_key_hash);
                self.room.shares[1] = request.key_share;
                self.room.expires_at_ms = self.now_ms + 24 * HOUR_MS;
                seat_reply(&self.room, vec![], self.now_ms)
            }
            Route::Seat => {
                let request = SeatRequest::decode(body).unwrap();
                let hash = Some(keys::sha256(&request.seat_key).to_vec());
                match self.room.seat_keys.iter().position(|key| *key == hash) {
                    Some(seat) => {
                        let share = self.room.shares[seat].clone();
                        seat_reply(&self.room, share, self.now_ms)
                    }
                    None => problem(problem::Code::Gone),
                }
            }
            Route::Close => {
                let reason = CloseRequest::decode(body).unwrap().reason;
                self.room = Room::default();
                let kind = server_frame::Kind::Closed(Closed { reason });
                for device in 0..self.devices.len() {
                    self.push(device, kind.clone());
                }
                (200, vec![])
            }
            Route::CallSeat | Route::CallAccess => (503, vec![]),
        }
    }

    fn push(&mut self, device: usize, kind: server_frame::Kind) {
        if self.devices[device].connected && !self.devices[device].silent {
            let bytes = ServerFrame { kind: Some(kind) }.encode_to_vec();
            self.pending.push_back((device, Input::Frame { bytes }));
        }
    }

    fn presence_for(&self, seat: usize) -> Presence {
        let other =
            self.devices.iter().enumerate().find(|(i, d)| Self::seat(*i) != seat && d.connected);
        Presence {
            joined: self.room.seat_keys[1 - seat].is_some(),
            present: other.is_some(),
            expires_at_ms: self.room.expires_at_ms,
        }
    }

    fn announce(&mut self, device: usize) {
        for other in 0..self.devices.len() {
            if Self::seat(other) != Self::seat(device) {
                let presence = self.presence_for(Self::seat(other));
                self.push(other, server_frame::Kind::Presence(presence));
            }
        }
    }

    fn relay(&mut self, device: usize, frame: &[u8]) {
        if self.devices[device].silent {
            return;
        }
        self.seen_by_server.push(frame.to_vec());
        let seat = Self::seat(device);
        match ClientFrame::decode(frame).unwrap().kind.unwrap() {
            client_frame::Kind::Hello(_) => {
                let ready = Ready {
                    seat: [Seat::Host, Seat::Guest][seat].into(),
                    now_ms: self.now_ms,
                    other: Some(self.presence_for(seat)),
                };
                self.push(device, server_frame::Kind::Ready(ready));
                self.announce(device);
                for (number, sealed) in self.inboxes[seat].clone() {
                    let envelope = Envelope { number, sealed };
                    self.push(device, server_frame::Kind::Envelope(envelope));
                }
            }
            client_frame::Kind::Envelope(mut envelope) => {
                let stored = Stored { number: envelope.number };
                self.push(device, server_frame::Kind::Stored(stored));
                if self.tamper.is_some_and(|tamper| !tamper(&mut envelope)) {
                    return;
                }
                self.inboxes[1 - seat].insert(envelope.number, envelope.sealed.clone());
                self.pass_to_other(seat, server_frame::Kind::Envelope(envelope));
            }
            client_frame::Kind::Ping(_) => self.push(device, server_frame::Kind::Pong(Pong {})),
            client_frame::Kind::Received(received) => {
                self.inboxes[seat].retain(|number, _| *number > received.up_to);
            }
            client_frame::Kind::Piece(piece) => {
                self.pass_to_other(seat, server_frame::Kind::Piece(piece))
            }
            client_frame::Kind::PieceReceived(received) => {
                self.pass_to_other(seat, server_frame::Kind::PieceReceived(received));
            }
        }
    }

    fn pass_to_other(&mut self, seat: usize, kind: server_frame::Kind) {
        for device in 0..self.devices.len() {
            if Self::seat(device) != seat {
                self.push(device, kind.clone());
            }
        }
    }

    /// The server forgets what nobody fetched in ten minutes.
    pub fn forget_inboxes(&mut self) {
        self.inboxes = Default::default();
    }

    pub fn waiting_on_server(&self) -> usize {
        self.inboxes.iter().map(BTreeMap::len).sum()
    }
}
