import { useRef, useState } from "react";
import useHesitation from "../useHesitation.js";
import AIHelpPanel from "./AIHelpPanel.jsx";
import useHelpPanelPosition from "../useHelpPanelPosition.js";
import useHelpTextScale from "../useHelpTextScale.js";
import HelpStaffDialog from "./HelpStaffDialog.jsx";

const instructions = {
  "app:home": "체험할 서비스를 선택해 주세요.",
  "app:experiment": "기록 용도와 실험 조건을 선택한 뒤 시작해 주세요.",
  "app:admin": "관리할 메뉴 항목을 확인해 주세요.",
  "public:home": "체험할 민원 서비스를 선택해 주세요.",
  "public:history": "목록에서 확인할 신청내역을 찾아 주세요.",
  "public:resident:detail": "문서 발급 안내를 확인한 뒤 신청 화면으로 이동해 주세요.",
  "public:tax:detail": "납세증명 발급 안내를 확인해 주세요.",
  "public:moving:0": "안내를 읽고 전입신고를 시작해 주세요.",
  "public:moving:5": "전입신고 결과를 확인해 주세요.",
  "public:receipt": "체험 확인서를 확인해 주세요.",
  "kiosk:payment-status": "화면에 표시된 결제 진행 상태를 확인해 주세요.",
};

// 안내·완료 페이지에서는 참여자가 요청했을 때만 3단계 도움을 연다.
export default function PageAiHelp({ page, rootRef }) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef(null);
  const staffDialogRef = useRef(null);
  const { sessionId, screenVisitId } = useHesitation();
  useHelpPanelPosition(rootRef, panelRef, open, true);
  useHelpTextScale(rootRef, open && Boolean(screenVisitId && instructions[page]));
  if (!screenVisitId || !instructions[page]) return null;
  return <aside className="public-help-ui page-ai-help" data-hesitation-ignore>
    <HelpStaffDialog dialogRef={staffDialogRef} />
    <div className="help-panel-spacer" aria-hidden="true" />
    {open ? <section ref={panelRef} className="help-panel public-help-panel help-panel--detailed" aria-label="3단계 화면 도움">
      <div aria-live="polite" tabIndex={0}><AIHelpPanel context={{sessionId, screenVisitId, screenId:page,
        targetId:"screen", guideKey:page, recentSignals:[]}} fallbackText={instructions[page]} /></div>
      <div className="public-help-actions">
        <button type="button" onClick={() => { setOpen(false); staffDialogRef.current?.showModal(); }}>직원 호출</button>
        <button type="button" onClick={() => setOpen(false)}>닫기</button>
      </div>
    </section> : <button type="button" className="public-help-launcher" onClick={() => setOpen(true)}>AI 화면 도움</button>}
  </aside>;
}
