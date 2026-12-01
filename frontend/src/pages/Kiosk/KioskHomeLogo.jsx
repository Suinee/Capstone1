import "./KioskHomeLogo.css";

export default function KioskHomeLogo({ onHome, className = "logo" }) {
  return (
    <button
      type="button"
      className={`kiosk-home-logo ${className}`}
      aria-label="ADAPTI 메인 화면으로 돌아가기"
      data-hesitation-id="kiosk-logo-home"
      onClick={onHome}
    >
      ADAPTI
    </button>
  );
}
