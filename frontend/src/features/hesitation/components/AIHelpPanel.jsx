import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { requestAiHelp } from "../aiHelpApi.js";

import useHesitation from "../useHesitation.js";

export default function AIHelpPanel({ context, fallbackText, fallbackSteps = [] }) {
  // 부모는 방문·대상·선택 상태가 바뀌면 패널을 새로 연다. 측정 tick 중에는 한 번만 요청한다.
  const { recordAiDisplay } = useHesitation();
  const recorded = useRef(null);
  const [openingContext] = useState(context);
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 20000);
    // StrictMode의 첫 setup이 정리된 뒤 실제로 열린 패널만 모델을 호출한다.
    const start = setTimeout(async () => {
      const requestId = crypto.randomUUID();
      const started = performance.now();
      try {
        const response = await requestAiHelp(openingContext, controller.signal, requestId);
        if (active) {
          setResult({ ...response, waitMs: Math.round(performance.now() - started) });
        }
      } catch {
        if (active) {
          setResult({requestId, source:"fallback", reason:controller.signal.aborted ? "timeout" : "request_failed",
            waitMs:Math.round(performance.now()-started)});
        }
      } finally {
        clearTimeout(timeout);
      }
    }, 0);
    return () => {
      active = false;
      clearTimeout(start);
      clearTimeout(timeout);
      controller.abort();
    };
  }, [openingContext]);

  useLayoutEffect(() => {
    if (!result) return;
    function recordVisibleResult() {
      if (document.hidden || recorded.current === result.requestId) return;
      recorded.current = result.requestId;
      recordAiDisplay(openingContext, result);
    }
    recordVisibleResult();
    document.addEventListener("visibilitychange", recordVisibleResult);
    return () => document.removeEventListener("visibilitychange", recordVisibleResult);
  }, [result, openingContext, recordAiDisplay]);

  return (
    <div className="kiosk-help-ai">
      {!result && <p className="kiosk-help-note">맞춤 안내를 준비하고 있어요.</p>}
      <p>{result?.message ?? fallbackText}</p>
      {result?.steps && <ol>{result.steps.map(step => <li key={step.actionId}>{step.text}</li>)}</ol>}
      {!result?.steps && fallbackSteps.length > 0 && <ol>{fallbackSteps.map(text => <li key={text}>{text}</li>)}</ol>}
    </div>
  );
}
