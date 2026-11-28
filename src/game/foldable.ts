/* ============================================================
 * PAPER SOCCER — складные смартфоны (client-only)
 *
 * У складных устройств две разные логические панели и физический сгиб.
 * Если просто растянуть поле на всю ширину, центральные узлы и мяч окажутся
 * ровно под сгибом. Поэтому:
 *   1) спрашиваем у системы сегменты вьюпорта и позу (devicePosture);
 *   2) выбираем самую просторную панель;
 *   3) отступаем от сгиба на небольшой зазор: поле, табло и диалоги живут
 *      внутри этой панели и никогда не прячутся в складке или под петлёй.
 * Без поддержки API возвращаем одну панель на весь экран — поведение как
 * на обычном телефоне/планшете.
 * ============================================================ */

export interface Pane {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type Posture = "continuous" | "folded" | "unknown";

export interface FoldInfo {
  width: number;
  height: number;
  posture: Posture;
  /** Логические панели, как их отдаёт система (CSS-px, координаты окна). */
  segments: Pane[];
  /** Направление сгиба между панелями: сбоку или сверху/снизу. */
  seam: "vertical" | "horizontal" | null;
  /** Зона для поля и интерфейса — самая просторная панель. */
  play: Pane;
}

/** Минимальная осмысленная панель: уже/ниже этого сегмент не считаем. */
const MIN_PANE = 140;
/** Зазор от сгиба, чтобы штанги, сетка и табло не лежали на складке. */
const SEAM_GUTTER = 10;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function normalizeSegment(raw: { left: number; top: number; width: number; height: number }, W: number, H: number): Pane {
  const left = clamp(raw.left, 0, W);
  const top = clamp(raw.top, 0, H);
  return {
    left,
    top,
    width: clamp(raw.width, 0, W - left),
    height: clamp(raw.height, 0, H - top),
  };
}

/** Чистая, тестируемая геометрия: окно + панели от системы + поза. */
export function computeFold(
  width: number,
  height: number,
  rawSegments?: readonly { left: number; top: number; width: number; height: number }[] | null,
  rawPosture?: string | null,
): FoldInfo {
  const W = Math.max(1, Math.round(width));
  const H = Math.max(1, Math.round(height));
  const posture: Posture =
    rawPosture === "folded" ? "folded" : rawPosture === "continuous" ? "continuous" : "unknown";

  const segments = (rawSegments ?? [])
    .map((s) => normalizeSegment(s, W, H))
    .filter((s) => s.width >= MIN_PANE && s.height >= MIN_PANE);

  const full: Pane = { left: 0, top: 0, width: W, height: H };
  if (segments.length < 2) {
    return { width: W, height: H, posture, segments: segments.length ? segments : [full], seam: null, play: full };
  }

  // Две самые крупные панели определяют, как сложено устройство.
  const sorted = [...segments].sort((a, b) => b.width * b.height - a.width * a.height);
  const [a, b] = sorted;
  const overlapY = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  const sideBySide = overlapY > Math.min(a.height, b.height) * 0.55;
  const seam: "vertical" | "horizontal" = sideBySide ? "vertical" : "horizontal";

  // Играем на самой просторной панели и отодвигаемся от сгиба.
  const play: Pane = { ...sorted[0] };
  if (seam === "vertical") {
    if (play.left <= b.left) {
      // левая панель: сгиб справа
      play.width -= SEAM_GUTTER;
    } else {
      // правая панель: сгиб слева
      play.left += SEAM_GUTTER;
      play.width -= SEAM_GUTTER;
    }
  } else if (play.top <= b.top) {
    play.height -= SEAM_GUTTER;
  } else {
    play.top += SEAM_GUTTER;
    play.height -= SEAM_GUTTER;
  }

  // Совсем узкая панель с зазором может стать непригодной — лучше взять её целиком.
  if (play.width < MIN_PANE || play.height < MIN_PANE) {
    play.left = sorted[0].left;
    play.top = sorted[0].top;
    play.width = sorted[0].width;
    play.height = sorted[0].height;
  }
  // На всякий случай не выходим за окно.
  play.left = clamp(play.left, 0, W);
  play.top = clamp(play.top, 0, H);
  play.width = clamp(play.width, 0, W - play.left);
  play.height = clamp(play.height, 0, H - play.top);

  return { width: W, height: H, posture, segments, seam, play };
}

/** Панели из Window Segments API (Chromium на Android). */
export function readSegments(): Pane[] | null {
  if (typeof window === "undefined") return null;
  try {
    const w = window as unknown as {
      getWindowSegments?: () => DOMRect[];
      viewport?: { getViewportSegments?: () => DOMRect[] };
    };
    const src = w.getWindowSegments ?? w.viewport?.getViewportSegments;
    if (typeof src !== "function") return null;
    const list = src.call(w.getWindowSegments ? w : w.viewport) as unknown;
    if (!Array.isArray(list)) return null;
    const out = list
      .map((r) => {
        const d = r as { left?: number; top?: number; width?: number; height?: number; x?: number; y?: number };
        return {
          left: Number(d.left ?? d.x ?? 0),
          top: Number(d.top ?? d.y ?? 0),
          width: Number(d.width ?? 0),
          height: Number(d.height ?? 0),
        };
      })
      .filter((s) => Number.isFinite(s.left) && Number.isFinite(s.top) && Number.isFinite(s.width) && Number.isFinite(s.height));
    return out.length ? out : null;
  } catch {
    return null;
  }
}

/** Поза устройства: continuous (разложен ровно) / folded (сложен). */
export function readPosture(): string | null {
  if (typeof navigator === "undefined") return null;
  try {
    const p = (navigator as unknown as { devicePosture?: { type?: string } }).devicePosture;
    return p?.type ?? null;
  } catch {
    return null;
  }
}

export function foldKey(f: FoldInfo): string {
  const p = f.play;
  return `${f.width}x${f.height}|${f.posture}|${f.seam ?? "-"}|${Math.round(p.left)},${Math.round(p.top)},${Math.round(p.width)},${Math.round(p.height)}`;
}

export function sameFold(a: FoldInfo, b: FoldInfo): boolean {
  return foldKey(a) === foldKey(b);
}

/** Снимок состояния для рендера: визуальный вьюпорт точнее innerHeight. */
export function readFold(): FoldInfo {
  if (typeof window === "undefined") return computeFold(390, 844, null, null);
  const vv = window.visualViewport;
  const w = Math.round(vv?.width ?? window.innerWidth ?? 390);
  const h = Math.round(vv?.height ?? window.innerHeight ?? 844);
  return computeFold(w, h, readSegments(), readPosture());
}
