// handlers/callback_query.js — handles inline button clicks (sticker set pagination).

import { api, BotApiError } from 'sdk';
import {
  buildStickerSetControlMessage,
  extractStickerSetNamesFromText,
  sendStickerSetPage,
  STICKER_SET_CALLBACK_PREFIX,
} from '../lib/sticker.js';

/**
 * @param {TgCallbackQuery} callbackQuery
 * @param {TgHandlerContext} _ctx
 */
export default async function (callbackQuery, _ctx) {
  const data = callbackQuery.data ?? '';
  if (!data.startsWith(STICKER_SET_CALLBACK_PREFIX)) {
    await api.answerCallbackQuery({ callback_query_id: callbackQuery.id });
    return;
  }

  const offset = Number.parseInt(data.slice(STICKER_SET_CALLBACK_PREFIX.length), 10);
  const msg = callbackQuery.message;

  if (!Number.isFinite(offset) || offset < 0 || !msg || !('text' in msg) || !msg.text) {
    await api.answerCallbackQuery({
      callback_query_id: callbackQuery.id,
      text: '无法读取贴纸包信息，请重新发送链接。',
      show_alert: true,
    });
    return;
  }

  const [setName] = extractStickerSetNamesFromText(msg.text);
  if (!setName) {
    await api.answerCallbackQuery({
      callback_query_id: callbackQuery.id,
      text: '未找到贴纸包链接，请重新发送。',
      show_alert: true,
    });
    return;
  }

  await api.answerCallbackQuery({
    callback_query_id: callbackQuery.id,
    text: '正在加载下一批图片...',
  });

  const chatId = msg.chat.id;
  const result = await sendStickerSetPage(chatId, undefined, setName, offset);
  if (!result) return;

  const control = buildStickerSetControlMessage(result);
  try {
    await api.editMessageText({
      chat_id: chatId,
      message_id: msg.message_id,
      text: control.text,
      link_preview_options: { is_disabled: true },
      ...(control.reply_markup ? { reply_markup: control.reply_markup } : {}),
    });
  } catch (err) {
    // Ignore "message is not modified" or already-deleted message errors.
    if (!(err instanceof BotApiError) || err.code !== 400) {
      throw err;
    }
  }
}
