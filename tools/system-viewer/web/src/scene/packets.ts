// The WebGL layer on top of the SVG map: packets with trails, tags that keep
// their size at any zoom, pulses where a packet lands, and a ring on the pieces
// that are working right now. On dark the packets glow (additive light); on
// light they are drawn as ink, since light added to white disappears.
import { Application, type BLEND_MODES, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import type { Effect } from '../../../model/schema.ts';
import type { Layout, Rect } from '../layout/layout.ts';
import type { TimedStep } from '../playback/schedule.ts';
import { travelProgress } from '../playback/schedule.ts';
import { hexToNumber, paletteOf, type ThemeName } from '../theme.ts';
import type { Camera } from './camera.ts';
import { pointAt } from './geometry.ts';

export interface ActivePacket {
  entry: TimedStep;
  time: number;
  runId: number;
}

const TRAIL = 14;
const TRAIL_GAP_MS = 22;
const PULSE_MS = 700;
const TAG_FONT = 'Inter Variable, Inter, system-ui, sans-serif';
const TAG_H = 24;
const TAG_PAD = 10;
/** Space a tag keeps from the sides of the window. */
const TAG_MARGIN = 8;

function glowTexture(size: number, stops: [number, string][]): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(canvas);
}

/** Short text a landing packet leaves floating over its target. */
export function effectBadge(effect: Effect | undefined): string | null {
  if (!effect) return null;
  switch (effect.type) {
    case 'memory':
      return `${effect.op.toUpperCase()} ${effect.key}`;
    case 'checks':
      return `${effect.checks.length} pontos conferidos`;
    case 'crypto':
      return `🔒 ${effect.op}`;
    case 'erased':
      return 'apagado de verdade';
    case 'blind':
      return `vê só: ${effect.sees}`;
  }
}

class Pool<T extends Container> {
  private items: T[] = [];
  private used = 0;
  private readonly parent: Container;
  private readonly make: () => T;
  constructor(parent: Container, make: () => T) {
    this.parent = parent;
    this.make = make;
  }
  get all(): readonly T[] {
    return this.items;
  }
  begin(): void {
    this.used = 0;
  }
  next(): T {
    let item = this.items[this.used];
    if (!item) {
      item = this.make();
      this.items.push(item);
      this.parent.addChild(item);
    }
    item.visible = true;
    this.used += 1;
    return item;
  }
  end(): void {
    for (let i = this.used; i < this.items.length; i += 1) this.items[i]!.visible = false;
  }
}

/** A few words on their own plate, so they read over cards, titles and lines alike. */
class Tag extends Container {
  private readonly plate = new Graphics();
  private readonly words = new Text({
    text: '',
    resolution: 3,
    style: { fontFamily: TAG_FONT, fontSize: 12, fontWeight: '600', letterSpacing: 0.2 },
  });
  private shown = '';

  constructor() {
    super();
    this.addChild(this.plate, this.words);
  }

  show(text: string, color: number, surface: number): void {
    const key = `${text}|${color}|${surface}`;
    if (key === this.shown) return;
    this.shown = key;
    this.words.text = text;
    this.words.style.fill = color;
    this.words.position.set(TAG_PAD, (TAG_H - this.words.height) / 2);
    this.plate
      .clear()
      .roundRect(0, 0, this.words.width + TAG_PAD * 2, TAG_H, TAG_H / 2)
      .fill({ color: surface })
      .stroke({ width: 1.5, color });
  }
}

export class PacketLayer {
  private app = new Application();
  private world = new Container();
  /** In screen pixels, above the world. */
  private front = new Container();
  private glow!: Texture;
  private core!: Texture;
  private heads!: Pool<Sprite>;
  private halos!: Pool<Sprite>;
  private trails!: Pool<Sprite>;
  private tags!: Pool<Tag>;
  private rings!: Graphics;
  private ready = false;
  private destroyed = false;
  private theme: ThemeName = 'dark';
  private readonly camera: Camera;

  constructor(camera: Camera) {
    this.camera = camera;
  }

  private get blend(): BLEND_MODES {
    return paletteOf(this.theme).glow ? 'add' : 'normal';
  }

  /** Repaint pooled pieces made under the other theme. */
  private applyTheme(theme: ThemeName): void {
    this.theme = theme;
    const blend = this.blend;
    this.rings.blendMode = blend;
    for (const pool of [this.trails, this.halos, this.heads])
      for (const sprite of pool.all) sprite.blendMode = blend;
  }

