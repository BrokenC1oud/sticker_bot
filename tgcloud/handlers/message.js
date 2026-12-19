// handlers/message.js — runs on each `message` update. The file name is the
// Telegram update type; the platform calls the default export with the matching
// payload (here, a Message). The full update is available as `ctx.update`.

import { api } from 'sdk';
import {
  buildStickerSetControlMessage,
  extractStandaloneCustomEmojiIds,
  extractStickerSetNames,
  replyStickerAsImage,
  sendStickerSetPage,
} from '../lib/sticker.js';

const HELP_TEXT = [
  '发给我任意表情包（贴纸）或贴纸包链接，我会自动回复对应的图片：',
  '• 静态贴纸：回复原图',
  '• 动态/视频贴纸：回复静态预览图',
  '• 自定义表情（Premium Emoji）：直接发送即可提取图片',
  '• 贴纸包链接（t.me/addstickers/... 或 t.me/addemoji/...）：按批打包回复图片',
].join('\n');

/**
 * @param {TgMessage} message
 * @param {TgHandlerContext} _ctx
 */
export default async function (message, _ctx) {
  const chatId = message.chat.id;

  // 1. Handle standard stickers (static, animated, video).
  if (message.sticker != null) {
    await replyStickerAsImage(chatId, message.message_id, message.sticker);
    return;
  }

  // 2. Handle sticker set / custom emoji pack links.
  const stickerSetNames = extractStickerSetNames(message);
  if (stickerSetNames.length > 0) {
    for (const setName of stickerSetNames) {
      const result = await sendStickerSetPage(chatId, message.message_id, setName, 0);
      if (!result) continue;

      const control = buildStickerSetControlMessage(result);
      await api.sendMessage({
        chat_id: chatId,
        text: control.text,
        link_preview_options: { is_disabled: true },
        ...(control.reply_markup ? { reply_markup: control.reply_markup } : {}),
      });
    }
    return;
  }

  // 3. Handle messages containing only custom emojis.
  const customEmojiIds = extractStandaloneCustomEmojiIds(message);
  if (customEmojiIds.length > 0) {
    const stickers = await api.getCustomEmojiStickers({
      custom_emoji_ids: customEmojiIds,
    });
    for (const sticker of stickers) {
      await replyStickerAsImage(chatId, message.message_id, sticker);
    }
    return;
  }

  // 4. Handle /start and /help commands.
  const text = message.text?.trim() ?? '';
  if (/^\/(start|help)(@\w+)?(\s|$)/.test(text)) {
    await api.sendMessage({
      chat_id: chatId,
      text: HELP_TEXT,
    });
    return;
  }

  // 5. In private chats, gently remind the user to send a sticker or pack link.
  //    In group chats, stay silent on regular messages.
  if (message.chat.type === 'private') {
    await api.sendMessage({
      chat_id: chatId,
      text: '请直接发送表情包（贴纸）或贴纸包链接（t.me/addstickers/...），我会为你回复对应的图片。',
    });
  }
}
