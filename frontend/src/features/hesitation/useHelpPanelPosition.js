import { useLayoutEffect } from "react";
import "./helpPanel.css";

// 강조 대상에 따라 움직이지 않는 공통 왼쪽 하단 위치.
// 실제 높이만큼 문서 끝에 공간을 확보해 마지막 버튼까지 스크롤할 수 있게 한다.
export default function useHelpPanelPosition(rootRef, panelRef, enabled) {
  useLayoutEffect(() => {
    const root = rootRef.current;
    const panel = panelRef.current;
    if (!enabled || !root || !panel) return;

    const page = root.querySelector(
      ".fin-frame, .kiosk-page, .kiosk-payment-page, .kiosk-settlement-page, .ps-page, .fr-page, .tp-page, .mir-page",
    );
    function position() {
      const inset = parseFloat(getComputedStyle(panel).getPropertyValue("--help-panel-inset"));
      const width = document.documentElement.clientWidth;
      const bounds = page?.getBoundingClientRect();
      const left = Math.max(0, bounds?.left ?? 0) + inset;
      const right = Math.min(width, bounds?.right ?? width) - inset;
      panel.style.left = `${left}px`;
      panel.style.maxWidth = `${Math.max(0, right - left)}px`;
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
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    position();
    return () => {
      sizes.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      cancelAnimationFrame(frame);
      root.style.removeProperty("--help-panel-clearance");
    };
  }, [rootRef, panelRef, enabled]);
}
