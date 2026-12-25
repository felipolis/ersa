mod world;

use ersa_protocol::{PIECE_BYTES, relay::Envelope};
use world::World;

use super::Session;
use crate::api::{
    BodyView, ClosedReason, CodeStatus, Command, Effect, FileStage, HangUp, LinkView, StageView,
};

const HOST: usize = 0;
const GUEST: usize = 1;
const MINUTE: u64 = 60 * 1000;
const HOUR: u64 = 60 * MINUTE;

fn stage(world: &World, device: usize) -> StageView {
    world.devices[device].view().stage
}

fn closed(world: &World, device: usize) -> Option<(ClosedReason, bool)> {
    world.devices[device].view().closed.map(|closed| (closed.reason, closed.by_me))
}

fn wrong(code: &str) -> String {
    let first = if code.starts_with('0') { '1' } else { '0' };
    format!("{first}{}", &code[1..])
}

#[test]
fn link_and_code_open_a_conversation() {
    let mut world = World::talking(true);
    assert_eq!((stage(&world, HOST), stage(&world, GUEST)), (StageView::Open, StageView::Open));
    assert!(world.devices[HOST].view().fragment.is_none(), "the invite no longer serves");
    world.say(HOST, "hello");
    world.say(GUEST, "hi, how are you?");
    let expected = ["hello", "hi, how are you?"];
    assert_eq!(world.devices[HOST].texts(), expected);
    assert_eq!(world.devices[GUEST].texts(), expected);
}

#[test]
fn a_wrong_code_may_be_typed_again() {
    let mut world = World::new(Session::host(true));
    let code = world.devices[HOST].view().code.clone().unwrap();
    world.join(&wrong(&code));
    let view = world.devices[GUEST].view();
    assert_eq!((view.code_status, view.tries_left), (CodeStatus::Refused, 2));
    world.tell(GUEST, Command::TryCode { code });
    assert_eq!((stage(&world, HOST), stage(&world, GUEST)), (StageView::Open, StageView::Open));
}

#[test]
fn three_wrong_codes_burn_the_invite() {
    let mut world = World::new(Session::host(true));
    let code = world.devices[HOST].view().code.clone().unwrap();
    world.join(&wrong(&code));
    world.tell(GUEST, Command::TryCode { code: wrong(&code) });
    world.tell(GUEST, Command::TryCode { code: wrong(&code) });
    assert_eq!(closed(&world, HOST), Some((ClosedReason::Burned, true)));
    assert_eq!(closed(&world, GUEST), Some((ClosedReason::Burned, false)));
    assert!(world.devices[HOST].records.is_empty() && world.devices[GUEST].records.is_empty());
}

#[test]
fn reloading_does_not_give_the_guesser_more_tries() {
    let mut world = World::new(Session::host(true));
    let code = world.devices[HOST].view().code.clone().unwrap();
    world.join(&wrong(&code));
    world.close_app(HOST);
    assert!(world.open_app(HOST));
    assert_eq!(world.devices[HOST].view().tries_left, 2);
}

#[test]
fn a_second_person_finds_the_invite_taken() {
    let mut world = World::new(Session::host(true));
    let view = world.devices[HOST].view();
    let (code, fragment) = (view.code.clone().unwrap(), view.fragment.clone().unwrap());
    world.join(&code);
    world.devices[HOST].view.as_mut().unwrap().fragment = Some(fragment);
    world.join(&code);
    assert_eq!(closed(&world, 2), Some((ClosedReason::Taken, false)));
    assert_eq!(stage(&world, GUEST), StageView::Open);
}

#[test]
fn without_a_code_both_see_the_same_words() {
    let mut world = World::talking(false);
    let words = world.devices[HOST].view().words.unwrap();
    assert_eq!(Some(words), world.devices[GUEST].view().words);
    world.tell(HOST, Command::ConfirmWords);
    assert!(world.devices[HOST].view().words.unwrap().confirmed);
    world.tell(GUEST, Command::WordsDiffer);
    assert_eq!(closed(&world, GUEST), Some((ClosedReason::Mismatch, true)));
    assert_eq!(closed(&world, HOST), Some((ClosedReason::Mismatch, false)));
}

#[test]
fn the_guest_may_arrive_while_the_host_is_away() {
    let mut world = World::new(Session::host(true));
    let code = world.devices[HOST].view().code.clone().unwrap();
    world.close_app(HOST);
    world.pass_time(5 * HOUR);
    world.join(&code);
    assert_eq!(stage(&world, GUEST), StageView::Meeting);
    // Longer than the server keeps an envelope: the guest's device sends it again.
    world.pass_time(20 * MINUTE);
    world.forget_inboxes();
    assert!(world.open_app(HOST));
    assert_eq!((stage(&world, HOST), stage(&world, GUEST)), (StageView::Open, StageView::Open));
}

