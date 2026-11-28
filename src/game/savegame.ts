/* ============================================================
 * PAPER SOCCER — сохранение матча против бота (client-only)
 *
 * Матч с ботом полностью описывается состоянием движка плюс настройками
 * партии: уровень бота, арена, имена и цвета команд. Этого достаточно,
 * чтобы вернуться ровно туда, где игрок закрыл вкладку.
 *
 * Что НЕ сохраняем: анимации, частицы, жеребьёвку, стопку отмены и снег на
 * перекладинах — это сиюминутная подача, её честнее начать с чистого листа,
 * чем восстанавливать наполовину.
 * ============================================================ */

import type { SerializedState } from "./engine";
import type { BotLevel } from "./ai";
import { storageGetJSON, storageRemove, storageSetJSON } from "./storage";

const KEY = "ps.botSave";
const VERSION = 1;
/** Старые сохранения не держим вечно: две недели — разумный срок. */
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

export interface BotSave {
  v: number;
  at: number;
  level: BotLevel;
  arena: string;
  names: [string, string];
  colors: [string, string];
  state: SerializedState;
}

const LEVELS: BotLevel[] = ["easy", "medium", "hard"];

/** Строгая проверка: чужой/битый JSON не должен ронять меню. */
function valid(s: unknown): s is BotSave {
  if (!s || typeof s !== "object") return false;
  const o = s as Partial<BotSave>;
  if (o.v !== VERSION) return false;
  if (typeof o.at !== "number" || !Number.isFinite(o.at)) return false;
  if (!LEVELS.includes(o.level as BotLevel)) return false;
  if (typeof o.arena !== "string") return false;
  if (!Array.isArray(o.names) || o.names.length !== 2) return false;
  if (!Array.isArray(o.colors) || o.colors.length !== 2) return false;
  const st = o.state as SerializedState | undefined;
  if (!st || typeof st !== "object") return false;
  if (!st.cfg || typeof st.cfg !== "object") return false;
  if (!Array.isArray(st.edges)) return false;
  if (!Array.isArray(st.ball) || st.ball.length !== 2) return false;
  if (!Array.isArray(st.scores) || st.scores.length !== 2) return false;
  if (st.current !== 0 && st.current !== 1) return false;
  // Доигранный матч продолжать нечего.
  if (st.status !== "playing" && st.status !== "goal") return false;
  return true;
}

export function saveBotGame(save: Omit<BotSave, "v" | "at">): void {
  storageSetJSON(KEY, { ...save, v: VERSION, at: Date.now() } satisfies BotSave);
}

export function loadBotGame(): BotSave | null {
  const raw = storageGetJSON<unknown>(KEY);
  if (!valid(raw)) {
    if (raw !== null) clearBotGame(); // битое или устаревшее — убираем
    return null;
  }
  if (Date.now() - raw.at > MAX_AGE_MS) {
    clearBotGame();
    return null;
  }
  return raw;
}

export function clearBotGame(): void {
  storageRemove(KEY);
}

/** Короткая подпись для кнопки: «2:1 · Любитель». */
export function describeBotSave(s: BotSave, levelLabel: string): string {
  return `${s.state.scores[0]}:${s.state.scores[1]} · ${levelLabel}`;
}
