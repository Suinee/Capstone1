// 중복 방지, 5초 묶음, 점수 누적, 화면 방문 초기화

import {
  createConfig,
  getHelpLevel,
  RULE_IDS,
} from "./config.js";
import { evaluateRules } from "./rules.js";
import { normalizeExperiment } from "../experiment/experimentSession.js";
import { createTaskAttemptTracker } from "../experiment/taskAttempt.js";
import { shouldRetainLog } from "./logRetention.js";

export function createScoreEngine({
  config: overrides = {},
  evaluate = evaluateRules,
  experiment: experimentInput = null,
} = {}) {
  const config = createConfig(overrides);
  const experiment = normalizeExperiment(experimentInput);
  if (experimentInput !== null && !experiment) throw new Error("Invalid experiment settings");

  const listeners = new Set();
  const attempts = createTaskAttemptTracker();

  function saveAttempt(attempt) {
    if (attempt && experiment) writeLog("behavior", { event: { type: "task_attempt_snapshot", attempt } });
  }
  function finishAttempt(status = "completed") {
    advanceClock();
    saveAttempt(attempts.finish(status, activeTime));
  }
  function ensureAttempt() {
    if (!experiment || !isMeasuring()) return;
    const key = experiment.service === "kiosk" ? "kiosk-order" : task.context.serviceCode;
    if (attempts.start(key, activeTime)) saveAttempt(attempts.snapshot(activeTime, true));
  }

  const sessionId = crypto.randomUUID();
  const logs = [];
  const pauseReasons = new Set(["notReady"]);

  let activeTime = 0;
  let lastWallTime = performance.now();
  let sequence = 0;

  let screenId = null;
  let screenVisitId = null;
  let visitKey = null;

  let score = 0;
  let navigationScore = 0;
  let navigationScope = null;
  let group = null;
  let events = [];
  let navigation = [];
  let lastSignals = [];
  let metrics = {};

  // 화면 방문 안에서만 유지하는 상태
  let gates = new Map();
  let consumed = new Map();

  // 화면 이동 후에도 유지해야 하는 상태
  const navigationConsumed = new Set();
  let navigationLastScoreAt = -Infinity;

  const validationAttempts = new Set();

  let task = {
    phase: "select",
    targetId: "screen",
    delayMs: null,
    enabledRules: [...RULE_IDS],
    startedAt: 0,
    context: {},
  };

  let snapshot;

  function advanceClock() {
    const wallTime = performance.now();

    if (screenVisitId && pauseReasons.size === 0 && task.phase !== "done") {
      activeTime += Math.max(0, wallTime - lastWallTime);
    }

    lastWallTime = wallTime;
    return activeTime;
  }

  function isMeasuring() {
    return Boolean(
      screenVisitId &&
      pauseReasons.size === 0 &&
      task.phase !== "done",
    );
  }

  function writeLog(type, data = {}) {
    const entry = {
      ...data,
      type,
      logId: `${sessionId}:log:${logs.length + 1}`,
      sessionId,
      screenId,
      screenVisitId,
      activeTime,
      recordedAt: Date.now(),
      ruleVersion: config.ruleVersion,
      ...(experiment ? { experiment } : {}),
    };

    attempts.consume(entry);
    if (shouldRetainLog(entry)) logs.push(entry);
    return entry;
  }

  function refreshSnapshot() {
    snapshot = {
      sessionId,
      experiment,
      screenId,
      screenVisitId,
      score,
      navigationScore,
      screenScore: score - navigationScore,
      level: getHelpLevel(score, config),
      task: { ...task },
      metrics: { ...metrics },
      lastSignals: [...lastSignals],
      activeTime,
      measuring: isMeasuring(),
    };
  }

  function publish(type, detail = {}) {
    refreshSnapshot();

    const message = {
      ...detail,
      type,
      snapshot,
      at: Date.now(),
    };

    for (const listener of [...listeners]) {
      listener(message);
    }
  }

  function isConsumed(ruleId, eventId) {
    if (ruleId === "navigationLoop") {
      return navigationConsumed.has(eventId);
    }

    return consumed.get(ruleId)?.has(eventId) ?? false;
  }

  function consume(signal) {
    if (signal.ruleId === "navigationLoop") {
      signal.evidence.forEach((id) => navigationConsumed.add(id));
      return;
    }

    if (!consumed.has(signal.ruleId)) {
      consumed.set(signal.ruleId, new Set());
    }

    const used = consumed.get(signal.ruleId);
    signal.evidence.forEach((id) => used.add(id));
  }

  function tick() {
    const now = advanceClock();

    if (!isMeasuring()) return;
    ensureAttempt();
    saveAttempt(attempts.snapshot(activeTime));

    const retentionMs = Math.max(config.windowMs, config.clickWindowMs, config.targetRecentMs);

    events = events.filter(
      (event) => event.time >= now - retentionMs,
    );

    navigation = navigation.filter(
      (event) => event.time >= now - config.navigationWindowMs,
    );

    // 만료된 원시 행동의 중복 판정용 ID도 함께 해제한다.
    const liveEvents = new Set(events.map(event => event.id));
    for (const used of consumed.values()) {
      for (const id of used) if (!liveEvents.has(id)) used.delete(id);
    }
    const liveNavigation = new Set(navigation.map(event => event.id));
    for (const id of navigationConsumed) if (!liveNavigation.has(id)) navigationConsumed.delete(id);

    const result = evaluate({
      events,
      navigation,
      now,
      task,
      config,
      isConsumed,
    });

    metrics = result.metrics;

    const currentKeys = new Set(
      result.signals.map((signal) => signal.key),
    );

    // 지속 조건이 3초 이상 해제되면 다시 점수를 받을 수 있음
    for (const [key, gate] of gates) {
      if (gate.mode !== "persistent") continue;

      if (currentKeys.has(key)) {
        gate.falseSince = null;
      } else {
        gate.falseSince ??= now;

        if (now - gate.falseSince >= config.rearmMs) {
          gate.armed = true;
        }
      }
    }

    const accepted = [];

    for (const signal of result.signals) {
      let gate = gates.get(signal.key);

      if (!gate) {
        gate = {
          ruleId: signal.ruleId,
          mode: signal.mode,
          armed: true,
          falseSince: null,
          lastAt: -Infinity,
        };

        gates.set(signal.key, gate);
      }

      // 같은 규칙은 다른 요소에서 발생했어도 5초 재점수 제한
      const ruleLastAt =
        signal.ruleId === "navigationLoop"
          ? navigationLastScoreAt
          : Math.max(
              -Infinity,
              ...[...gates.values()]
                .filter((item) => item.ruleId === signal.ruleId)
                .map((item) => item.lastAt),
            );

      if (now - ruleLastAt < config.cooldownMs) continue;

      if (signal.mode === "persistent" && !gate.armed) continue;

      if (
        signal.mode === "event" &&
        signal.evidence.some((id) => isConsumed(signal.ruleId, id))
      ) {
        continue;
      }

      gate.lastAt = now;
      gate.armed = false;

      if (signal.ruleId === "navigationLoop") {
        navigationLastScoreAt = now;
      }

      consume(signal);
      accepted.push(signal);
    }

    if (accepted.length === 0) {
      publish("tick");
      return;
    }

    if (!group || now - group.startedAt >= config.groupMs) {
      group = {
        id: crypto.randomUUID(),
        startedAt: now,
        maxScore: 0,
        navigationMax: 0,
      };
    }

    const candidateMax = Math.max(
      ...accepted.map((signal) => signal.score),
    );

    const nextMax = Math.max(group.maxScore, candidateMax);
    const addedScore = nextMax - group.maxScore;

    group.maxScore = nextMax;
    score += addedScore;
    // 같은 묶음의 최대 점수 정책을 유지하면서 왕복 기여분만 다음 화면에 보존.
    const navigationMax = Math.max(group.navigationMax, ...accepted
      .filter(signal => signal.ruleId === "navigationLoop").map(signal => signal.score));
    navigationScore += navigationMax - group.navigationMax;
    group.navigationMax = navigationMax;
    lastSignals = accepted;

    writeLog("judgment", {
      groupId: group.id,
      signals: accepted,
      // 원시 이벤트를 영구 저장하지 않아도 판정 시점의 지표를 확인할 수 있다.
      metrics: structuredClone(metrics),
      addedScore,
      score,
      navigationScore,
      screenScore: score - navigationScore,
      level: getHelpLevel(score, config),
    });

    // addedScore가 0이어도 새로운 신호가 발생 사실 전달
    publish("signal", { signals: accepted, addedScore });
  }

  function record(event) {
    advanceClock();

    if (!isMeasuring()) return null;
    ensureAttempt();

    // 이전 화면의 늦게 실행된 타이머가 현재 화면에 기록 X
    if (
      event.screenVisitId &&
      event.screenVisitId !== screenVisitId
    ) {
      return null;
    }

    if (event.type === "validation_error") {
      if (!event.attemptId) {
        throw new Error("검증 오류에는 attemptId가 필요합니다.");
      }

      const attemptKey = JSON.stringify([
        screenVisitId,
        event.targetId,
        event.code,
        event.attemptId,
      ]);

      if (validationAttempts.has(attemptKey)) return null;
      validationAttempts.add(attemptKey);
    }

    const normalized = {
      ...event,
      id: `${sessionId}:event:${++sequence}`,
      time: activeTime,
      screenId,
      screenVisitId,
    };

    events.push(normalized);
    writeLog("behavior", { event: normalized });

    return normalized;
  }

  function enterScreen(nextScreenId, options = {}) {
    advanceClock();

    const nextVisitKey = options.visitKey ?? nextScreenId;

    // React Effect 재실행으로 같은 방문이 중복 생성되는 것 방지
    if (
      screenId === nextScreenId &&
      visitKey === nextVisitKey
    ) {
      return screenVisitId;
    }

    if (screenVisitId) {
      writeLog("screen_exit", { finalScore: score });
    }

    const nextScope = options.context?.domain === "public-service"
      ? `public:${options.context.serviceCode ?? "browse"}` : "session";
    if (nextScope !== navigationScope || task.phase === "done" ||
        (screenId === nextScreenId && visitKey !== nextVisitKey)) {
      navigationScore = 0;
      navigation = [];
      navigationConsumed.clear();
      navigationLastScoreAt = -Infinity;
    }
    navigationScope = nextScope;
    screenId = nextScreenId;
    visitKey = nextVisitKey;
    screenVisitId = crypto.randomUUID();

    score = navigationScore;
    group = null;
    events = [];
    gates = new Map();
    consumed = new Map();
    lastSignals = [];
    metrics = {};
    validationAttempts.clear();

    task = {
      phase: options.phase ?? "select",
      targetId: options.targetId ?? "screen",
      delayMs: options.delayMs ?? null,
      enabledRules: [...(options.enabledRules ?? RULE_IDS)],
      startedAt: activeTime,
      context: { ...(options.context ?? {}) },
    };

    if (experiment?.service === "public-service" && attempts.current &&
        (attempts.current.taskCode !== task.context.serviceCode || options.ready === false)) {
      finishAttempt("interrupted");
      attempts.reset();
    }

    // 새 화면은 로딩 완료 여부를 확인하기 전까지 측정을 멈춤
    if (options.ready === true) {
      pauseReasons.delete("notReady");
    } else {
      pauseReasons.add("notReady");
    }

    // 실제 화면이 변경된 경우에만 단계 이동 이력으로 기록
    if (navigation.at(-1)?.screenId !== screenId) {
      navigation.push({
        id: `${sessionId}:event:${++sequence}`,
        time: activeTime,
        screenId,
      });
    }

    writeLog("screen_enter", { task });
    publish("screen");

    // 화면 진입 시 왕복을 즉시 평가해 짧은 방문도 누락하지 않는다.
    if (isMeasuring()) tick();
    return screenVisitId;
  }

  function setPaused(reason, paused) {
    advanceClock();

    const wasPaused = pauseReasons.has(reason);

    if (paused) {
      pauseReasons.add(reason);
    } else {
      pauseReasons.delete(reason);
    }

    if (wasPaused !== paused) {
      writeLog("measurement_state", { reason, paused });
      publish("measurement");
      if (!paused && isMeasuring()) tick();
    }
  }

  function setTask(patch) {
    advanceClock();

    if (!screenVisitId) return;

    const next = { ...task, ...patch };

    const actionChanged =
      next.phase !== task.phase ||
      next.targetId !== task.targetId ||
      JSON.stringify(next.context) !== JSON.stringify(task.context);

    const changed =
      actionChanged ||
      next.delayMs !== task.delayMs ||
      JSON.stringify(next.enabledRules) !==
        JSON.stringify(task.enabledRules);

    if (!changed) return;

    task = {
      ...next,
      startedAt: actionChanged ? activeTime : task.startedAt,
    };

    if (actionChanged) {
      // 선택 전 근거가 다음 버튼이나 다른 카테고리 안내에 섞이지 않도록 초기화.
      events = [];
      gates = new Map();
      consumed = new Map();
      lastSignals = [];
      metrics = {};
    }

    writeLog("task_change", { task });

    // 도움 해제
    publish(actionChanged ? "resolved" : "task");
  }

  refreshSnapshot();

  return {
    config,
    finishAttempt,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    now: advanceClock,
    tick,
    record,
    // 서버 응답 같은 수명주기 사건은 탭이 숨겨져 있어도 기록한다.
    // 사용자 행동 평가용 events에는 넣지 않아 망설임 점수에 영향을 주지 않는다.
    recordLifecycleEvent(event) {
      advanceClock();
      if (!screenVisitId) return null;
      if (event.type === "submission_succeeded") finishAttempt("completed");
      return writeLog("behavior", { event: {
        ...event,
        id: `${sessionId}:event:${++sequence}`,
        time: activeTime,
        screenId,
        screenVisitId,
      } });
    },
    enterScreen,
    setTask,
    setPaused,
    setReady: (ready) => setPaused("notReady", !ready),

    // 실제 화면에서 선택 완료·검증 결과를 알려줄 때
    recordSelection(targetId) {
      const event = record({ type: "selection", targetId });
      if (event) publish("resolved");
      return event;
    },

    recordError: (targetId, code, attemptId) =>
      record({
        type: "validation_error",
        targetId,
        code,
        attemptId,
      }),

    completeAction() {
      setTask({ phase: "done" });
    },

    recordAiDisplay(context, result) {
      if (context.screenVisitId !== screenVisitId) return;
      advanceClock();
      writeLog("help", {
        status: "ai_display", requestId: result.requestId, source: result.source,
        waitMs: result.waitMs, reason: result.reason ?? null, promptVersion: result.promptVersion ?? null,
        guideKey: context.guideKey ?? null, helpScreenId: context.screenId,
      });
    },
    logHelp(data) {
      advanceClock();
      writeLog("help", data);
    },

    getLogs: () => [...logs],
  };
}
