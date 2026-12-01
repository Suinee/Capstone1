import { useEffect } from "react";

// 기존 키오스크와 같은 시연용 직원 호출 안내입니다.
export default function HelpStaffDialog({ dialogRef }) {
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    let timer;
    const handleToggle = () => {
      clearTimeout(timer);
      if (dialog.open) timer = setTimeout(() => dialog.close(), 4000);
    };
    dialog.addEventListener("toggle", handleToggle);
    return () => {
      clearTimeout(timer);
      dialog.removeEventListener("toggle", handleToggle);
    };
  }, [dialogRef]);

  return (
    <dialog ref={dialogRef} className="help-staff-dialog" aria-label="직원 호출 안내">
      <div role="status">
        <h2>직원을 호출하였습니다.</h2>
        <p>잠시만 기다려 주세요.</p>
      </div>
      <form method="dialog"><button type="submit">닫기</button></form>
    </dialog>
  );
}
