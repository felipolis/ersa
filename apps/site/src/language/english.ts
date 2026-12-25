import type { Language } from './portuguese.ts';

export const english: Language = {
  locale: 'en',
  other: { label: 'Português', href: '/' },
  title: 'Ersa: conversations that vanish like dew',
  description:
    'A chat for two people, with no account and no history, and post-quantum end-to-end encryption.',
  start: 'Start a conversation',

  hero: {
    title: 'Conversations that vanish like dew',
    lead: 'A chat for just two people. No account, no history, and not even we can read it.',
    more: 'See how it works',
  },

  steps: {
    title: 'Three steps and you are in',
    items: {
      link: {
        title: 'You send a link',
        text: 'Any way you like. It works for one person, one time.',
      },
      code: {
        title: 'Say a code out loud',
        text: 'Six digits, on a call or in person. If somebody steals the link, they stop here.',
      },
      dew: {
        title: 'Talk, and then it evaporates',
        text: 'In 24 hours everything is gone from both devices. Or right away, if either of you wants.',
      },
    },
  },

  envelope: {
    title: 'Write something. See what the server gets.',
    lead: 'Short or long, a message leaves the device in encrypted envelopes, all of the same size.',
    label: 'Your message',
    example: 'I get there at 8, meet me at the square',
    mine: 'What you write',
    theirs: 'What the server sees',
    size: '4,096 bytes, always',
    note: 'This demonstration really encrypts, here in your browser, with a key that never leaves it.',
  },

  protection: {
    title: 'What Ersa is made of',
    items: {
      quantum: {
        title: 'Resists quantum computers',
        text: 'Whoever records the conversation today will not be able to open it twenty years from now. The key exchange joins X25519 with ML-KEM-768, the NIST post-quantum standard.',
      },
      keys: {
        title: 'Keys that never sit still',
        text: 'They change every 50 messages or 10 minutes, with the MLS protocol.',
      },
      files: {
        title: 'Photos and files up to 100 MB',
        text: 'They pass encrypted, piece by piece, without stopping on any disk. Photos lose the place and the date where they were taken.',
      },
      calls: {
        title: 'Voice and video too',
        text: 'Encrypted frame by frame. And the other person does not find out your internet address.',
      },
    },
  },

  limits: {
    title: 'What not even Ersa can prevent',
    items: [
      'The other person can photograph the screen. Talk to people you trust.',
      'A device with a virus shows everything to whoever controls it, before any encryption.',
      'The server knows that two internet addresses talked. It does not know who they are or what they said.',
    ],
  },

  questions: {
    title: 'Questions everybody asks',
    items: [
      {
        question: 'Do I need an account, or to install something?',
        answer:
          'No. It opens in the browser of a phone or a computer, and the link is all the other person needs.',
      },
      {
        question: 'What if I close the page by accident?',
        answer:
          'Open Ersa again on the same device and go back to where you were. The conversation waits for you for up to an hour.',
      },
      {
        question: 'What if somebody gets the code wrong?',
        answer:
          'There are three tries. After that the invite destroys itself, and you make another.',
      },
      {
        question: 'Can there be more than two people?',
        answer: 'No. A conversation has two seats, and both are locked as soon as you two are in.',
      },
      {
        question: 'Can a conversation be recovered?',
        answer: 'No, not even by us. The keys only exist on the two devices, and go away with it.',
      },
    ],
  },

  goodbye: {
    title: 'The sun is about to rise',
    text: 'Say what you need to say. Tomorrow there is nothing left.',
  },

  lost: {
    title: 'There is nothing here',
    text: 'If there was, it has evaporated.',
    home: 'Go to the beginning',
  },
};
