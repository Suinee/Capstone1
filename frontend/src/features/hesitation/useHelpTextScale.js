import { useLayoutEffect } from "react";
import "./helpTextScale.css";

const FONT_PROPERTY = "--help-base-font-size";
const LINE_PROPERTY = "--help-scaled-line-height";
const MARKER = "data-help-font-size";

// px, rem, 상속된 글자를 모두 기본 크기에서 한 번만 12% 확대합니다.
export default function useHelpTextScale(rootRef, enabled) {
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!enabled || !root || !["kiosk", "public-service", "financial-service"].includes(root.dataset.hesitationDomain)) return;

    const saved = new Map();
    const previousScale = root.getAttribute("data-help-text-scale");
    root.setAttribute("data-help-text-scale", "3");
    let frame;

    function restore(element, entry) {
      for (const [property, value, priority] of entry.properties) {
        if (value) element.style.setProperty(property, value, priority);
        else element.style.removeProperty(property);
      }
      if (entry.marker === null) element.removeAttribute(MARKER);
      else element.setAttribute(MARKER, entry.marker);
    }

    function apply() {
      observer.disconnect();
      // 이전 확대를 잠시 끄고 모든 기본 크기를 먼저 읽어 상속·재렌더링의 중복 확대를 막습니다.
      root.setAttribute("data-help-text-measuring", "");
      for (const [element, entry] of saved) {
        if (!root.contains(element)) {
          restore(element, entry);
          saved.delete(element);
        }
      }
      const sizes = [...root.querySelectorAll("*")]
        .filter(element => element.style && !element.matches("script, style"))
        .map(element => {
          const style = getComputedStyle(element);
          return { element, fontSize: style.fontSize, lineHeight: style.lineHeight };
        });

      for (const { element, fontSize, lineHeight } of sizes) {
        if (!saved.has(element)) {
          saved.set(element, {
            marker: element.getAttribute(MARKER),
            properties: [FONT_PROPERTY, LINE_PROPERTY].map(property => [
              property, element.style.getPropertyValue(property), element.style.getPropertyPriority(property),
            ]),
          });
        }
        element.style.setProperty(FONT_PROPERTY, fontSize);
        element.style.setProperty(LINE_PROPERTY, lineHeight === "normal" ? "normal" : `calc(${lineHeight} * 1.12)`);
        element.setAttribute(MARKER, "");
      }
      root.removeAttribute("data-help-text-measuring");
      observer.observe(root, {
        childList: true, subtree: true,
        attributes: true, attributeFilter: ["class", "hidden", "open"],
      });
    }

    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(apply);
    }
    const observer = new MutationObserver(schedule);
    apply();
    window.addEventListener("resize", schedule);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      for (const [element, entry] of saved) restore(element, entry);
      root.removeAttribute("data-help-text-measuring");
      // 글자 전환 애니메이션을 다시 허용하기 전에 기본 크기를 확정합니다.
      root.getBoundingClientRect();
      if (previousScale === null) root.removeAttribute("data-help-text-scale");
      else root.setAttribute("data-help-text-scale", previousScale);
    };
  }, [rootRef, enabled]);
}
