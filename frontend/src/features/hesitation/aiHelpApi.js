import { API_BASE_URL } from "../../apiBase.js";
import { RULE_IDS } from "./config.js";

export function supportsAiHelp(screenId, targetId) {
  return screenId === "KIOSK_SIDE" && /^(side-options|side-next|KIOSK_SIDE-\d{1,12})$/.test(targetId);
}

export async function requestAiHelp({ sessionId, screenVisitId, screenId, targetId, selectionComplete, isEditing, recentSignals }, signal) {
  const request = {
    requestId: crypto.randomUUID(), sessionId, screenVisitId, screenId, targetId,
    context: { selectionComplete, isEditing },
    recentSignals: [...new Set(recentSignals.map(s => s.ruleId).filter(id => RULE_IDS.includes(id)))],
  };
  const response = await fetch(`${API_BASE_URL}/api/ai/help`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request), signal,
  });
  if (!response.ok) throw new Error(`AI help HTTP ${response.status}`);
  const result = await response.json();
  const matches = ["requestId", "sessionId", "screenVisitId", "screenId", "targetId"]
    .every(key => result?.[key] === request[key]);
  if (!matches || !["ai", "fallback"].includes(result.source) ||
      typeof result.message !== "string" || !result.message.trim() ||
      !Array.isArray(result.steps) || result.steps.length < 1 || result.steps.length > 2 ||
      !result.steps.every(s => typeof s?.text === "string" && s.text.trim())) {
    throw new Error("Invalid AI help response");
  }
  return result;
}
