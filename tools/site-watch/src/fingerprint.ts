// node src/fingerprint.ts <folder> : prints the fingerprint of what is about to be published.
import { fingerprint } from './files.ts';

const [folder] = process.argv.slice(2);
if (!folder) throw new Error('Which folder?');
console.log(JSON.stringify(await fingerprint(folder), null, 2));
