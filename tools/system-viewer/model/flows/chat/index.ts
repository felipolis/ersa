import changeKeys from './change-keys.ts';
import sendFile from './send-file.ts';
import sendMessage from './send-message.ts';

export const flows = [sendMessage, sendFile, changeKeys];