  async mount(host: HTMLElement): Promise<void> {
    await this.app.init({
      backgroundAlpha: 0,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      resizeTo: host,
      preference: 'webgl',
    });
    if (this.destroyed) {
      this.app.destroy(true);
      return;
    }
    host.appendChild(this.app.canvas);
    this.app.stage.addChild(this.world, this.front);

    this.glow = glowTexture(128, [
      [0, 'rgba(255,255,255,0.95)'],
      [0.18, 'rgba(255,255,255,0.55)'],
      [0.45, 'rgba(255,255,255,0.12)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
    this.core = glowTexture(32, [
      [0, 'rgba(255,255,255,1)'],
      [0.5, 'rgba(255,255,255,0.9)'],
      [1, 'rgba(255,255,255,0)'],
    ]);

    this.rings = new Graphics();
    this.rings.blendMode = this.blend;
    this.world.addChild(this.rings);

    const sprite = (texture: Texture) => () => {
      const s = new Sprite(texture);
      s.anchor.set(0.5);
      s.blendMode = this.blend;
      return s;
    };
    this.trails = new Pool(this.world, sprite(this.glow));
    this.halos = new Pool(this.world, sprite(this.glow));
    this.heads = new Pool(this.world, sprite(this.core));
    this.tags = new Pool(this.front, () => new Tag());
    this.ready = true;
  }

  /** `busy`: many flows at once (live mode); text then waits for a closer zoom. */
  render(
    packets: readonly ActivePacket[],
    layout: Layout,
    selectedStep: number | null,
    busy: boolean,
    theme: ThemeName,
  ): void {
    if (!this.ready) return;
    if (theme !== this.theme) this.applyTheme(theme);
    const palette = paletteOf(theme);
    const glow = palette.glow;
    const { camera } = this;
    this.world.position.set(camera.x, camera.y);
    this.world.scale.set(camera.k);
    // Sizes are given in screen pixels and divided by the zoom, so a packet
    // looks the same whether the whole system or one service fills the view.
    const px = 1 / camera.k;
    const showText = camera.k >= (busy ? 0.5 : 0.24);

    this.heads.begin();
    this.halos.begin();
    this.trails.begin();
    this.tags.begin();
    this.rings.clear();

    for (const { entry, time } of packets) {
      const color = hexToNumber(palette.step[entry.step.kind]);
      const target = layout.nodes.get(entry.step.to);

      if (time < entry.arrive) {
        // In flight.
        const p = pointAt(entry.curve, travelProgress(entry, time));
        const emphasis = selectedStep === null || selectedStep === entry.index ? 1 : 0.55;
        for (let i = TRAIL; i >= 1; i -= 1) {
          const t = time - i * TRAIL_GAP_MS;
          if (t < entry.start) continue;
          const q = pointAt(entry.curve, travelProgress(entry, t));
          const fade = 1 - i / (TRAIL + 1);
          const s = this.trails.next();
          s.position.set(q.x, q.y);
          s.tint = color;
          s.alpha = (glow ? 0.32 : 0.22) * fade * emphasis;
          s.scale.set(((22 * fade + 6) / 128) * px * 1.6);
        }
        const halo = this.halos.next();
        halo.position.set(p.x, p.y);
        halo.tint = color;
        halo.alpha = (glow ? 0.85 : 0.5) * emphasis;
        halo.scale.set((44 / 128) * px * 1.5);
        const head = this.heads.next();
        head.position.set(p.x, p.y);
        head.tint = glow ? 0xffffff : color;
        head.alpha = emphasis;
        head.scale.set((10 / 32) * px * 1.4);

        if (!showText) continue;
        this.tag(
          entry.step.label,
          color,
          p.x * camera.k + 10,
          p.y * camera.k - TAG_H - 10,
          emphasis,
        );
        continue;
      }

      if (!target) continue;
      const since = time - entry.arrive;
      if (since < PULSE_MS) this.pulse(target, color, since / PULSE_MS, px);
      if (time < entry.end) this.working(target, color, px);

      const text = effectBadge(entry.step.effect);
      if (text && showText && since < 1600) {
        // Sits on the top edge of the card, never over its icon or its name.
        const over = Math.min(TAG_H / 2, 12 * camera.k);
        const fade = Math.min(1, (1600 - since) / 400);
        this.tag(text, color, (target.x + 14) * camera.k, target.y * camera.k - TAG_H + over, fade);
      }
    }

    this.heads.end();
    this.halos.end();
    this.trails.end();
    this.tags.end();
  }

  /** Where it would start, in the scaled world; it moves sideways to stay whole in the window. */
  private tag(text: string, color: number, x: number, y: number, alpha: number): void {
    const { camera } = this;
    const width = this.app.screen.width;
    if (camera.x + x < 0 || camera.x + x > width) return;
    const tag = this.tags.next();
    tag.show(text, color, hexToNumber(paletteOf(this.theme).canvas.surface));
    tag.alpha = alpha;
    const right = width - tag.width - TAG_MARGIN;
    tag.position.set(Math.max(TAG_MARGIN, Math.min(camera.x + x, right)), camera.y + y);
  }

  private pulse(rect: Rect, color: number, t: number, px: number): void {
    const grow = 4 + t * 26;
    const alpha = (1 - t) ** 1.6;
    this.rings
      .roundRect(
        rect.x - grow * px,
        rect.y - grow * px,
        rect.w + grow * 2 * px,
        rect.h + grow * 2 * px,
        14 + grow * px,
      )
      .stroke({ width: 2.5 * px, color, alpha: alpha * 0.9 });
  }

  private working(rect: Rect, color: number, px: number): void {
    this.rings
      .roundRect(rect.x - 2 * px, rect.y - 2 * px, rect.w + 4 * px, rect.h + 4 * px, 16)
      .stroke({
        width: 2 * px,
        color,
        alpha: 0.95,
      });
    this.rings
      .roundRect(rect.x - 7 * px, rect.y - 7 * px, rect.w + 14 * px, rect.h + 14 * px, 20)
      .stroke({
        width: 8 * px,
        color,
        alpha: 0.12,
      });
  }

  destroy(): void {
    this.destroyed = true;
    if (this.ready) this.app.destroy(true, { children: true, texture: true });
  }
}
