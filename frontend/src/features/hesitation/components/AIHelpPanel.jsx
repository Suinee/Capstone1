import { useEffect, useState } from "react";
import { requestAiHelp } from "../aiHelpApi.js";

export default function AIHelpPanel({ context, fallbackText }) {
  // 부모는 방문·대상·선택 상태가 바뀌면 패널을 새로 연다. 측정 tick 중에는 한 번만 요청한다.
  const [openingContext] = useState(context);
  const [status, setStatus] = useState("loading");
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 20000);
    // StrictMode의 첫 setup이 정리된 뒤 실제로 열린 패널만 모델을 호출한다.
    const start = setTimeout(async () => {
      try {
        const response = await requestAiHelp(openingContext, controller.signal);
        if (active) {
          setResult(response);
          setStatus(response.source);
        }
      } catch {
        if (active) setStatus("fallback");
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

  return (
    <div className="kiosk-help-ai">
      {status === "loading" && <p className="kiosk-help-note">맞춤 안내를 준비하고 있어요.</p>}
      <p>{result?.message ?? fallbackText}</p>
      {result && <ol>{result.steps.map(step => <li key={step.actionId}>{step.text}</li>)}</ol>}
    </div>
  );
}
