// One call, from the click to the end. The addresses and descriptions travel inside the
// conversation, and everything goes through our relay, so nobody learns the other's address.
import type { CallView } from '@ersa/vault';
import { startWorker } from '../browser/workers.ts';
import type { CallSignal } from '../conversation/channel.ts';
import type { Conversation } from '../conversation/conversation.ts';
import type { Side } from './side.ts';
import mediaUrl from './worker/media.ts?worker&url';

/** How long a call may stay without connection before we give up. */
const RECOVERY_MS = 25_000;
const RESTART_MS = 4000;

export type CallState = 'waiting' | 'connecting' | 'connected' | 'reconnecting';

export interface CallScreen {
  state: CallState;
  microphone: boolean;
  camera: boolean;
  /** Which camera of a phone is in use. */
  facing: 'user' | 'environment';
  local: MediaStream | undefined;
  remote: MediaStream | undefined;
  trouble: 'microphone' | 'camera' | undefined;
}

export const canCall = () =>
  'RTCRtpScriptTransform' in globalThis && navigator.mediaDevices !== undefined;

export class Call {
  readonly #conversation: Conversation;
  readonly #offers: boolean;
  readonly #worker: Worker;
  readonly #listeners = new Set<() => void>();
  readonly #stopHearing: () => void;
  readonly #early: Exclude<CallSignal, { kind: 'call-access' }>[] = [];
  readonly #local = new MediaStream();
  readonly #remote = new MediaStream();
  readonly #ready: Promise<void>;
  #peer: RTCPeerConnection | undefined;
  #answered = false;
  #ended = false;
  #described = false;
  #candidates: RTCIceCandidateInit[] = [];
  #restart: ReturnType<typeof setTimeout> | undefined;
  #giveUp: ReturnType<typeof setTimeout> | undefined;
  #screen: CallScreen;