#[test]
fn a_reload_in_the_middle_of_the_introduction_does_not_break_it() {
    for (needs_code, who) in [(true, HOST), (true, GUEST), (false, HOST), (false, GUEST)] {
        let mut world = World::new(Session::host(needs_code));
        let code = world.devices[HOST].view().code.clone().unwrap_or_default();
        world.drop_network(HOST);
        world.join(&code);
        world.close_app(who);
        world.devices[HOST].network = true;
        assert!(world.open_app(who));
        world.pass_time(MINUTE);
        assert_eq!(stage(&world, HOST), StageView::Open, "{needs_code} {who}");
        assert_eq!(stage(&world, GUEST), StageView::Open, "{needs_code} {who}");
    }
}

#[test]
fn the_conversation_survives_a_reload() {
    let mut world = World::talking(true);
    world.say(HOST, "one");
    world.say(GUEST, "two");
    world.tell(GUEST, Command::React { mine: false, message: 1, emoji: "❤️".into() });
    for device in [HOST, GUEST, HOST] {
        world.close_app(device);
        assert!(world.open_app(device));
        assert_eq!(world.devices[device].texts(), ["one", "two"]);
    }
    world.say(HOST, "three");
    assert_eq!(world.devices[GUEST].texts(), ["one", "two", "three"]);
    assert_eq!(world.devices[HOST].messages["mine-1"].their_reaction, "❤️");
}

#[test]
fn messages_wait_on_the_device_until_both_are_there() {
    let mut world = World::talking(true);
    world.close_app(GUEST);
    world.say(HOST, "are you there?");
    assert_eq!(world.devices[HOST].view().receipts.delivered, 0);
    world.close_app(HOST);
    world.forget_inboxes();
    assert!(world.open_app(HOST));
    assert!(world.open_app(GUEST));
    world.pass_time(1000);
    assert_eq!(world.devices[GUEST].texts(), ["are you there?"]);
    assert_eq!(world.devices[HOST].view().receipts.delivered, 1);
}

#[test]
fn a_network_that_vanishes_in_silence_is_noticed() {
    let mut world = World::talking(true);
    world.devices[0].silent = true;
    world.say(0, "are you there?");
    world.pass_time(40_000);
    assert_ne!(world.devices[0].view().link, LinkView::Online);
    world.devices[0].silent = false;
    world.pass_time(60_000);
    assert_eq!(world.devices[0].view().link, LinkView::Online);
    assert_eq!(world.devices[1].texts(), ["are you there?"]);
}

#[test]
fn a_message_goes_through_every_point() {
    let mut world = World::talking(true);
    world.drop_network(HOST);
    world.say(HOST, "hello");
    assert_eq!(world.devices[HOST].view().receipts.sent, 0);
    world.drop_network(GUEST);
    world.return_network(HOST);
    let receipts = world.devices[HOST].view().receipts;
    assert_eq!((receipts.sent, receipts.delivered), (1, 0));
    world.return_network(GUEST);
    world.pass_time(1000);
    let receipts = world.devices[HOST].view().receipts;
    assert_eq!((receipts.delivered, receipts.seen), (1, 0));
    world.tell(GUEST, Command::Seen { up_to: 1 });
    assert_eq!(world.devices[HOST].view().receipts.seen, 1);
}

#[test]
fn nothing_stays_on_the_server_after_delivery() {
    let mut world = World::talking(true);
    for i in 0..30 {
        world.say(i % 2, "hello");
    }
    world.pass_time(1000);
    assert_eq!(world.waiting_on_server(), 0);
    let envelopes = world.devices[HOST].records.keys().filter(|k| k.starts_with("envelope/"));
    assert!(envelopes.count() <= 2, "delivered envelopes leave the device too");
}

#[test]
fn long_conversations_change_keys_and_go_on() {
    let mut world = World::talking(true);
    for i in 0..230 {
        world.say(i % 2, &format!("message {i}"));
    }
    world.pass_time(30 * MINUTE);
    world.say(HOST, "still here");
    assert_eq!(world.devices[GUEST].texts().len(), 231);
    assert!(!world.devices[GUEST].view().gap && !world.devices[HOST].view().gap);
}

#[test]
fn the_server_sees_nothing_but_equal_envelopes() {
    let mut world = World::talking(true);
    let secret = "the password is under the rug";
    world.say(HOST, secret);
    let saw = |text: &str| {
        world.seen_by_server.iter().any(|f| f.windows(text.len()).any(|w| w == text.as_bytes()))
    };
    assert!(!saw(secret));
    // Small frames say who arrived and what was received; every other one has the same size.
    let sizes: Vec<_> = world.seen_by_server.iter().map(Vec::len).filter(|n| *n > 100).collect();
    assert!(sizes.iter().max().unwrap() - sizes.iter().min().unwrap() <= 2);
}

