import { deleteChatData } from '../lib/db_helpers.js';

/**
 * Deletes saved messages, media files, and contact profile for a single chatId
 * strictly scoped to the authenticated ownerUserId.
 * Preserves subscription, bot connection, and VIP status.
 */
export default async function (input, ctx) {
  const userId = ctx.initData?.user?.id;
  if (!userId) {
    return { ok: false, error: 'unauthorized' };
  }

  const chatId = Number(input?.chatId);
  if (!Number.isFinite(chatId) || chatId === 0) {
    return { ok: false, error: 'invalid_chat_id' };
  }

  const result = await deleteChatData(userId, chatId);
  return {
    ok: true,
    chatId,
    deletedMessages: result.deletedMessages || 0,
  };
}