  constructor(conversation: Conversation, { mine, video }: Pick<CallView, 'mine' | 'video'>) {
    this.#conversation = conversation;
    this.#offers = mine;
    this.#screen = {
      state: 'waiting',
      microphone: true,
      camera: video,
      facing: 'user',
      local: undefined,
      remote: undefined,
      trouble: undefined,
    };
    this.#worker = startWorker(mediaUrl);
    const { port1, port2 } = new MessageChannel();
    this.#worker.postMessage(port1, [port1]);
    conversation.connectMedia(port2);
    this.#stopHearing = conversation.onSignal((signal) => void this.#hear(signal));
    // Whoever calls shows up at once; whoever is called only after answering.
    this.#ready = mine ? this.#openDevices() : Promise.resolve();
  }

  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  readonly screen = (): CallScreen => this.#screen;

  /** The other person picked up, or we did. */
  answer(): void {
    if (this.#answered) return;
    this.#answered = true;
    this.#show({ state: 'connecting' });
    this.#giveUp = setTimeout(() => this.#fail(), RECOVERY_MS);
    this.#conversation.tell({ kind: 'ask-call-access' });
  }

  end(): void {
    this.#ended = true;
    clearTimeout(this.#restart);
    clearTimeout(this.#giveUp);
    this.#stopHearing();
    for (const track of this.#local.getTracks()) track.stop();
    this.#peer?.close();
    this.#worker.terminate();
    this.#listeners.clear();
  }

  async toggleMicrophone(): Promise<void> {
    const microphone = !this.#screen.microphone;
    const [track] = this.#local.getAudioTracks();
    if (track) track.enabled = microphone;
    else if (microphone && !(await this.#open('microphone'))) return;
    this.#show({ microphone });
    this.#tellMedia();
  }

  async toggleCamera(): Promise<void> {
    if (this.#screen.camera) {
      // Off for real: the light of the camera goes out.
      this.#close('video');
      this.#show({ camera: false });
    } else if (await this.#open('camera')) {
      this.#show({ camera: true });
    }
    this.#tellMedia();
  }

  async turnCamera(): Promise<void> {
    this.#show({ facing: this.#screen.facing === 'user' ? 'environment' : 'user' });
    this.#close('video');
    this.#show({ camera: await this.#open('camera') });
    this.#tellMedia();
  }

  #show(change: Partial<CallScreen>): void {
    this.#screen = { ...this.#screen, ...change };
    for (const listener of this.#listeners) listener();
  }

  #tellMedia(): void {
    const { microphone, camera } = this.#screen;
    this.#conversation.tell({ kind: 'call-media', microphone, camera });
  }

  #fail(): void {
    this.#conversation.tell({ kind: 'hang-up', reason: 'failed' });
  }

  async #openDevices(): Promise<void> {
    const microphone = await this.#open('microphone');
    const camera = this.#screen.camera && (await this.#open('camera'));
    const refused = microphone !== this.#screen.microphone || camera !== this.#screen.camera;
    this.#show({ microphone, camera });
    if (refused) this.#tellMedia();
  }

  /** False when the person, or the device, says no. The call goes on without it. */
  async #open(device: 'microphone' | 'camera'): Promise<boolean> {
    const wanted: MediaStreamConstraints =
      device === 'microphone'
        ? { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }
        : {
            video: {
              facingMode: this.#screen.facing,
              width: { ideal: 1280 },
              height: { ideal: 720 },
              frameRate: { ideal: 30, max: 30 },
            },
          };
    try {
      const [track] = (await navigator.mediaDevices.getUserMedia(wanted)).getTracks();
      if (!track) return false;
      if (this.#ended) {
        track.stop();
        return false;
      }
      this.#local.addTrack(track);
      await this.#sender(track.kind)?.replaceTrack(track);
      this.#show({ local: new MediaStream(this.#local.getTracks()), trouble: undefined });
      return true;
    } catch {
      this.#show({ trouble: device });
      return false;
    }
  }

  #close(kind: 'audio' | 'video'): void {
    for (const track of this.#local.getTracks().filter((track) => track.kind === kind)) {
      track.stop();
      this.#local.removeTrack(track);
    }
    void this.#sender(kind)?.replaceTrack(null);
    this.#show({ local: new MediaStream(this.#local.getTracks()) });
  }

  #sender(kind: string): RTCRtpSender | undefined {
    const transceivers = this.#peer?.getTransceivers() ?? [];
    return transceivers.find(({ receiver }) => receiver.track.kind === kind)?.sender;
  }

  async #hear(signal: CallSignal): Promise<void> {
    if (signal.kind === 'call-access') return this.#connect(signal);
    // The other side may be faster than our own request for access.
    if (this.#peer) await this.#follow(signal);
    else this.#early.push(signal);
  }

  async #connect(access: Extract<CallSignal, { kind: 'call-access' }>): Promise<void> {
    if (!this.#offers) await this.#openDevices();
    await this.#ready;
    if (this.#ended || this.#peer) return;
    const { urls, username, credential } = access;
    const peer = new RTCPeerConnection({
      iceServers: [{ urls, username, credential }],
      iceTransportPolicy: 'relay',
      bundlePolicy: 'max-bundle',
    });
    this.#peer = peer;
    peer.onicecandidate = ({ candidate }) => {
      if (!candidate?.candidate) return;
      this.#conversation.tell({
        kind: 'call-candidate',
        candidate: candidate.candidate,
        mid: candidate.sdpMid ?? '',
        line: candidate.sdpMLineIndex ?? 0,
      });
    };
    peer.ontrack = ({ track, receiver }) => {
      this.#protect(receiver, { direction: 'receive', media: track.kind as Side['media'] });
      this.#remote.addTrack(track);
      this.#show({ remote: new MediaStream(this.#remote.getTracks()) });
    };
    peer.onconnectionstatechange = () => this.#noteConnection(peer.connectionState);

    if (this.#offers) {
      // Both places exist from the start, so turning a camera on later changes nothing else.
      for (const kind of ['audio', 'video'] as const) {
        peer.addTransceiver(kind, { direction: 'sendrecv' });
      }
      await this.#prepareSenders();
      await this.#describe();
    }
    for (const signal of this.#early.splice(0)) await this.#follow(signal);
  }

  async #follow(signal: Exclude<CallSignal, { kind: 'call-access' }>): Promise<void> {
    const peer = this.#peer;
    if (!peer) return;
    try {
      if (signal.kind === 'call-candidate') {
        const { candidate, mid, line } = signal;
        const found = { candidate, sdpMid: mid, sdpMLineIndex: line };
        if (this.#described) await peer.addIceCandidate(found);
        else this.#candidates.push(found);
        return;
      }
      await peer.setRemoteDescription({ type: signal.offer ? 'offer' : 'answer', sdp: signal.sdp });
      this.#described = true;
      for (const found of this.#candidates.splice(0)) await peer.addIceCandidate(found);
      if (signal.offer) {
        for (const transceiver of peer.getTransceivers()) transceiver.direction = 'sendrecv';
        await this.#prepareSenders();
        await this.#describe();
      }
    } catch (error) {
      // What the other side sent does not fit: the time to give up takes care of it.
      console.warn(error);
    }
  }

  async #prepareSenders(): Promise<void> {
    for (const transceiver of this.#peer?.getTransceivers() ?? []) {
      const media = transceiver.receiver.track.kind as Side['media'];
      prefer(transceiver, media);
      this.#protect(transceiver.sender, { direction: 'send', media });
      const track = this.#local.getTracks().find(({ kind }) => kind === media);
      if (track) await transceiver.sender.replaceTrack(track);
    }
  }

  async #describe(options?: RTCOfferOptions): Promise<void> {
    const peer = this.#peer;
    if (!peer) return;
    await peer.setLocalDescription(options && (await peer.createOffer(options)));
    const { type, sdp } = peer.localDescription ?? {};
    if (sdp) this.#conversation.tell({ kind: 'describe-call', offer: type === 'offer', sdp });
  }

  /** Nothing leaves or gets in without going through the cipher. */
  #protect(end: RTCRtpSender | RTCRtpReceiver, side: Side): void {
    if (!end.transform) end.transform = new RTCRtpScriptTransform(this.#worker, side);
  }

  #noteConnection(state: RTCPeerConnectionState): void {
    if (this.#ended) return;
    if (state === 'connected') {
      clearTimeout(this.#restart);
      clearTimeout(this.#giveUp);
      this.#show({ state: 'connected' });
      return;
    }
    if (state !== 'disconnected' && state !== 'failed') return;
    if (this.#screen.state === 'connected') {
      this.#show({ state: 'reconnecting' });
      this.#giveUp = setTimeout(() => this.#fail(), RECOVERY_MS);
    }
    if (!this.#offers) return;
    // Changed networks: a new path is found without ending the call.
    clearTimeout(this.#restart);
    const wait = state === 'failed' ? 0 : RESTART_MS;
    this.#restart = setTimeout(() => void this.#describe({ iceRestart: true }), wait);
  }
}

/** The cipher leaves readable the first bytes of VP8 and Opus, and only of those. */
function prefer(transceiver: RTCRtpTransceiver, media: Side['media']): void {
  const wanted = media === 'video' ? /\/(vp8|rtx)$/i : /\/opus$/i;
  const all = RTCRtpReceiver.getCapabilities(media)?.codecs ?? [];
  transceiver.setCodecPreferences(all.filter(({ mimeType }) => wanted.test(mimeType)));
}