#[test]
fn nothing_readable_stays_on_the_device() {
    let mut world = World::talking(true);
    world.say(HOST, "the password is under the rug");
    for sealed in world.devices[GUEST].records.values() {
        assert!(!sealed.windows(8).any(|w| w == b"password"));
    }
}

#[test]
fn a_changed_envelope_changes_nothing() {
    let mut world = World::talking(true);
    world.tamper = Some(|envelope: &mut Envelope| {
        envelope.sealed[1000] ^= 1;
        true
    });
    world.say(HOST, "hello");
    assert!(world.devices[GUEST].texts().is_empty());
    world.tamper = None;
    world.drop_network(HOST);
    world.return_network(HOST);
    assert_eq!(world.devices[GUEST].texts(), ["hello"]);
}

#[test]
fn ending_erases_both_devices() {
    let mut world = World::talking(true);
    world.say(HOST, "bye");
    world.tell(GUEST, Command::End);
    assert_eq!(closed(&world, GUEST), Some((ClosedReason::Ended, true)));
    assert_eq!(closed(&world, HOST), Some((ClosedReason::Ended, false)));
    assert!(world.devices.iter().all(|d| d.records.is_empty() && d.messages.is_empty()));
    world.close_app(HOST);
    assert!(!world.open_app(HOST));
}

#[test]
fn one_hour_without_network_erases_the_device() {
    let mut world = World::talking(true);
    world.drop_network(GUEST);
    world.pass_time(HOUR - MINUTE);
    assert_eq!(stage(&world, GUEST), StageView::Open);
    assert_eq!(world.devices[GUEST].view().link, LinkView::Offline);
    world.pass_time(2 * MINUTE);
    assert_eq!(closed(&world, GUEST), Some((ClosedReason::Absent, false)));
    assert!(world.devices[GUEST].records.is_empty());
}

#[test]
fn a_conversation_lasts_one_day_from_the_second_person() {
    let mut world = World::new(Session::host(true));
    let code = world.devices[HOST].view().code.clone().unwrap();
    world.pass_time(10 * HOUR);
    world.join(&code);
    world.pass_time(23 * HOUR);
    assert_eq!(stage(&world, HOST), StageView::Open);
    world.pass_time(2 * HOUR);
    assert_eq!(closed(&world, HOST), Some((ClosedReason::Expired, false)));
    assert_eq!(closed(&world, GUEST), Some((ClosedReason::Expired, false)));
}

#[test]
fn an_unused_invite_expires() {
    let mut world = World::new(Session::host(true));
    world.pass_time(25 * HOUR);
    assert_eq!(closed(&world, HOST), Some((ClosedReason::Expired, false)));
}

fn file(world: &World, device: usize) -> (String, FileStage, u32) {
    let message = world.devices[device].messages.values().find_map(|m| match &m.body {
        BodyView::File { transfer, stage, done, .. } => Some((transfer.clone(), *stage, *done)),
        _ => None,
    });
    message.expect("a file was offered")
}

fn offer(world: &mut World, size: usize, media: &str) -> Vec<u8> {
    let bytes: Vec<u8> = (0..size).map(|i| (i / 7) as u8).collect();
    world.devices[HOST].file.clone_from(&bytes);
    let command =
        Command::OfferFile { name: "photo".into(), media: media.into(), size: size as u64 };
    world.tell(HOST, command);
    bytes
}

fn received(world: &World, device: usize) -> Vec<u8> {
    let (transfer, ..) = file(world, device);
    let device = &world.devices[device];
    let pieces = device.pieces.iter().filter(|((name, _), _)| *name == transfer);
    pieces
        .flat_map(|((_, i), sealed)| device.session.open_piece(&transfer, *i, sealed).unwrap())
        .collect()
}

#[test]
fn a_picture_arrives_by_itself() {
    let mut world = World::talking(true);
    let bytes = offer(&mut world, PIECE_BYTES * 20 + 5, "image/png");
    assert_eq!(file(&world, GUEST).1, FileStage::Done);
    assert_eq!(file(&world, HOST).1, FileStage::Done);
    assert_eq!(received(&world, GUEST), bytes);
}

#[test]
fn any_other_file_waits_for_a_click() {
    let mut world = World::talking(true);
    let bytes = offer(&mut world, 1000, "text/html");
    let (transfer, stage, _) = file(&world, GUEST);
    assert_eq!(stage, FileStage::Offered);
    world.tell(GUEST, Command::AcceptFile { transfer });
    assert_eq!(received(&world, GUEST), bytes);
}

