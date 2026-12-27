import crypto from "node:crypto";

const KEY_LEN = 64;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, KEY_LEN).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  const [salt, originalHex] = String(storedHash || "").split(":");
  if (!salt || !originalHex) return false;

  const original = Buffer.from(originalHex, "hex");
  const derived = crypto.scryptSync(password, salt, KEY_LEN);
  if (original.length !== derived.length) return false;

  return crypto.timingSafeEqual(original, derived);
}