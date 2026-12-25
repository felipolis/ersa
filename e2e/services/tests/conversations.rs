//! What two people notice: messages arrive, and what should disappear does.

use std::time::Duration;

use ersa_vault::api::{ClosedReason, Command};
use service_tests::{Device, Screen};

fn closed(screen: &Screen) -> Option<ClosedReason> {
    screen.view.as_ref().and_then(|view| view.closed).map(|closed| closed.reason)
}

#[tokio::test(flavor = "multi_thread")]
async fn two_people_talk_and_end() {
    let (host, guest) = Device::pair().await;
    host.say("hello");
    guest.until("hello", |s| s.texts() == ["hello"]).await;
    guest.say("hi");
    host.until("hi", |s| s.texts() == ["hello", "hi"]).await;
    host.until("delivery", |s| s.view().receipts.delivered == 1).await;
    guest.tell(Command::End);
    host.until("the end", |s| closed(s) == Some(ClosedReason::Ended)).await;
    let kept = host.crash();
    assert!(kept.screen.records.is_empty());
    assert!(kept.reopen().await.is_none(), "the server forgot too");
}

#[tokio::test(flavor = "multi_thread")]
async fn closing_the_page_loses_nothing() {
    let (host, guest) = Device::pair().await;
    host.say("one");
    guest.until("one", |s| s.texts() == ["one"]).await;
    let guest = guest.crash();
    host.until("the guest leaving", |s| !s.view().other.present).await;
    host.say("two");
    host.until("the server keeping it", |s| s.view().receipts.sent == 2).await;
    let guest = guest.reopen().await.expect("the conversation is still there");
    guest.until("both messages", |s| s.texts() == ["one", "two"]).await;
    host.until("delivery", |s| s.view().receipts.delivered == 2).await;
}

#[tokio::test(flavor = "multi_thread")]
async fn wrong_codes_burn_the_invite_on_the_server_too() {
    let host = Device::host(true);
    let (fragment, code) = host.invite().await;
    let wrong = if code == "000000" { "111111" } else { "000000" };
    let guest = Device::guest(&fragment, wrong);
    for left in [2, 1] {
        guest.until("a refusal", |s| s.view.as_ref().is_some_and(|v| v.tries_left == left)).await;
        guest.tell(Command::TryCode { code: wrong.into() });
    }
    host.until("the end", |s| closed(s) == Some(ClosedReason::Burned)).await;
    let late = Device::guest(&fragment, &code);
    late.until("nothing there", |s| closed(s) == Some(ClosedReason::Gone)).await;
}

#[tokio::test(flavor = "multi_thread")]
async fn opening_the_same_conversation_twice_keeps_only_the_newest() {
    let (host, guest) = Device::pair().await;
    let again = host.hand_over().reopen().await.expect("the same device");
    let replaced = |s: &Screen| s.view().link == ersa_vault::api::LinkView::Replaced;
    host.until("being replaced", replaced).await;
    again.say("from the new page");
    guest.until("the message", |s| s.texts() == ["from the new page"]).await;
}

#[tokio::test(flavor = "multi_thread")]
async fn a_call_gets_its_password() {
    let (host, _guest) = Device::pair().await;
    host.tell(Command::StartCall { video: false });
    host.tell(Command::AskCallAccess);
    let screen = host.until("access", |s| s.access.is_some()).await;
    let (urls, username, credential) = screen.access.expect("just seen");
    assert!(urls.iter().all(|url| url.starts_with("turn:")));
    assert!(username.contains(':') && credential.len() == 28);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 8)]
async fn many_conversations_at_once_do_not_mix() {
    const PAIRS: usize = 40;
    let talks = (0..PAIRS).map(|pair| {
        tokio::spawn(async move {
            let (host, guest) = Device::pair().await;
            for i in 0..20 {
                host.say(format!("{pair} host {i}"));
                guest.say(format!("{pair} guest {i}"));
            }
            for device in [&host, &guest] {
                let screen = device.until("every message", |s| s.texts().len() == 40).await;
                for who in ["host", "guest"] {
                    let from: Vec<_> =
                        screen.texts().into_iter().filter(|t| t.contains(who)).collect();
                    let expected: Vec<_> = (0..20).map(|i| format!("{pair} {who} {i}")).collect();
                    assert_eq!(from, expected);
                }
                assert!(!screen.view().gap);
            }
            host.tell(Command::End);
            guest.until("the end", |s| closed(s).is_some()).await;
        })
    });
    for talk in talks.collect::<Vec<_>>() {
        tokio::time::timeout(Duration::from_secs(50), talk)
            .await
            .expect("in time")
            .expect("no panic");
    }
}
