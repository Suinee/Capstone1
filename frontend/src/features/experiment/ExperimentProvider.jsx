import { useCallback, useMemo, useState } from "react";
import { ExperimentContext } from "./useExperiment.js";
import { createExperiment, readExperiment, saveExperiment, readExperimentSettings, saveExperimentSettings } from "./experimentSession.js";

export default function ExperimentProvider({ children }) {
  const [{ experiment, settingsByService }, setSession] = useState(() => {
    let experiment = null;
    let settingsByService = {};
    try {
      experiment = readExperiment(window.sessionStorage);
      settingsByService = readExperimentSettings(window.sessionStorage);
    } catch { /* 사이트 저장소가 차단되면 설정 전 상태로 시작한다. */ }
    if (experiment && !settingsByService[experiment.service]) {
      settingsByService[experiment.service] = { mode: experiment.mode, dataset: experiment.dataset };
    }
    return { experiment, settingsByService };
  });
  const startExperiment = useCallback((mode, service, dataset) => {
    const next = saveExperiment(window.sessionStorage, createExperiment(mode, service, dataset));
    const settingsByService = saveExperimentSettings(window.sessionStorage, service, next);
    setSession({ experiment: next, settingsByService });
    return next;
  }, []);
  const value = useMemo(() => ({ experiment, settingsByService, startExperiment }), [experiment, settingsByService, startExperiment]);
  return <ExperimentContext.Provider value={value}>{children}</ExperimentContext.Provider>;
}
