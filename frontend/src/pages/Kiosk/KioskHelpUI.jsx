import { useEffect, useRef } from "react";
import useHesitation from "../../features/hesitation/useHesitation";
import { getKioskHelpContent } from "../../features/hesitation/helpContent";
import useKioskHelpHighlight from "../../features/hesitation/useKioskHelpHighlight";
import useHelpPanelPosition from "../../features/hesitation/useHelpPanelPosition";
import useHelpTextScale from "../../features/hesitation/useHelpTextScale";
import AIHelpPanel from "../../features/hesitation/components/AIHelpPanel";
import "./KioskHelpUI.css";

export default function KioskHelpUI({ rootRef, getContent = getKioskHelpContent }) {
  const {
    screenId,
    screenVisitId,
    measuring,
    sessionId,
    task,
    lastSignals,
    help,
    openHelp,
    closeHelp,

    helpDialogMode: dialogMode,
    setHelpDialogMode: setDialogMode,
  } = useHesitation();

  const dialogRef = useRef(null);
  const panelRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (dialogMode !== null) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [dialogMode]);

  useEffect(() => {
    if (dialogMode !== "staff") return;

    const timer = window.setTimeout(() => {
      setDialogMode(null);
    }, 4000);

    return () => window.clearTimeout(timer);
  }, [dialogMode, setDialogMode]);

  const content = getContent(screenId, help.helpKey, task);
  const level = Math.max(1, Math.min(3, help.level));

  // 이전 화면의 도움 상태가 잠깐 남아 있어도 표시하지 않습니다.
  const showHelp =
    measuring &&
    help.status === "visible" &&
    help.screenVisitId === screenVisitId &&
    dialogMode === null;

  useKioskHelpHighlight({
    rootRef,
    targetId: help.highlightTargetId,
    enabled: showHelp,
    level,
  });
  useHelpPanelPosition(rootRef, panelRef, showHelp, level === 3);
  useHelpTextScale(rootRef, showHelp && level === 3);

  const handleScreenHelp = () => {
    setDialogMode(null);
    openHelp();
  };

  const handleStaffCall = () => {
    closeHelp();
    setDialogMode("staff");
  };

  const targetId = help.highlightTargetId ?? task.targetId;
  let guideKey = help.helpKey === "screen" ? screenId : help.helpKey;
  if (screenId.startsWith("finance:")) guideKey = "finance-" + task.phase;
  if (guideKey === "choose-menu" && task.context.category === "BURGER") guideKey = "choose-menu-burger";
  const aiContext = {
    sessionId,
    screenId,
    screenVisitId,
    targetId,
    guideKey,
    selectionComplete: task.context.selectionComplete,
    isEditing: task.context.isEditing,
    recentSignals: lastSignals,
  };

  return (
    <div className="kiosk-help-ui" data-hesitation-ignore>
      <div className="help-panel-spacer" aria-hidden="true" />
      {!showHelp && dialogMode === null && (
        <button type="button" className="public-help-launcher" onClick={() => openHelp(3)}>AI 상세 도움</button>
      )}
      <dialog
        ref={dialogRef}
        className="kiosk-help-dialog"
        aria-labelledby="kiosk-help-dialog-title"
        onCancel={() => setDialogMode(null)}
      >
        {dialogMode === "request" && (
          <>
            <h2 id="kiosk-help-dialog-title">어떤 도움이 필요하신가요?</h2>

            <p>화면 안내를 받거나 직원을 호출할 수 있습니다.</p>

            <div className="kiosk-help-actions">
              <button
                type="button"
                className="kiosk-help-primary"
                onClick={handleScreenHelp}
              >
                화면 도움 받기
              </button>

              <button type="button" onClick={handleStaffCall}>
                직원 호출
              </button>

              <button type="button" onClick={() => setDialogMode(null)}>
                닫기
              </button>
            </div>
          </>
        )}

        {dialogMode === "staff" && (
          <div role="status">
            <h2 id="kiosk-help-dialog-title">직원을 호출하였습니다.</h2>
            <p>잠시만 기다려 주세요.</p>
          </div>
        )}
      </dialog>

      {showHelp && (
        <section
          ref={panelRef}
          className={`help-panel kiosk-help-panel kiosk-help-panel--level-${level}${level === 3 ? " help-panel--detailed" : ""}`}
          aria-label={`${level}단계 도움 안내`}
        >
          <div className="kiosk-help-heading">
            <span className="kiosk-help-badge">{level}단계</span>

            <h2>{level === 3 ? "상세 도움" : content.title}</h2>
          </div>

          <div id="kiosk-context-help-text" aria-live="polite" tabIndex={0}>
            {level < 3 ? (
              <p>{content.levels[level - 1]}</p>
            ) : (
              <AIHelpPanel
                key={`${sessionId}:${screenVisitId}:${targetId}:${guideKey}:${aiContext.selectionComplete}:${aiContext.isEditing}`}
                context={aiContext}
                fallbackText={content.levels[1]}
              />
            )}
          </div>

          <div className="kiosk-help-panel-actions">
            <button type="button" onClick={handleStaffCall}>
              직원 호출
            </button>

            <button type="button" onClick={closeHelp}>
              닫기
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
