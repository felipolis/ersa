// First-visit guide: four ideas that make the picture readable. Opens again
// from "Como ler" in the top bar.
import { Columns3, MousePointerClick, Play, Send, X } from 'lucide-react';
import { player } from '../playback/player.ts';

const KEY = 'ersa-viewer-intro-seen';

export function introSeen(): boolean {
  return localStorage.getItem(KEY) === '1';
}

const IDEAS = [
  {
    icon: Columns3,
    title: 'Você de um lado, a outra pessoa do outro',
    text: 'No meio fica o servidor: a porta de entrada, os três serviços e a memória. Ele carrega tudo e não consegue ler nada.',
  },
  {
    icon: Send,
    title: 'Cada bolinha é uma mensagem',
    text: 'Uma peça manda algo para outra. A cor diz o tipo: pedido, conteúdo trancado, trabalho com chaves, algo apagado, ataque. A lista de cores fica em Opções.',
  },
  {
    icon: Play,
    title: 'Uma história em capítulos',
    text: 'O fluxo para no começo de cada capítulo e a legenda embaixo explica cada passo. Palavras sublinhadas mostram o significado ao passar o mouse.',
  },
  {
    icon: MousePointerClick,
    title: 'Clique em qualquer peça',
    text: 'Você vê o que ela faz e o que chegou nela. No servidor aparece lado a lado o que ele enxerga e o que aquilo é de verdade.',
  },
];

export function HowToRead({ onClose }: { onClose: () => void }) {
  const close = (start: boolean) => {
    localStorage.setItem(KEY, '1');
    onClose();
    if (start) player.selectFlow('create-invite', false);
  };
  return (
    <div className="overlay">
      <button
        type="button"
        className="scrim scrim-clear"
        aria-label="Fechar"
        onClick={() => close(false)}
      />
      <div className="intro" role="dialog" aria-modal="true" aria-labelledby="intro-title">
        <button
          type="button"
          className="icon-btn intro-close"
          onClick={() => close(false)}
          aria-label="Fechar"
        >
          <X size={16} />
        </button>
        <div className="intro-kicker">Como ler esta tela</div>
        <h2 id="intro-title">Veja uma conversa que o servidor não consegue ler</h2>
        <p className="intro-lead">
          O Ersa é um chat descartável entre duas pessoas, sem cadastro e sem histórico. Escolha uma
          ação, como mandar uma mensagem, e acompanhe cada passo. Vale ver também os ataques: eles
          mostram por que cada peça existe.
        </p>
        <div className="intro-grid">
          {IDEAS.map(({ icon: Icon, title, text }) => (
            <div key={title} className="intro-card">
              <span className="intro-icon">
                <Icon size={18} />
              </span>
              <b>{title}</b>
              <p>{text}</p>
            </div>
          ))}
        </div>
        <div className="intro-actions">
          <button type="button" className="primary-btn" onClick={() => close(true)}>
            <Play size={15} /> Começar por “Você cria um convite”
          </button>
          <button type="button" className="ghost-btn" onClick={() => close(false)}>
            Explorar sozinho
          </button>
        </div>
      </div>
    </div>
  );
}
