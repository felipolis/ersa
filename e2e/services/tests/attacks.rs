//! What somebody who does not follow the rules finds.

use ersa_protocol::{
    ENVELOPE_BYTES, Message,
    relay::{ClientFrame, Envelope, Hello, ServerFrame, client_frame, server_frame},
    rooms::{ChallengeReply, CreateRequest, JoinRequest, SeatReply},
};
use ersa_vault::api::{ClosedReason, Route};
use futures_util::{SinkExt, StreamExt};
use service_tests::{Device, OURS, Socket, ask, connect};
use tokio_tungstenite::tungstenite;

fn random() -> Vec<u8> {
    rand::random::<[u8; 32]>().to_vec()
}

async fn challenge() -> ChallengeReply {
    ChallengeReply::decode(&ask(Route::Challenge, vec![]).await.1[..]).expect("a challenge")
}

/// Opens a room of our own, without a vault.
async fn room(entry_proof: &[u8]) -> (Vec<u8>, SeatReply) {
    let room_id = random()[..16].to_vec();
    let challenge = challenge().await;
    let request = CreateRequest {
        answer: ersa_protocol::effort::solve(&challenge.challenge, &room_id, challenge.difficulty),
        challenge: challenge.challenge,
        entry_hash: service_tests::sha256(entry_proof),
        seat_key_hash: random(),
        key_share: random(),
        room_id: room_id.clone(),
    };
    let (status, body) = ask(Route::Create, request.encode_to_vec()).await;
    assert_eq!(status, 200);
    (room_id, SeatReply::decode(&body[..]).expect("a seat"))
}

async fn send(socket: &mut Socket, kind: client_frame::Kind) {
    let frame = ClientFrame { kind: Some(kind) }.encode_to_vec();
    socket.send(tungstenite::Message::Binary(frame.into())).await.expect("an open socket");
}

async fn next(socket: &mut Socket) -> Option<server_frame::Kind> {
    while let Some(Ok(message)) = socket.next().await {
        if let tungstenite::Message::Binary(bytes) = message {
            return ServerFrame::decode(bytes).expect("a frame").kind;
        }
    }
    None
}

#[tokio::test(flavor = "multi_thread")]
async fn of_many_at_the_same_instant_only_one_joins() {
    let proof = random();
    let (room_id, _) = room(&proof).await;
    let tries = (0..50).map(|_| {
        let request = JoinRequest {
            room_id: room_id.clone(),
            entry_proof: proof.clone(),
            seat_key_hash: random(),
            key_share: random(),
        };
        tokio::spawn(ask(Route::Join, request.encode_to_vec()))
    });
    let mut joined = 0;
    for tried in tries.collect::<Vec<_>>() {
        let (status, _) = tried.await.unwrap();
        assert!(status == 200 || status == 409, "{status}");
        joined += u32::from(status == 200);
    }
    assert_eq!(joined, 1);
}

#[tokio::test(flavor = "multi_thread")]
async fn the_link_is_needed_to_join() {
    let (room_id, _) = room(&random()).await;
    let request = JoinRequest {
        room_id,
        entry_proof: random(),
        seat_key_hash: random(),
        key_share: random(),
    };
    assert_eq!(ask(Route::Join, request.encode_to_vec()).await.0, 403);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_room_costs_work_and_the_answer_serves_only_once() {
    let challenge = challenge().await;
    let room_id = random()[..16].to_vec();
    let answer = ersa_protocol::effort::solve(&challenge.challenge, &room_id, challenge.difficulty);
    let request = |room_id: Vec<u8>, answer| CreateRequest {
        room_id,
        entry_hash: random(),
        seat_key_hash: random(),
        key_share: random(),
        challenge: challenge.challenge.clone(),
        answer,
    };
    let create = async |request: CreateRequest| ask(Route::Create, request.encode_to_vec()).await.0;
    assert_eq!(create(request(room_id.clone(), answer + 1)).await, 403);
    assert_eq!(create(request(random()[..16].to_vec(), answer)).await, 403);
    assert_eq!(create(request(room_id.clone(), answer)).await, 200);
    assert_eq!(create(request(room_id, answer)).await, 409, "somebody else's room");
}

#[tokio::test(flavor = "multi_thread")]
async fn a_pass_works_once_and_cannot_be_changed() {
    let (_, reply) = room(&random()).await;
    let mut changed = reply.pass.clone();
    changed[20] ^= 1;
    for (pass, enters) in [(changed, false), (reply.pass.clone(), true), (reply.pass, false)] {
        let mut socket = connect(OURS).await.unwrap();
        send(&mut socket, client_frame::Kind::Hello(Hello { pass })).await;
        let answer = next(&mut socket).await.unwrap();
        assert_eq!(matches!(answer, server_frame::Kind::Ready(_)), enters, "{answer:?}");
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn another_site_cannot_connect() {
    assert!(connect("https://evil.example").await.is_err());
    assert!(connect(OURS).await.is_ok());
}

#[tokio::test(flavor = "multi_thread")]
async fn envelopes_of_another_size_end_the_connection() {
    let (_, reply) = room(&random()).await;
    let mut socket = connect(OURS).await.unwrap();
    send(&mut socket, client_frame::Kind::Hello(Hello { pass: reply.pass })).await;
    assert!(matches!(next(&mut socket).await, Some(server_frame::Kind::Ready(_))));
    let envelope = Envelope { number: 1, sealed: vec![0; ENVELOPE_BYTES + 1] };
    send(&mut socket, client_frame::Kind::Envelope(envelope)).await;
    assert!(matches!(next(&mut socket).await, Some(server_frame::Kind::Refused(_))));
    assert!(next(&mut socket).await.is_none());
}

#[tokio::test(flavor = "multi_thread")]
async fn nobody_can_fill_the_memory_of_a_room() {
    let (_, reply) = room(&random()).await;
    let mut socket = connect(OURS).await.unwrap();
    send(&mut socket, client_frame::Kind::Hello(Hello { pass: reply.pass })).await;
    next(&mut socket).await;
    for number in 1..=129 {
        let envelope = Envelope { number, sealed: vec![0; ENVELOPE_BYTES] };
        send(&mut socket, client_frame::Kind::Envelope(envelope)).await;
    }
    let mut stored = 0;
    loop {
        match next(&mut socket).await.unwrap() {
            server_frame::Kind::Stored(_) => stored += 1,
            server_frame::Kind::Refused(refused) => break assert_eq!(refused.number, 129),
            other => panic!("{other:?}"),
        }
    }
    assert_eq!(stored, 128);
}

/// Somebody who controls the server puts their own envelopes in the guest's mailbox.
#[tokio::test(flavor = "multi_thread")]
async fn a_stolen_link_without_the_code_gets_nothing() {
    let host = Device::host(true);
    let (fragment, _) = host.invite().await;
    let thief = Device::guest(&fragment, "123456");
    let view =
        thief.until("a refusal", |s| s.view.as_ref().is_some_and(|v| v.tries_left < 3)).await;
    assert!(view.view().closed.is_none_or(|closed| closed.reason == ClosedReason::Burned));
    assert!(host.screen().view().stage != ersa_vault::api::StageView::Open);
}
