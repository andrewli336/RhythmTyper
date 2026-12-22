// A row id: 20 characters, picked evenly from [A-Za-z0-9]
import crypto from "crypto";
import { isValidDiscordId } from "../../../shared/ids";

const ID_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

function newDocId(): string {
  let id = "";
  while (id.length < 20) {
    for (const b of crypto.randomBytes(40)) {
      if (b < 248 && id.length < 20) id += ID_ALPHABET[b % 62];
    }
  }
  return id;
}

// scores.short_id isn't unique (old rows collide), so every lookup takes the newest
const SHORT_ID_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";
const SHORT_ID_LENGTH = 8;

function newShortId(): string {
  let id = "";
  while (id.length < SHORT_ID_LENGTH) {
    for (const b of crypto.randomBytes(16)) {
      // 252 is 7 * 36, so dropping bytes from 252 up keeps every character equally likely
      if (b < 252 && id.length < SHORT_ID_LENGTH) id += SHORT_ID_ALPHABET[b % 36];
    }
  }
  return id;
}

const DISCORD_ID_ERROR =
  "discordId must be a string of digits (quote it — a numeric literal loses precision)";

export { newDocId, newShortId, isValidDiscordId, DISCORD_ID_ERROR };
