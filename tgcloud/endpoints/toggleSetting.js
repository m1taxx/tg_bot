import { getUserById, toggleUserSetting } from '../lib/db_helpers.js';

const MAP = {
  deleted: 'notifyDeleted',
  edited: 'notifyEdited',
  bulk: 'notifyBulkDelete',
  profile: 'notifyProfileChange',
  selfDeleted: 'notifySelfDeleted',
};

/**
 * Toggles a user's notification setting from the Mini App and returns updated flags.
 * Called via: Telegram.WebApp.Serverless.call('toggleSetting', { key: 'deleted' | 'edited' | 'bulk' | 'profile' })
 */
export default async function (input, ctx) {
  const userId = ctx.initData?.user?.id;
  const fieldKey = MAP[input?.key];
  if (!userId || !fieldKey) {
    return { ok: false };
  }

  const updated = (await toggleUserSetting(userId, fieldKey)) || (await getUserById(userId));
  if (!updated) {
    return { ok: false };
  }

  return {
    ok: true,
    settings: {
      deleted: updated.notifyDeleted !== 0,
      edited: updated.notifyEdited !== 0,
      bulk: updated.notifyBulkDelete !== 0,
      profile: updated.notifyProfileChange !== 0,
      selfDeleted: updated.notifySelfDeleted === 1,
    },
  };
}
