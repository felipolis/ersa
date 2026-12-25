import type { Language } from './portuguese.ts';

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export const english: Language = {
  locale: 'en',
  tagline: 'Conversations that vanish like dew',

  home: {
    lead: 'Just you and one other person. No account, no history and nobody in the middle.',
    start: 'Start a conversation',
    codeTitle: 'Protect with a spoken code',
    codeOn: 'The other person only gets in with 6 digits you say on a call or face to face.',
    codeOff: 'Whoever opens the link gets in. Then you compare 4 pictures on a call.',
    openTitle: 'Conversations open on this device',
    startedAt: (time) => `Started at ${time}`,
    open: 'Go back',
    how: 'How it works',
  },

  invite: {
    title: 'Invite the other person',
    linkTitle: 'Send the link',
    linkHint: 'Through any app. It works only once.',
    copy: 'Copy link',
    copied: 'Link copied',
    share: 'Share',
    shareTitle: 'Talk to me on Ersa',
    qr: 'QR code of the invite',
    codeTitle: 'Say the code',
    codeHint: 'On a call or face to face. Never write it next to the link.',
    noCode: 'No spoken code',
    noCodeHint: 'When the person gets in, compare 4 pictures on a call.',
    waiting: 'Waiting for the other person',
    waitingHint: 'The invite lasts 24 hours. You can close this page and come back later.',
    arrived: 'Somebody opened the link. Checking…',
    wrong: (left) =>
      `Wrong code. ${plural(left, 'try', 'tries')} left before the invite destroys itself.`,
    cancel: 'Cancel invite',
    preparing: 'Getting the conversation ready…',
  },

  enter: {
    title: 'Somebody wants to talk to you',
    lead: 'It is a conversation for two people only, gone in 24 hours.',
    codeTitle: 'What is the code?',
    codeHint: 'Ask whoever sent the link for the 6 digits, on a call or face to face.',
    codeLabel: '6-digit code',
    enter: 'Enter',
    checking: 'Checking the code…',
    entering: 'Getting in…',
    wrong: (left) => `Not that one. ${plural(left, 'try', 'tries')} left.`,
    absent: 'Whoever invited you has the page closed. You get in as soon as they are back.',
  },

  words: {
    title: 'Compare the pictures',
    lead: 'Call the other person and compare them in the same order. If they match, nobody is in the middle.',
    same: 'They match',
    different: 'They are different',
    remind: 'The pictures still have to be compared',
    remindAction: 'Compare',
    confirmed: 'Pictures compared',
  },

  chat: {
    other: 'Other person',
    here: 'here now',
    away: 'left, but may come back',
    typing: 'writing…',
    offline: 'No connection. Trying again…',
    connecting: 'Connecting…',
    write: 'Write a message',
    message: 'Message',
    send: 'Send',
    attach: 'Send a photo or file',
    emoji: 'Choose an emoji',
    emptyTitle: 'Now it is just the two of you',
    emptyLead: 'What is written here vanishes from both devices.',
    voiceCall: 'Voice call',
    videoCall: 'Video call',
    cannotCall: 'This browser cannot make encrypted calls',
    absentCall: 'You can call when the other person is here',
    details: 'How it is protected',
    gap: 'A message got lost on the way.',
    drop: 'Drop here to send',
    tooLarge: 'The limit is 100 MB per file.',
    empty: 'This file is empty.',
    newMessages: (count) => plural(count, 'new message', 'new messages'),
    toBottom: 'Go to the end',
    react: 'React',
    receipts: {
      waiting: 'Waiting for connection',
      sent: 'Sent',
      delivered: 'Delivered',
      seen: 'Seen',
    },
    lastsUntil: (left) => `The conversation vanishes in ${left}`,
    warning: (left) => `This conversation vanishes in ${left}. Save what you need now.`,
  },

  file: {
    preparing: 'Preparing…',
    waiting: 'Waiting for the download',
    download: 'Download',
    sending: 'Sending',
    receiving: 'Receiving',
    save: 'Save',
    saved: 'Delivered',
    cancel: 'Cancel',
    cancelled: 'Cancelled',
    broken: 'It could not be opened',
    photo: 'Photo',
    view: 'See photo',
    close: 'Close',
  },

  call: {
    voice: 'Voice call',
    video: 'Video call',
    calling: 'Calling…',
    connecting: 'Connecting…',
    reconnecting: 'Reconnecting…',
    accept: 'Answer',
    decline: 'Decline',
    hangUp: 'Hang up',
    microphoneOn: 'Turn microphone on',
    microphoneOff: 'Turn microphone off',
    cameraOn: 'Turn camera on',
    cameraOff: 'Turn camera off',
    turn: 'Switch camera',
    shrink: 'Back to the conversation',
    grow: 'Open the call',
    theyMuted: 'The other person is muted',
    noMicrophone: 'The browser did not allow the microphone',
    noCamera: 'The browser did not allow the camera',
    outcomes: {
      ended: '',
      declined: 'Declined',
      unanswered: 'No answer',
      busy: 'Busy',
      failed: 'The connection failed',
    },
  },

  details: {
    title: 'How this conversation is protected',
    items: {
      readers: {
        title: 'Only two devices can read it',
        text: 'Each message is encrypted here and opened there. The server only passes on sealed envelopes, all the same size.',
      },
      quantum: {
        title: 'Resists quantum computers',
        text: 'The key exchange joins X25519 with ML-KEM-768, the NIST post-quantum standard.',
      },
      rotation: {
        title: 'Keys change by themselves',
        text: 'Every 50 messages or 10 minutes. A stolen key does not open what is past, and soon stops working.',
      },
      nothing: {
        title: 'Nothing is kept',
        text: 'In 24 hours everything is erased. The same happens if one person is gone for an hour.',
      },
    },
    code: 'You confirmed each other with the spoken code.',
    limit: 'What nobody can prevent: the other person taking a picture of the screen.',
    end: 'End chat',
  },

  end: {
    title: 'End the conversation?',
    text: 'Everything vanishes now, on both devices. It cannot be undone.',
    confirm: 'End and erase',
    keep: 'Keep talking',
  },

  closed: {
    again: 'Start another conversation',
    byMe: { title: 'Evaporated', text: 'The conversation was erased from both devices.' },
    reasons: {
      ended: {
        title: 'The other person ended it',
        text: 'The conversation was erased from both devices.',
      },
      burned: {
        title: 'The invite destroyed itself',
        text: 'The code was wrong three times. To try again, create another invite.',
      },
      absent: {
        title: 'The conversation evaporated',
        text: 'One of you was away for an hour. When that happens, everything is erased.',
      },
      expired: {
        title: 'The day is over',
        text: 'A conversation lasts 24 hours at most. This one was already erased.',
      },
      mismatch: {
        title: 'Conversation stopped',
        text: 'The check did not match, so somebody may be in the middle. Nothing else was sent. Start another conversation and send the link some other way.',
      },
      taken: {
        title: 'This invite was already used',
        text: 'Each link works for one person. If it was not you who got in, tell whoever invited you.',
      },
      gone: {
        title: 'This invite no longer exists',
        text: 'It expired or was cancelled. Ask for another link.',
      },
      'too-many': {
        title: 'Easy, that was a lot of tries',
        text: 'Wait a few minutes and try again.',
      },
    },
  },

  trouble: {
    home: 'Go to the start',
    retry: 'Try again',
    broken: {
      title: 'This link is incomplete',
      text: 'Ask the person to copy and send the whole link again.',
    },
    elsewhere: {
      title: 'The conversation is open in another tab',
      text: 'For safety, it only works in one place at a time.',
      action: 'Use it here',
    },
    replaced: {
      title: 'The conversation was opened somewhere else',
      text: 'For safety, it only works in one place at a time.',
      action: 'Use it here',
    },
    missing: {
      title: 'This conversation already evaporated',
      text: 'Nothing of it is left on this device.',
    },
    unreachable: {
      title: 'The server could not be reached',
      text: 'Check your connection. The conversation stays on this device for up to an hour.',
    },
    failed: {
      title: 'Something went wrong here',
      text: 'Reloading usually fixes it. No message ever leaves the device without being encrypted.',
      action: 'Reload',
    },
    unsupported: {
      title: 'This browser is too old',
      text: 'Update it or use a recent version of Chrome, Edge, Firefox or Safari.',
    },
  },

  settings: {
    language: 'Switch to Portuguese',
    toNight: 'Use the night theme',
    toDay: 'Use the day theme',
    mute: 'Turn sounds off',
    unmute: 'Turn sounds on',
  },
};
