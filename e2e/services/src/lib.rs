//! A device without a browser: the real vault on one side and the real services on the other.

use std::{
    collections::BTreeMap,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use ersa_vault::{
    api::{BodyView, Command, Effect, Input, Record, Route, View},
    session::{Session, return_request},
};
use futures_util::{SinkExt, StreamExt};
use http::header::ORIGIN;
use sha2::{Digest, Sha256};
use tokio::{
    net::TcpStream,
    sync::{mpsc, watch},
    time::{sleep_until, timeout},
};
use tokio_tungstenite::{
    MaybeTlsStream, WebSocketStream, connect_async,
    tungstenite::{self, Message, client::IntoClientRequest},
};

pub type Socket = WebSocketStream<MaybeTlsStream<TcpStream>>;

const PATIENCE: Duration = Duration::from_secs(20);

pub fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64
}

pub fn sha256(bytes: &[u8]) -> Vec<u8> {
    Sha256::digest(bytes).to_vec()
}

/// The one address of the whole system: Vite while developing, or the gateway of `pnpm stack:up`.
pub const OURS: &str = "http://localhost:4830";

/// Asks a service something, as the browser does.
pub async fn ask(route: Route, body: Vec<u8>) -> (u16, Vec<u8>) {
    let path = match route {
        Route::Challenge => "rooms/challenge",
        Route::Create => "rooms/create",
        Route::Join => "rooms/join",
        Route::Seat | Route::CallSeat => "rooms/seat",
        Route::Close => "rooms/close",
        Route::CallAccess => "calls/access",
    };
    let sent = reqwest::Client::new().post(format!("{OURS}/api/{path}")).body(body).send().await;
    match sent {
        Ok(reply) => {
            let status = reply.status().as_u16();
            (status, reply.bytes().await.map(Into::into).unwrap_or_default())
        }
        Err(_) => (0, Vec::new()),
    }
}

pub async fn connect(origin: &str) -> Result<Socket, tungstenite::Error> {
    let mut request = "ws://localhost:4830/relay".into_client_request()?;
    request.headers_mut().insert(ORIGIN, origin.parse().map_err(http::Error::from)?);
    connect_async(request).await.map(|(socket, _)| socket)
}

/// What anybody outside can see of a device.
#[derive(Clone, Default)]
pub struct Screen {
    pub view: Option<View>,
    pub messages: BTreeMap<u64, BodyView>,
    pub access: Option<(Vec<String>, String, String)>,
    /// What the device keeps: name and sealed bytes.
    pub records: BTreeMap<String, Vec<u8>>,
    /// Another page took the conversation: this one may not save any more.
    taken: bool,
}

impl Screen {
    pub fn texts(&self) -> Vec<&str> {
        let texts = self.messages.values().filter_map(|body| match body {
            BodyView::Text { text } => Some(text.as_str()),
            _ => None,
        });
        texts.collect()
    }

    pub fn view(&self) -> &View {
        self.view.as_ref().expect("the device already showed something")
    }
}

pub struct Device {
    commands: mpsc::UnboundedSender<Input>,
    screen: watch::Receiver<Screen>,
    show: watch::Sender<Screen>,
    locator: Vec<u8>,
    task: tokio::task::JoinHandle<()>,
}

impl Device {
    pub fn host(needs_code: bool) -> Self {
        Self::run(Session::host(needs_code), Screen::default())
    }

    pub fn guest(fragment: &str, code: &str) -> Self {
        Self::run(Session::guest(fragment, code).expect("a good link"), Screen::default())
    }

    /// Two people who are already talking.
    pub async fn pair() -> (Self, Self) {
        let host = Self::host(true);
        let (fragment, code) = host.invite().await;
        let guest = Self::guest(&fragment, &code);
        for device in [&host, &guest] {
            device.until("the conversation", is_open).await;
        }
        (host, guest)
    }

    pub async fn invite(&self) -> (String, String) {
        let ready = |s: &Screen| s.view.as_ref().is_some_and(|v| v.fragment.is_some());
        let screen = self.until("an invite", ready).await;
        let view = screen.view();
        (view.fragment.clone().unwrap_or_default(), view.code.clone().unwrap_or_default())
    }

    fn run(session: Session, screen: Screen) -> Self {
        let (commands, inputs) = mpsc::unbounded_channel();
        let locator = session.locator();
        let (show, watching) = watch::channel(screen);
        let running = Running { session, inputs, show: show.clone(), socket: None, wake: None };
        let task = tokio::spawn(running.live());
        Self { commands, screen: watching, show, locator, task }
    }

    /// The page disappears without saying goodbye.
    pub fn crash(self) -> Kept {
        self.task.abort();
        let screen = self.screen.borrow().clone();
        Kept { locator: self.locator, screen }
    }

    /// Another page of the same browser asks for the conversation. As in the disk of the browser,
    /// it reads what is there and the old page saves nothing more, in a single step.
    pub fn hand_over(&self) -> Kept {
        self.show.send_modify(|screen| screen.taken = true);
        Kept { locator: self.locator.clone(), screen: self.screen() }
    }