#[test]
fn the_name_of_a_file_cannot_look_like_another() {
    let mut world = World::talking(true);
    let name = "photo\u{202e}gpj.exe\n".to_owned();
    world.devices[HOST].file = vec![7; 10];
    world.tell(HOST, Command::OfferFile { name, media: "text/plain".into(), size: 10 });
    let seen = world.devices[GUEST].messages.values().find_map(|m| match &m.body {
        BodyView::File { name, .. } => Some(name.as_str()),
        _ => None,
    });
    assert_eq!(seen, Some("photogpj.exe"));
}

#[test]
fn an_interrupted_file_goes_on_where_it_stopped() {
    let mut world = World::talking(true);
    let bytes = offer(&mut world, PIECE_BYTES * 60, "application/zip");
    let (transfer, ..) = file(&world, GUEST);
    // The network falls after some pieces: with the host away, no more arrive.
    world.close_app(HOST);
    world.tell(GUEST, Command::AcceptFile { transfer });
    assert_eq!(file(&world, GUEST).1, FileStage::Moving);
    world.close_app(GUEST);
    assert!(world.open_app(HOST) && world.open_app(GUEST));
    world.pass_time(MINUTE);
    assert_eq!(file(&world, GUEST).1, FileStage::Done);
    assert_eq!(received(&world, GUEST), bytes);
}

#[test]
fn a_cancelled_file_leaves_both_devices() {
    let mut world = World::talking(true);
    offer(&mut world, 1000, "text/plain");
    let (transfer, ..) = file(&world, GUEST);
    world.tell(HOST, Command::CancelFile { transfer });
    assert_eq!(file(&world, GUEST).1, FileStage::Cancelled);
    assert!(world.devices.iter().all(|d| d.pieces.is_empty()));
}

fn media_keys(world: &World, device: usize) -> crate::api::MediaKeys {
    let found = world.devices[device].others.iter().rev().find_map(|effect| match effect {
        Effect::MediaKeys { keys } => Some(keys.clone()),
        _ => None,
    });
    found.expect("the call started")
}

#[test]
fn a_call_gives_both_sides_matching_keys() {
    let mut world = World::talking(true);
    world.tell(HOST, Command::StartCall { video: true });
    assert!(world.devices[GUEST].view().call.as_ref().unwrap().ringing);
    world.tell(GUEST, Command::AcceptCall);
    let (host, guest) = (media_keys(&world, HOST), media_keys(&world, GUEST));
    assert_eq!(host.send_audio, guest.receive_audio);
    assert_eq!(host.receive_video, guest.send_video);
    assert_ne!(host.send_audio, host.send_video);
    world.pass_time(MINUTE);
    world.tell(GUEST, Command::HangUp { reason: HangUp::Ended });
    assert!(world.devices[HOST].view().call.is_none());
    let call = world.devices[HOST].messages.values().next().unwrap();
    assert!(matches!(call.body, BodyView::Call { lasted_ms: MINUTE, outcome: HangUp::Ended, .. }));
}

#[test]
fn an_unanswered_call_stops_ringing() {
    let mut world = World::talking(true);
    world.tell(HOST, Command::StartCall { video: false });
    world.pass_time(MINUTE);
    assert!(world.devices.iter().all(|d| d.view().call.is_none()));
}

#[test]
fn two_calls_at_the_same_time_become_one() {
    let mut world = World::talking(true);
    world.drop_network(GUEST);
    world.devices[GUEST].network = true;
    world.give(GUEST, crate::api::Input::Nudge);
    // Both ring before hearing from the other: each command enters the queue first.
    world.queue(HOST, Command::StartCall { video: false });
    world.queue(GUEST, Command::StartCall { video: false });
    world.settle();
    let (host, guest) = (media_keys(&world, HOST), media_keys(&world, GUEST));
    assert_eq!(host.send_audio, guest.receive_audio);
}

#[test]
fn typing_shows_for_a_moment() {
    let mut world = World::talking(true);
    world.tell(HOST, Command::Typing);
    assert!(world.devices[GUEST].view().other.typing);
    world.pass_time(7000);
    assert!(!world.devices[GUEST].view().other.typing);
}

#[test]
fn a_reaction_cannot_carry_text() {
    let mut world = World::talking(true);
    world.say(HOST, "hello");
    world.tell(GUEST, Command::React { mine: false, message: 1, emoji: "secret".into() });
    assert_eq!(world.devices[HOST].messages["mine-1"].their_reaction, "");
}
