// Globals injected by the platform runtime that are not part of the ES2022 lib.
// `jsconfig.json` deliberately uses `"lib": ["ES2022"]` (no DOM) so that browser
// globals the isolate does not have (window, document, globalThis.fetch) don't
// show up as valid. Add to this file only what the platform actually provides.

declare const console: {
  log(...data: unknown[]): void;
  info(...data: unknown[]): void;
  warn(...data: unknown[]): void;
  error(...data: unknown[]): void;
  debug(...data: unknown[]): void;
  trace(...data: unknown[]): void;
};

// Convenience aliases for JSDoc in handlers and endpoints.
//
//   /** @param {TgMessage} message @param {TgHandlerContext} ctx */
//   export default async function (message, ctx) { ... }
type TgUpdate = import('@grammyjs/types').Update;
type TgMessage = import('@grammyjs/types').Message;
type TgCallbackQuery = import('@grammyjs/types').CallbackQuery;
type TgInlineQuery = import('@grammyjs/types').InlineQuery;
type TgChatMemberUpdated = import('@grammyjs/types').ChatMemberUpdated;
type TgHandlerContext = { update: TgUpdate };
type TgInitDataUser = {
  id: number;
  is_bot?: boolean;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
  added_to_attachment_menu?: boolean;
  allows_write_to_pm?: boolean;
  photo_url?: string;
};
type TgInitDataChat = {
  id: number;
  type: 'group' | 'supergroup' | 'channel' | string;
  title: string;
  username?: string;
  photo_url?: string;
};
type TgInitData = {
  query_id?: string;
  user?: TgInitDataUser;
  receiver?: TgInitDataUser;
  chat?: TgInitDataChat;
  chat_type?: string;
  chat_instance?: string;
  start_param?: string;
  can_send_after?: number;
  auth_date: number;
  hash: string;
  signature?: string;
};
type TgEndpointContext = { initData: TgInitData };
