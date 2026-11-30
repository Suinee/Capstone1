// 원시 행동은 판정용 메모리에서만 사용한다. 집계와 도움 이력은 RESULT 분석에 필요하다.
export function shouldRetainLog(log) {
  return (log?.type === "judgment" && Array.isArray(log.signals) && log.signals.length > 0)
    || log?.type === "help"
    || (log?.type === "behavior" && log.event?.type === "task_attempt_snapshot");
}
