// A certificate for this machine, signed by an authority that only exists here.
import { X509Certificate } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { Bao } from './client.ts';

const FOLDER = new URL('../generated/certificates/', import.meta.url);
const CERTIFICATE = new URL('ersa.pem', FOLDER);
const DAY_MS = 24 * 60 * 60 * 1000;

interface Issued {
  data: { certificate: string; issuing_ca: string; private_key: string };
}

export async function prepareCertificates(bao: Bao, address: string): Promise<void> {
  if (stillServes(address)) return;
  await bao.enable('mounts', 'pki');
  await bao.write('sys/mounts/pki/tune', { max_lease_ttl: '8760h' });
  await bao.write('pki/root/generate/internal', {
    common_name: 'Ersa on this machine',
    ttl: '8760h',
  });
  await bao.write('pki/roles/gateway', {
    allowed_domains: ['localhost'],
    allow_bare_domains: true,
    allow_ip_sans: true,
    key_type: 'ec',
    key_bits: 256,
    max_ttl: '8000h',
  });
  const { data } = await bao.write<Issued>('pki/issue/gateway', {
    common_name: 'localhost',
    ip_sans: ['127.0.0.1', address].join(','),
    ttl: '8000h',
  });
  mkdirSync(FOLDER, { recursive: true });
  writeFileSync(CERTIFICATE, `${data.certificate}\n${data.issuing_ca}\n`);
  writeFileSync(new URL('ersa-key.pem', FOLDER), `${data.private_key}\n`);
  writeFileSync(new URL('authority.pem', FOLDER), `${data.issuing_ca}\n`);
}

function stillServes(address: string): boolean {
  if (!existsSync(CERTIFICATE)) return false;
  const certificate = new X509Certificate(readFileSync(CERTIFICATE));
  const lasts = certificate.validToDate.getTime() - Date.now() > 7 * DAY_MS;
  return lasts && certificate.checkIP(address) !== undefined;
}
