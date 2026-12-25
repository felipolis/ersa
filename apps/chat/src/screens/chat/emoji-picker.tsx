import { useLanguage } from '../../language/use-language.ts';

const EMOJI = [
  '😀 😄 😂 🤣 😊 😇 🙂 😉 😍 🥰 😘 😋 😜 🤪 🤗 🤔 🤫 😐 🙄 😏 😴 🥱 😷 🤒',
  '🥳 😎 🤓 😮 😳 🥺 😢 😭 😱 😡 🤯 😬 💀 👻 🤖 💩 🙈 🙉 🙊 🐶 🐱 🦊 🐸 🦄',
  '👍 👎 👌 ✌️ 🤞 🤟 👋 🙏 👏 🙌 💪 🫶 ❤️ 🧡 💛 💚 💙 💜 🖤 💔 💯 ✨ 🔥 🎉',
  '☀️ 🌙 ⭐ ☁️ 💧 🌊 🌈 ❄️ 🌸 🍀 🍎 🍕 🍔 🍿 🍩 🍫 ☕ 🍺 🍷 🎂 ⚽ 🎮 🎵 🚀',
].flatMap((row) => row.split(' '));

interface Props {
  onChoose: (emoji: string) => void;
  onClose: () => void;
}

export function EmojiPicker({ onChoose, onClose }: Props) {
  const { chat } = useLanguage();
  return (
    <div
      role="toolbar"
      aria-label={chat.emoji}
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
      className="card absolute right-3 bottom-full grid max-h-64 w-[min(22rem,calc(100vw-1.5rem))] animate-rise grid-cols-8 overflow-y-auto p-2.5 sm:right-[max(1.25rem,calc(50%-28rem))]"
    >
      {EMOJI.map((emoji) => (
        <button
          key={emoji}
          type="button"
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => onChoose(emoji)}
          className="grid aspect-square place-items-center rounded-small text-2xl hover:bg-raised"
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}
