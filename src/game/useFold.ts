import { useEffect, useState } from "react";
import { readFold, sameFold, type FoldInfo } from "./foldable";

/** Следит за панелями и позой складного смартфона.
 *  Пересчитывает раскладку на развороте/сгибе, повороте, появлении/исчезновении
 *  виртуальной клавиатуры и при смене posture — без «прыжков» во время
 *  анимации сгиба: кадр + короткая пауза на стабилизацию. */
export function useFold(): FoldInfo {
  const [fold, setFold] = useState<FoldInfo>(() => readFold());

  useEffect(() => {
    let raf = 0;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    let alive = true;

    const sync = () => {
      if (!alive) return;
      raf = 0;
      const next = readFold();
      setFold((prev) => (sameFold(prev, next) ? prev : next));
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(sync);
    };
    const settle = () => {
      schedule();
      if (settleTimer) clearTimeout(settleTimer);
      // Некоторые оболочки отдают размеры панелей уже после анимации сгиба.
      settleTimer = setTimeout(schedule, 280);
    };

    const queries = [
      "(horizontal-viewport-segments: 2)",
      "(vertical-viewport-segments: 2)",
      "(pointer: coarse)",
    ]
      .map((q) => {
        try {
          return window.matchMedia?.(q) ?? null;
        } catch {
          return null;
        }
      })
      .filter((m): m is MediaQueryList => m !== null);
    for (const m of queries) m.addEventListener?.("change", settle);

    window.addEventListener("resize", settle);
    window.addEventListener("orientationchange", settle);
    window.visualViewport?.addEventListener("resize", settle);
    window.visualViewport?.addEventListener("scroll", settle);
    const posture = (
      navigator as unknown as {
        devicePosture?: {
          addEventListener?: (t: string, cb: () => void) => void;
          removeEventListener?: (t: string, cb: () => void) => void;
        };
      }
    ).devicePosture;
    posture?.addEventListener?.("change", settle);
    settle();

    return () => {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      if (settleTimer) clearTimeout(settleTimer);
      for (const m of queries) m.removeEventListener?.("change", settle);
      window.removeEventListener("resize", settle);
      window.removeEventListener("orientationchange", settle);
      window.visualViewport?.removeEventListener("resize", settle);
      window.visualViewport?.removeEventListener("scroll", settle);
      posture?.removeEventListener?.("change", settle);
    };
  }, []);

  return fold;
}
