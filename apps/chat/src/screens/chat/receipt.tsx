import type { Receipts } from '@ersa/vault';
import { Clock3, Droplet, Droplets } from 'lucide-react';
import { useLanguage } from '../../language/use-language.ts';

export type ReceiptState = 'waiting' | 'sent' | 'delivered' | 'seen';

export function receiptOf(message: number, { sent, delivered, seen }: Receipts): ReceiptState {
  if (message <= seen) return 'seen';
  if (message <= delivered) return 'delivered';
  return message <= sent ? 'sent' : 'waiting';
}

const ICONS = { waiting: Clock3, sent: Droplet, delivered: Droplets, seen: Droplets };

/** One drop left, two drops arrived, and they fill up when somebody saw the message. */
export function Receipt({ state }: { state: ReceiptState }) {
  const { chat } = useLanguage();
  const Icon = ICONS[state];
  return (
    <span role="img" aria-label={chat.receipts[state]} title={chat.receipts[state]}>
      <Icon
        size={15}
        strokeWidth={2.5}
        aria-hidden
        className={state === 'seen' ? 'fill-dew text-dew-edge' : 'text-muted'}
      />
    </span>
  );
}