    pub fn give(&self, input: Input) {
        let _ = self.commands.send(input);
    }

    pub fn tell(&self, command: Command) {
        self.give(Input::Command { command });
    }

    pub fn say(&self, text: impl Into<String>) {
        self.tell(Command::SendText { text: text.into() });
    }

    pub fn screen(&self) -> Screen {
        self.screen.borrow().clone()
    }

    pub async fn until(&self, what: &str, ready: impl Fn(&Screen) -> bool) -> Screen {
        let mut screen = self.screen.clone();
        let found = timeout(PATIENCE, screen.wait_for(|screen| ready(screen))).await;
        match found {
            Ok(Ok(screen)) => screen.clone(),
            _ => panic!("never saw {what}; last: {:?}", self.screen().view),
        }
    }
}

pub fn is_open(screen: &Screen) -> bool {
    screen.view.as_ref().is_some_and(|v| v.stage == ersa_vault::api::StageView::Open)
}

/// What stays on a device whose page was closed.
pub struct Kept {
    pub locator: Vec<u8>,
    pub screen: Screen,
}

impl Kept {
    /// Opens the page again. Nothing comes back if the server already forgot its half.
    pub async fn reopen(self) -> Option<Device> {
        let request = return_request(&self.locator)?;
        let (status, reply) = ask(Route::Seat, request).await;
        if status != 200 {
            return None;
        }
        let records: Vec<_> = self
            .screen
            .records
            .iter()
            .map(|(name, sealed)| Record { name: name.clone(), sealed: sealed.clone() })
            .collect();
        let session = Session::restore(&self.locator, &reply, &records, now_ms())?;
        let screen = Screen { records: self.screen.records, ..Screen::default() };
        Some(Device::run(session, screen))
    }
}

struct Running {
    session: Session,
    inputs: mpsc::UnboundedReceiver<Input>,
    show: watch::Sender<Screen>,
    socket: Option<Socket>,
    wake: Option<Instant>,
}

impl Running {
    async fn live(mut self) {
        self.handle(Input::Start).await;
        loop {
            let wake = self.wake.unwrap_or_else(|| Instant::now() + Duration::from_secs(3600));
            let input = tokio::select! {
                input = self.inputs.recv() => match input {
                    Some(input) => input,
                    None => return,
                },
                () = sleep_until(wake.into()) => Input::Tick,
                frame = hear(&mut self.socket) => match frame {
                    Some(bytes) => Input::Frame { bytes },
                    None => {
                        self.socket = None;
                        Input::Disconnected
                    }
                },
            };
            self.handle(input).await;
        }
    }

    async fn handle(&mut self, input: Input) {
        let mut inputs = vec![input];
        while let Some(input) = inputs.pop() {
            self.wake = None;
            for effect in self.session.handle(input, now_ms()) {
                if let Some(next) = self.carry_out(effect).await {
                    inputs.push(next);
                }
            }
        }
    }

    async fn carry_out(&mut self, effect: Effect) -> Option<Input> {
        match effect {
            Effect::Request { route, body } => {
                let (status, body) = ask(route, body).await;
                return Some(Input::Reply { route, status, body });
            }
            Effect::Connect => {
                self.socket = connect(OURS).await.ok();
                let connected = self.socket.is_some();
                return Some(if connected { Input::Connected } else { Input::Disconnected });
            }
            Effect::Disconnect => self.socket = None,
            Effect::Send { frame } => {
                if self.show.borrow().taken {
                    return None;
                }
                if let Some(socket) = &mut self.socket {
                    // A failure shows up as the end of the socket.
                    let _ = socket.send(Message::Binary(frame.into())).await;
                }
            }
            Effect::Save { puts, deletes } => self.show.send_modify(|screen| {
                if screen.taken {
                    return;
                }
                screen.records.extend(puts.into_iter().map(|record| (record.name, record.sealed)));
                screen.records.retain(|name, _| !deletes.contains(name));
            }),
            Effect::Erase => self.show.send_modify(|screen| {
                screen.records.clear();
                screen.messages.clear();
            }),
            Effect::Wake { at_ms } => {
                let wait = Duration::from_millis(at_ms.saturating_sub(now_ms()));
                self.wake = Some(Instant::now() + wait);
            }
            Effect::View { view } => self.show.send_modify(|screen| screen.view = Some(*view)),
            Effect::Message { message } => self.show.send_modify(|screen| {
                screen.messages.insert(message.position, message.body);
            }),
            Effect::CallAccess { urls, username, credential } => {
                self.show.send_modify(|s| s.access = Some((urls, username, credential)));
            }
            _ => {}
        }
        None
    }
}

async fn hear(socket: &mut Option<Socket>) -> Option<Vec<u8>> {
    let Some(socket) = socket else { return std::future::pending().await };
    loop {
        match socket.next().await {
            Some(Ok(Message::Binary(bytes))) => return Some(bytes.to_vec()),
            Some(Ok(Message::Close(_)) | Err(_)) | None => return None,
            Some(Ok(_)) => {}
        }
    }
}
