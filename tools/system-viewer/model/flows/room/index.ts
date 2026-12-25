import checkPictures from './check-pictures.ts';
import createInvite from './create-invite.ts';
import openInvite from './open-invite.ts';

export const flows = [createInvite, openInvite, checkPictures];
