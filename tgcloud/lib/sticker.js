import { api, BotApiError, InputFile } from 'sdk';

/** @typedef {import('@grammyjs/types').Sticker} TgSticker */
/** @typedef {import('@grammyjs/types').StickerSet} TgStickerSet */
/** @typedef {import('@grammyjs/types').MessageEntity} TgMessageEntity */
/** @typedef {import('@grammyjs/types').InlineKeyboardMarkup} TgInlineKeyboardMarkup */

const MAX_CUSTOM_EMOJIS = 5;
const MAX_STICKER_SETS_PER_MESSAGE = 2;
export const STICKER_SET_PAGE_SIZE = 10;
export const STICKER_SET_CALLBACK_PREFIX = 'ss:';

const STICKER_SET_URL_RE =
  /(?:https?:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\/(?:addstickers|addemoji)\/([A-Za-z0-9_]+)|tg:\/\/(?:addstickers|addemoji)\?set=([A-Za-z0-9_]+)/gi;

/**
 * Send image bytes as a photo, falling back to sendDocument if Telegram
 * rejects the image format (e.g. certain animated/special WebP files).
 *
 * @param {number} chatId
 * @param {number | undefined} replyToMessageId
 * @param {Uint8Array} bytes
 * @param {string} filename
 * @param {string} mimeType
 * @param {string | undefined} caption
 */
async function sendImageWithFallback(
  chatId,
  replyToMessageId,
  bytes,
  filename,
  mimeType,
  caption,
) {
  const replyParameters =
    replyToMessageId != null
      ? {
          message_id: replyToMessageId,
          allow_sending_without_reply: true,
        }
      : undefined;

  try {
    await api.sendPhoto({
      chat_id: chatId,
      photo: new InputFile(bytes, filename, { type: mimeType }),
      ...(replyParameters ? { reply_parameters: replyParameters } : {}),
      ...(caption ? { caption } : {}),
    });
  } catch (err) {
    if (!(err instanceof BotApiError) || err.code !== 400) {
      throw err;
    }

    console.warn('sendPhoto failed with 400, falling back to sendDocument', {
      description: err.description,
      filename,
    });

    await api.sendDocument({
      chat_id: chatId,
      document: new InputFile(bytes, filename, { type: mimeType }),
      ...(replyParameters ? { reply_parameters: replyParameters } : {}),
      ...(caption ? { caption } : {}),
    });
  }
}

/**
 * Download the image bytes for a sticker (full WebP for static stickers,
 * static thumbnail for animated/video stickers). Returns null if no static
 * image is available.
 *
 * @param {TgSticker} sticker
 * @returns {Promise<{ bytes: Uint8Array; filename: string; mimeType: string; isThumbnail: boolean } | null>}
 */
async function downloadStickerImage(sticker) {
  const baseName = sticker.file_unique_id || 'sticker';

  if (!sticker.is_animated && !sticker.is_video) {
    const bytes = await api.getFileContent(sticker.file_id);
    return {
      bytes,
      filename: `${baseName}.webp`,
      mimeType: 'image/webp',
      isThumbnail: false,
    };
  }

  if (sticker.thumbnail) {
    const bytes = await api.getFileContent(sticker.thumbnail.file_id);
    return {
      bytes,
      filename: `${baseName}_thumb.webp`,
      mimeType: 'image/webp',
      isThumbnail: true,
    };
  }

  return null;
}

/**
 * Download a sticker (or its static thumbnail for animated/video stickers)
 * and reply with the corresponding image.
 *
 * @param {number} chatId
 * @param {number | undefined} replyToMessageId
 * @param {TgSticker} sticker
 */
export async function replyStickerAsImage(chatId, replyToMessageId, sticker) {
  try {
    await api.sendChatAction({ chat_id: chatId, action: 'upload_photo' });
  } catch {
    // Non-critical UX hint; ignore if it fails.
  }

  const baseName = sticker.file_unique_id || 'sticker';
  const kindLabel = sticker.is_video ? '视频表情包' : '动态表情包';
  const image = await downloadStickerImage(sticker);

  if (image) {
    await sendImageWithFallback(
      chatId,
      replyToMessageId,
      image.bytes,
      image.filename,
      image.mimeType,
      image.isThumbnail ? `${kindLabel}的静态预览图` : undefined,
    );
    return;
  }

  const replyParameters =
    replyToMessageId != null
      ? {
          message_id: replyToMessageId,
          allow_sending_without_reply: true,
        }
      : undefined;

  // Fallback for video stickers without a thumbnail: send original .webm file.
  if (sticker.is_video) {
    const bytes = await api.getFileContent(sticker.file_id);
    await api.sendDocument({
      chat_id: chatId,
      document: new InputFile(bytes, `${baseName}.webm`, { type: 'video/webm' }),
      ...(replyParameters ? { reply_parameters: replyParameters } : {}),
      caption: '该视频表情包没有静态预览图，已发送原文件',
    });
    return;
  }

  await api.sendMessage({
    chat_id: chatId,
    ...(replyParameters ? { reply_parameters: replyParameters } : {}),
    text: `该${kindLabel}没有可用的静态预览图，暂时无法转换为图片。`,
  });
}

/**
 * Extract custom emoji IDs if the message consists solely of custom emojis
 * (and optional whitespace). Returns an empty array otherwise.
 *
 * @param {TgMessage} message
 * @returns {string[]}
 */
export function extractStandaloneCustomEmojiIds(message) {
  const text = message.text;
  const entities = message.entities;
  if (!text || !entities || entities.length === 0) {
    return [];
  }

  const customEmojis = entities.filter(
    (e) => e.type === 'custom_emoji' && typeof e.custom_emoji_id === 'string',
  );
  if (customEmojis.length === 0) {
    return [];
  }

  // Verify there is no other non-whitespace text outside custom emoji entities.
  const covered = new Uint8Array(text.length);
  for (const entity of customEmojis) {
    const end = Math.min(text.length, entity.offset + entity.length);
    for (let i = entity.offset; i < end; i++) {
      covered[i] = 1;
    }
  }
  for (let i = 0; i < text.length; i++) {
    if (!covered[i] && !/\s/.test(text[i])) {
      return [];
    }
  }

  /** @type {string[]} */
  const uniqueIds = [];
  for (const entity of customEmojis) {
    if (entity.type !== 'custom_emoji') continue;
    const id = entity.custom_emoji_id;
    if (!uniqueIds.includes(id)) {
      uniqueIds.push(id);
      if (uniqueIds.length >= MAX_CUSTOM_EMOJIS) break;
    }
  }

  return uniqueIds;
}

/**
 * Extract sticker set names from a plain string containing t.me/addstickers/...
 * or t.me/addemoji/... or tg://addstickers?set=... links.
 *
 * @param {string} text
 * @returns {string[]}
 */
export function extractStickerSetNamesFromText(text) {
  /** @type {string[]} */
  const names = [];
  STICKER_SET_URL_RE.lastIndex = 0;
  let match = STICKER_SET_URL_RE.exec(text);
  while (match !== null) {
    const name = match[1] || match[2];
    if (name && !names.includes(name)) {
      names.push(name);
    }
    match = STICKER_SET_URL_RE.exec(text);
  }
  return names;
}

/**
 * Extract unique sticker set names from a Telegram message (text, caption,
 * and hidden text_link entities).
 *
 * @param {TgMessage} message
 * @returns {string[]}
 */
export function extractStickerSetNames(message) {
  /** @type {string[]} */
  const names = [];

  /** @param {string} source */
  const collect = (source) => {
    for (const name of extractStickerSetNamesFromText(source)) {
      if (!names.includes(name)) {
        names.push(name);
        if (names.length >= MAX_STICKER_SETS_PER_MESSAGE) return;
      }
    }
  };

  if (message.text) collect(message.text);
  if (names.length < MAX_STICKER_SETS_PER_MESSAGE && message.caption) {
    collect(message.caption);
  }

  /** @type {TgMessageEntity[]} */
  const allEntities = [
    ...(message.entities ?? []),
    ...(message.caption_entities ?? []),
  ];
  for (const entity of allEntities) {
    if (names.length >= MAX_STICKER_SETS_PER_MESSAGE) break;
    if (entity.type === 'text_link' && entity.url) {
      collect(entity.url);
    }
  }

  return names;
}

/**
 * @typedef {Object} StickerSetPageResult
 * @property {TgStickerSet} set
 * @property {number} offset
 * @property {number} sentEnd
 * @property {number} total
 * @property {number} skippedCount
 * @property {boolean} hasMore
 * @property {number} nextOffset
 */

/**
 * Build the summary text and inline keyboard for a sticker set pagination card.
 * Embedding the canonical t.me link in the message text keeps callback_data
 * short (`ss:<offset>`) even when sticker set names approach 64 chars.
 *
 * @param {StickerSetPageResult} result
 * @returns {{ text: string; reply_markup?: TgInlineKeyboardMarkup }}
 */
export function buildStickerSetControlMessage(result) {
  const { set, sentEnd, total, skippedCount, hasMore, nextOffset } = result;
  const linkKind = set.sticker_type === 'custom_emoji' ? 'addemoji' : 'addstickers';
  const url = `https://t.me/${linkKind}/${set.name}`;

  const lines = [
    `📦 ${set.title}`,
    `进度：已发送 ${sentEnd} / ${total} 张`,
  ];
  if (skippedCount > 0) {
    lines.push(`（本批有 ${skippedCount} 张无静态预览图已跳过）`);
  }
  lines.push(url);

  if (!hasMore) {
    return { text: lines.join('\n') };
  }

  const nextEnd = Math.min(total, nextOffset + STICKER_SET_PAGE_SIZE);
  return {
    text: lines.join('\n'),
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: `加载下一批 (${nextOffset + 1}–${nextEnd})`,
            callback_data: `${STICKER_SET_CALLBACK_PREFIX}${nextOffset}`,
          },
        ],
      ],
    },
  };
}

