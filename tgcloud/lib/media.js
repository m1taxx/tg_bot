import { api } from 'sdk';

/**
 * Extracts normalized { mediaType, fileId } from a Telegram Message object.
 */
export function extractMedia(message) {
  if (!message) return { mediaType: null, fileId: null };

  if (Array.isArray(message.photo) && message.photo.length > 0) {
    const largest = message.photo[message.photo.length - 1];
    return { mediaType: 'photo', fileId: largest.file_id };
  }
  if (message.video?.file_id) {
    return { mediaType: 'video', fileId: message.video.file_id };
  }
  if (message.voice?.file_id) {
    return { mediaType: 'voice', fileId: message.voice.file_id };
  }
  if (message.video_note?.file_id) {
    return { mediaType: 'video_note', fileId: message.video_note.file_id };
  }
  if (message.audio?.file_id) {
    return { mediaType: 'audio', fileId: message.audio.file_id };
  }
  if (message.animation?.file_id) {
    return { mediaType: 'animation', fileId: message.animation.file_id };
  }
  if (message.document?.file_id) {
    return { mediaType: 'document', fileId: message.document.file_id };
  }
  if (message.sticker?.file_id) {
    return { mediaType: 'sticker', fileId: message.sticker.file_id };
  }
  return { mediaType: null, fileId: null };
}

async function sendMediaByFileId(chatId, mediaType, fileId, captionOpts = null) {
  const base = captionOpts ? { ...captionOpts } : { chat_id: chatId };
  if (mediaType === 'photo') return api.sendPhoto({ ...base, photo: fileId });
  if (mediaType === 'video') return api.sendVideo({ ...base, video: fileId });
  if (mediaType === 'audio') return api.sendAudio({ ...base, audio: fileId });
  if (mediaType === 'animation') return api.sendAnimation({ ...base, animation: fileId });
  if (mediaType === 'document') return api.sendDocument({ ...base, document: fileId });
  if (mediaType === 'voice') return api.sendVoice({ ...base, voice: fileId });
  if (mediaType === 'video_note') return api.sendVideoNote({ chat_id: chatId, video_note: fileId });
  if (mediaType === 'sticker') return api.sendSticker({ chat_id: chatId, sticker: fileId });
}

/**
 * Sends a notification text + optional media attachment by file_id.
 * For protected/disappearing media where sending by file_id fails, falls back
 * to downloading bytes via getFile and re-uploading as a fresh file when supported.
 */
export async function sendAlertWithMedia(chatId, textHtml, mediaType, fileId, mediaFailedText) {
  if (!mediaType || !fileId) {
    return api.sendMessage({
      chat_id: chatId,
      text: textHtml,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    });
  }

  // Telegram caption limit is 1024 chars; send text separately when longer.
  const canAttachCaption =
    ['photo', 'video', 'audio', 'animation', 'document', 'voice'].includes(mediaType) &&
    textHtml.length <= 1000;

  let textSent = false;
  try {
    if (canAttachCaption) {
      return await sendMediaByFileId(chatId, mediaType, fileId, {
        chat_id: chatId,
        caption: textHtml,
        parse_mode: 'HTML',
      });
    }

    // For video_note, sticker, or long captions: send text first, then media.
    await api.sendMessage({
      chat_id: chatId,
      text: textHtml,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    });
    textSent = true;
    return await sendMediaByFileId(chatId, mediaType, fileId, null);
  } catch (err) {
    // Fallback: download raw file via getFile and re-upload (bypasses SelfDestructingPhoto / file_id reuse blocks)
    if (typeof api.__reuploadByFileId === 'function') {
      try {
        return await api.__reuploadByFileId(
          mediaType,
          chatId,
          fileId,
          canAttachCaption && !textSent ? textHtml : null,
          'HTML'
        );
      } catch (reuploadErr) {
        console.warn(
          'Media forward failed (file_id & re-upload):',
          mediaType,
          err?.error_code || '',
          err?.description || err?.message || err,
          '| re-upload:',
          reuploadErr?.error_code || '',
          reuploadErr?.description || reuploadErr?.message || reuploadErr
        );
      }
    } else {
      console.warn(
        'Media forward failed:',
        mediaType,
        err?.error_code || '',
        err?.description || err?.message || err
      );
    }

    if (textSent) {
      await api.sendMessage({
        chat_id: chatId,
        text: mediaFailedText,
        parse_mode: 'HTML',
      }).catch(() => {});
    } else {
      await api.sendMessage({
        chat_id: chatId,
        text: `${textHtml}\n\n${mediaFailedText}`,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      });
    }
  }
}
