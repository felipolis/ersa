// What the page tells the media worker about each track.
export interface Side {
  direction: 'send' | 'receive';
  media: 'audio' | 'video';
}