/**
 * Fetch a sticker set and send a page of up to 10 stickers as photos
 * (grouped into a media album when there are 2+ images).
 *
 * @param {number} chatId
 * @param {number | undefined} replyToMessageId
 * @param {string} setName
 * @param {number} [offset=0]
 * @returns {Promise<StickerSetPageResult | null>}
 */
export async function sendStickerSetPage(
  chatId,
  replyToMessageId,
  setName,
  offset = 0,
) {
  try {
    await api.sendChatAction({ chat_id: chatId, action: 'upload_photo' });
  } catch {
    // Non-critical UX hint; ignore if it fails.
  }

  /** @type {TgStickerSet} */
  let set;
  try {
    set = await api.getStickerSet({ name: setName });
  } catch (err) {
    if (err instanceof BotApiError && err.code === 400) {
      await api.sendMessage({
        chat_id: chatId,
        ...(replyToMessageId != null
          ? {
              reply_parameters: {
                message_id: replyToMessageId,
                allow_sending_without_reply: true,
              },
            }
          : {}),
        text: `找不到贴纸包「${setName}」，请检查链接是否正确。`,
      });
      return null;
    }
    throw err;
  }

  const total = set.stickers.length;
  if (total === 0) {
    await api.sendMessage({
      chat_id: chatId,
      ...(replyToMessageId != null
        ? {
            reply_parameters: {
              message_id: replyToMessageId,
              allow_sending_without_reply: true,
            },
          }
        : {}),
      text: `贴纸包「${set.title}」中没有贴纸。`,
    });
    return null;
  }

  const safeOffset = Math.max(0, Math.min(offset, total));
  const slice = set.stickers.slice(safeOffset, safeOffset + STICKER_SET_PAGE_SIZE);
  const sentEnd = safeOffset + slice.length;

  const downloads = await Promise.all(
    slice.map(async (sticker) => ({
      sticker,
      image: await downloadStickerImage(sticker),
    })),
  );

  const ready = downloads.filter((item) => item.image !== null);
  const skippedCount = downloads.length - ready.length;

  if (ready.length >= 2) {
    const media = ready.map((item) => {
      const img = /** @type {NonNullable<typeof item.image>} */ (item.image);
      return {
        type: /** @type {const} */ ('photo'),
        media: new InputFile(img.bytes, img.filename, { type: img.mimeType }),
      };
    });

    try {
      await api.sendMediaGroup({
        chat_id: chatId,
        media,
        ...(replyToMessageId != null
          ? {
              reply_parameters: {
                message_id: replyToMessageId,
                allow_sending_without_reply: true,
              },
            }
          : {}),
      });
    } catch (err) {
      if (!(err instanceof BotApiError) || err.code !== 400) {
        throw err;
      }

      console.warn('sendMediaGroup failed with 400, falling back to individual sends', {
        description: err.description,
        setName,
      });

      for (const item of ready) {
        await replyStickerAsImage(chatId, replyToMessageId, item.sticker);
      }
    }
  } else if (ready.length === 1) {
    await replyStickerAsImage(chatId, replyToMessageId, ready[0].sticker);
  }

  return {
    set,
    offset: safeOffset,
    sentEnd,
    total,
    skippedCount,
    hasMore: sentEnd < total,
    nextOffset: sentEnd,
  };
}
