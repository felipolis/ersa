import { defineFlow } from '../../nodes.ts';

export default defineFlow({
  id: 'site-tampered',
  title: 'Trocaram o código do site',
  domain: 'attacks',
  teaser: 'E se o próprio app vier alterado para copiar as mensagens?',
  summary:
    'É o ponto fraco de todo chat que roda no navegador: quem entrega o código poderia entregar um código espião. O Ersa calcula a impressão digital de cada arquivo publicado, e um vigia compara com o que o site entrega. Isso reduz o risco, mas não zera.',
  steps: [
    {
      chapter: 'O ataque',
      from: 'attacker',
      to: 'site',
      kind: 'attack',
      label: 'index.js alterado',
      detail:
        'O invasor troca o app por uma versão que mostraria as mensagens a ele antes de trancar.',
      after: [],
    },
    {
      chapter: 'O vigia percebe',
      from: 'watcher',
      to: 'site',
      kind: 'read',
      label: 'baixa como visitante',
      detail:
        'O vigia roda fora dos servidores do Ersa. Ele baixa a página e cada arquivo, como se fosse uma pessoa comum.',
    },
    {
      from: 'site',
      to: 'watcher',
      kind: 'response',
      label: 'os 29 arquivos',
      detail:
        'Ele compara cada arquivo com a impressão digital calculada na publicação. Basta uma letra diferente para não bater.',
      effect: {
        type: 'checks',
        checks: ['index.js no site: 0dE1…', 'index.js publicado: 9fK2…', 'não batem → alarme'],
      },
    },
    {
      from: 'watcher',
      to: 'site',
      kind: 'erase',
      label: 'volta à versão certa',
      detail:
        'O vigia só dá o alarme. Quem cuida do Ersa tira o arquivo do ar e publica de novo a versão certa.',
      effect: { type: 'erased', what: 'index.js alterado' },
    },
    {
      chapter: 'O que ainda escapa',
      from: 'site',
      to: 'theirscreen',
      kind: 'response',
      label: 'só para uma pessoa',
      detail:
        'Honestidade: um código espião entregue só para a outra pessoa, uma vez, escaparia do vigia. Nenhum navegador estável confere isso sozinho. Só um app instalado e assinado fecharia essa porta, e ele ainda não existe.',
    },
  ],
});
