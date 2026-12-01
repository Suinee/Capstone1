import { useLayoutEffect } from "react";
import "./helpPanel.css";

// 1·2단계의 기존 위치는 유지하고, 상세 안내는 보이는 서비스 화면 안에 배치합니다.
export default function useHelpPanelPosition(rootRef, panelRef, enabled, detailed = false) {
  useLayoutEffect(() => {
    const root = rootRef.current;
    const panel = panelRef.current;
    if (!enabled || !root || !panel) return;

    const page = root.querySelector(
      ".fin-frame, .kiosk-page, .kiosk-payment-page, .kiosk-settlement-page, .kiosk-payment-status-page, .ps-page, .fr-page, .tp-page, .mir-page, .home2-page, .public-complete",
    );
    const footer = page?.querySelector(
      ".cart-summary, .fin-bottom-nav, .fin-bottom-bar, .kiosk-common-footer, .order-footer",
    );
    function position() {
      const inset = parseFloat(getComputedStyle(panel).getPropertyValue("--help-panel-inset"));
      const width = document.documentElement.clientWidth;
      const bounds = page?.getBoundingClientRect();
      const left = Math.max(0, bounds?.left ?? 0) + inset;
      const right = Math.min(width, bounds?.right ?? width) - inset;
      panel.style.left = `${left}px`;
      panel.style.maxWidth = `${Math.max(0, right - left)}px`;

      if (detailed && bounds) {
        const top = Math.max(0, bounds.top) + inset;
        const bottom = Math.min(window.innerHeight, bounds.bottom) - inset;
        const available = Math.max(0, bottom - top);
        panel.style.bottom = `${window.innerHeight - bottom}px`;
        panel.style.maxHeight = `${available * 0.55}px`;

        // 하단 주문서와 서비스 버튼은 안내창 밖에서 계속 사용할 수 있게 합니다.
        const actionBounds = footer?.getBoundingClientRect();
        const panelBounds = panel.getBoundingClientRect();
        if (actionBounds && actionBounds.top < panelBounds.bottom && actionBounds.bottom > panelBounds.top) {
          const above = Math.max(0, actionBounds.top - inset - top);
          if (above >= 240) {
            panel.style.bottom = `${window.innerHeight - actionBounds.top + inset}px`;
            panel.style.maxHeight = `${Math.min(above, Math.max(240, above * 0.4))}px`;
          }
        }
      }
      root.style.setProperty("--help-panel-clearance", `${Math.ceil(panel.getBoundingClientRect().height) + inset * 2}px`);
    }

    let frame;
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(position);
    }
    const sizes = new ResizeObserver(schedule);
    sizes.observe(panel);
    if (page) sizes.observe(page);
    if (footer) sizes.observe(footer);
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    position();
    return () => {
      sizes.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      cancelAnimationFrame(frame);
      root.style.removeProperty("--help-panel-clearance");
      panel.style.removeProperty("bottom");
      panel.style.removeProperty("max-height");
    };
  }, [rootRef, panelRef, enabled, detailed]);
}
