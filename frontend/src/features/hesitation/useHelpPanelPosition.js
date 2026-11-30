import { useLayoutEffect } from "react";

const controls = "button, a[href], input, select, textarea, label, summary, [role=button], [tabindex='0']";
const gap = 12;

function overlaps(a, b) {
  return b.width > 0 && b.height > 0 && a.left < b.right && a.right > b.left &&
    a.top < b.bottom && a.bottom > b.top;
}

// 세 서비스의 모든 도움 단계에서 실제 표시 크기로 빈 공간을 찾는다.
export default function useHelpPanelPosition(rootRef, panelRef, enabled, selector) {
  useLayoutEffect(() => {
    const root = rootRef.current;
    const panel = panelRef.current;
    if (!enabled || !root || !panel) return;

    let reservedPage;
    let reservedActions;
    let savedActionMargin;
    let actionMargin = 0;
    function position() {
      panel.style.translate = "";
      const { clientWidth, clientHeight } = document.documentElement;
      const page = root.querySelector(".kiosk-page, .kiosk-payment-page, .kiosk-settlement-page, .fin-frame");
      const pageBox = page?.getBoundingClientRect();
      const inset = clientWidth <= 600 ? 16 : 24;
      const bounds = {
        left: Math.max(0, pageBox?.left ?? 0) + inset,
        right: Math.min(clientWidth, pageBox?.right ?? clientWidth) - inset,
        top: Math.max(0, pageBox?.top ?? 0) + inset,
        bottom: Math.min(clientHeight, pageBox?.bottom ?? clientHeight) - inset,
      };
      panel.style.left = `${bounds.left}px`;
      panel.style.bottom = `${clientHeight - bounds.bottom + (page ? 76 : 0)}px`;
      panel.style.maxWidth = `${Math.max(0, bounds.right - bounds.left)}px`;
      panel.style.maxHeight = `${Math.max(0, Math.min(clientHeight * 0.65, bounds.bottom - bounds.top))}px`;
      const box = panel.getBoundingClientRect();
      if (reservedPage) reservedPage.style.setProperty("--help-panel-clearance", `${box.height + gap * 2}px`);
      if (reservedActions) reservedActions.style.marginTop = `${actionMargin + box.height + gap * 2}px`;
      // 마지막 신청 버튼도 안내창 위까지 스크롤할 수 있도록 실제 높이를 확보한다.
      if (panel.parentElement.classList.contains("public-help-ui")) {
        panel.parentElement.style.setProperty("--public-help-clearance", `${box.height + inset * 2}px`);
      }

      function visibleRect(element) {
        if (element.closest("[data-hesitation-ignore]:not([data-hesitation-ignore='repeatedClick'])") ||
            getComputedStyle(element).visibility !== "visible") return null;
        const rect = element.getBoundingClientRect();
        let clipped = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
        for (let parent = element.parentElement; parent && parent !== root; parent = parent.parentElement) {
          const style = getComputedStyle(parent);
          const clip = parent.getBoundingClientRect();
          if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) {
            clipped.left = Math.max(clipped.left, clip.left);
            clipped.right = Math.min(clipped.right, clip.right);
          }
          if (/(auto|scroll|hidden|clip)/.test(style.overflowY)) {
            clipped.top = Math.max(clipped.top, clip.top);
            clipped.bottom = Math.min(clipped.bottom, clip.bottom);
          }
        }
        clipped.width = clipped.right - clipped.left;
        clipped.height = clipped.bottom - clipped.top;
        return overlaps(bounds, clipped) ? clipped : null;
      }

      const targets = [...root.querySelectorAll(selector)].map(visibleRect).filter(Boolean);
      const obstacles = [...root.querySelectorAll(controls + ", img, svg")].map(visibleRect).filter(Boolean);
      const textRects = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!node.textContent.trim() || !visibleRect(node.parentElement)) continue;
        range.selectNodeContents(node);
        textRects.push(...range.getClientRects());
      }
      const clampLeft = left => Math.max(bounds.left, Math.min(left, bounds.right - box.width));
      const candidates = [{ left: box.left, top: box.top }];
      for (const anchor of targets) {
        const left = clampLeft(anchor.left + (anchor.width - box.width) / 2);
        candidates.push({ left, top: anchor.top - box.height - gap }, { left, top: anchor.bottom + gap });
      }
      // 강조 대상 주변에 자리가 없으면 화면 전체의 버튼 사이 여백을 검사한다.
      const lefts = new Set([bounds.left, bounds.right - box.width]);
      const tops = new Set([bounds.top, bounds.bottom - box.height]);
      for (const rect of [...obstacles, ...textRects]) {
        lefts.add(clampLeft(rect.right + gap));
        lefts.add(clampLeft(rect.left - box.width - gap));
        tops.add(rect.top - box.height - gap);
        tops.add(rect.bottom + gap);
      }
      const spaces = [...tops].flatMap(top => [...lefts].map(left => ({ left, top })))
        .sort((a, b) => Math.hypot(a.left - box.left, a.top - box.top) - Math.hypot(b.left - box.left, b.top - box.top));
      candidates.push(...spaces);
      // 본문까지 피하는 위치를 우선하고, 공간이 부족하면 조작할 항목을 우선 보호한다.
      for (const blocked of [[...targets, ...obstacles, ...textRects], [...targets, ...obstacles]]) {
        const candidate = candidates.find(({ left, top }) => {
          const area = { left, top, right: left + box.width, bottom: top + box.height };
          return left >= bounds.left && area.right <= bounds.right && top >= bounds.top &&
            area.bottom <= bounds.bottom && !blocked.some(rect => overlaps(area, rect));
        });
        if (!candidate) continue;
        const { left, top } = candidate;
        panel.style.translate = `${left - box.left}px ${top - box.top}px`;
        return;
      }
      // 주문서가 채워져 빈 공간이 부족하면 메뉴 목록의 스크롤 영역을 줄여
      // 안내창 자리를 확보한다. 메뉴 카드와 주문서 버튼은 계속 조작할 수 있다.
      if (!reservedPage && page?.matches(".kiosk-menu-page")) {
        reservedPage = page;
        page.style.setProperty("--help-panel-clearance", `${box.height + gap * 2}px`);
        position();
      }
      // 긴 공공 안내를 놓을 빈 곳이 없으면 마지막 진행 버튼 앞에 자리를 만든다.
      // 문서 흐름만 늘리므로 자동 스크롤이나 초점 이동은 발생하지 않는다.
      const target = root.querySelector(selector);
      const actions = target?.matches("button") ? target.parentElement : null;
      if (!reservedActions && root.dataset.hesitationDomain === "public-service" &&
          actions && [...actions.children].every(child => child.matches("button, a"))) {
        reservedActions = actions;
        savedActionMargin = actions.style.marginTop;
        actionMargin = parseFloat(getComputedStyle(actions).marginTop) || 0;
        actions.style.marginTop = `${actionMargin + box.height + gap * 2}px`;
        position();
      }
    }

    let frame;
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(position);
    }
    const mutations = new MutationObserver(schedule);
    mutations.observe(root, { subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: ["class", "hidden", "data-kiosk-help-level", "data-public-help-level"] });
    const sizes = new ResizeObserver(schedule);
    sizes.observe(panel);
    sizes.observe(document.body);
    root.querySelectorAll(selector).forEach(target => sizes.observe(target));
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    position();
    return () => {
      mutations.disconnect();
      sizes.disconnect();
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
      panel.style.translate = "";
      reservedPage?.style.removeProperty("--help-panel-clearance");
      if (reservedActions) reservedActions.style.marginTop = savedActionMargin;
    };
  }, [rootRef, panelRef, enabled, selector]);
}
