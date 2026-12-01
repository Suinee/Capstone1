import { useEffect, useState } from "react";
import { API_BASE_URL } from "../../apiBase";
import "./KioskOrder.css";
import KioskHomeLogo from "./KioskHomeLogo";
import { KIOSK_SCREEN_IDS } from "../../features/hesitation/kioskHesitationConfig";
import { emitKioskHesitation } from "../../features/hesitation/kioskHesitationEvents";

function KioskOrder({
  selectedBaseMenu,
  onSelect,
  onCancel,
  onHome,

  isEditing = false,
  editDraft,
  onEditSelect,
  onEditConfirm,
  onEditCancel,
  onStepChange,
  onHesitationStateChange,
}) {
  const [menus, setMenus] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // TYPE = 단품/세트 선택
  // SET_SIZE = 미디움/라지 세트 선택
  const [step, setStep] = useState("TYPE");
  const screenId =
    step === "TYPE" ? KIOSK_SCREEN_IDS.ORDER_TYPE : KIOSK_SCREEN_IDS.SET_SIZE;

  useEffect(() => {
    onStepChange?.(step);
  }, [step, onStepChange]);

  useEffect(() => {
    const selectionComplete =
      isEditing &&
      Boolean(editDraft) &&
      (step === "TYPE"
        ? editDraft.menuType === "SINGLE"
        : editDraft.menuType === "SET");
    onHesitationStateChange?.({
      screenId,
      isEditing,
      loading,
      error: Boolean(error),
      selectionComplete,
      canProceed: !loading && !error && selectionComplete,
    });
  }, [
    screenId,
    step,
    loading,
    error,
    isEditing,
    editDraft,
    onHesitationStateChange,
  ]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_BASE_URL}/api/menus/category/BURGER`, {
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error("메뉴 데이터를 불러오지 못했습니다.");
        }

        return response.json();
      })
      .then((data) => {
        setMenus(data);
        setLoading(false);
      })
      .catch((error) => {
        if (error.name === "AbortError") return;
        console.error(error);
        setError("메뉴를 불러오는 중 오류가 발생했습니다.");
        setLoading(false);
      });

    return () => controller.abort();
  }, []);

  // 선택한 버거와 같은 그룹만 가져오기
  // 선택한 버거와 같은 그룹만 가져오기
  const filteredMenus = menus.filter(
    (menu) => menu.menuGroup === selectedBaseMenu?.menuGroup,
  );

  // 단품
  const singleMenu = filteredMenus.find((menu) => menu.menuType === "SINGLE");

  // 세트 종류들
  const setMenuOptions = filteredMenus.filter(
    (menu) => menu.menuType === "SET",
  );

  // 첫 번째 화면에서 세트를 대표해서 보여줄 메뉴
  const setRepresentative =
    setMenuOptions.find((menu) => menu.stockQuantity > 0) ?? setMenuOptions[0];

  const allSetsSoldOut =
    setMenuOptions.length > 0 &&
    setMenuOptions.every((menu) => menu.stockQuantity === 0);

  const availableSetPrices = setMenuOptions
    .filter((menu) => menu.stockQuantity > 0)
    .map((menu) => menu.price);

  const minSetPrice =
    availableSetPrices.length > 0
      ? Math.min(...availableSetPrices)
      : (setRepresentative?.price ?? 0);

  if (loading) {
    return (
      <div className="kiosk-page">
        <header className="header">
          <KioskHomeLogo onHome={onHome} />
        </header>
        <p className="status-message">메뉴를 불러오는 중입니다...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="kiosk-page">
        <header className="header">
          <KioskHomeLogo onHome={onHome} />
        </header>
        <p className="status-message error-message">{error}</p>
      </div>
    );
  }

  // ------------------------------------------------
  // 1단계 : 단품 / 세트 선택
  // ------------------------------------------------

  if (step === "TYPE") {
    return (
      <div className="kiosk-page">
        <header className="header">
          <KioskHomeLogo onHome={onHome} />

          <span className="menu-name">
            {selectedBaseMenu?.name
              ?.replace(" 단품", "")
              .replace(" 미디움세트", "")
              .replace(" 라지세트", "")}
          </span>
        </header>

        <main className="content">
          <h1 className="title">세트로 주문하시겠습니까?</h1>

          <div
            className="option-container"
            id="order-type-options"
            data-hesitation-target="order-type-options"
          >
            {/* 단품 */}
            {singleMenu && (
              <button
                className={`option-card ${
                  singleMenu.stockQuantity === 0 ? "sold-out" : ""
                } ${
                  isEditing && editDraft?.menuId === singleMenu.menuId
                    ? "is-selected"
                    : ""
                }`}
                disabled={singleMenu.stockQuantity === 0}
                data-hesitation-id={`single-${singleMenu.menuId}`}
                data-hesitation-action="select"
                onClick={() => {
                  emitKioskHesitation("SELECTION_COMPLETE", {
                    screenId: KIOSK_SCREEN_IDS.ORDER_TYPE,
                    itemId: singleMenu.menuId,
                  });
                  if (isEditing) {
                    onEditSelect(singleMenu);
                  } else {
                    onSelect(singleMenu);
                  }
                }}
              >
                <div className="image-box">
                  <img src={singleMenu.imageUrl} alt={singleMenu.name} />

                  {singleMenu.stockQuantity === 0 && (
                    <div className="sold-out-badge">품절</div>
                  )}
                </div>

                <span className="option-name">단품 선택</span>

                <span className="option-price">
                  {singleMenu.stockQuantity === 0
                    ? "품절"
                    : `₩${singleMenu.price.toLocaleString("ko-KR")}`}
                </span>
              </button>
            )}

            {/* 세트 */}
            {/* 세트 */}
            {setRepresentative && (
              <button
                className={`option-card ${allSetsSoldOut ? "sold-out" : ""} ${
                  isEditing && editDraft?.menuType === "SET"
                    ? "is-selected"
                    : ""
                }`}
                disabled={allSetsSoldOut}
                data-hesitation-id="choose-set"
                data-hesitation-action="select"
                onClick={() => {
                  emitKioskHesitation("SELECTION_COMPLETE", {
                    screenId: KIOSK_SCREEN_IDS.ORDER_TYPE,
                    itemId: "SET",
                  });
                  setStep("SET_SIZE");
                }}
              >
                <div className="image-box">
                  <img
                    src={setRepresentative.imageUrl}
                    alt={setRepresentative.name}
                  />

                  {allSetsSoldOut && <div className="sold-out-badge">품절</div>}
                </div>

                <span className="option-name">세트 선택</span>

                <span className="option-price">
                  {allSetsSoldOut
                    ? "품절"
                    : `₩${minSetPrice.toLocaleString("ko-KR")}~`}
                </span>
              </button>
            )}
          </div>

          {isEditing ? (
            <div className="order-edit-actions">
              <button
                className="cancel-button"
                data-hesitation-id="order-edit-cancel"
                onClick={onEditCancel}
              >
                취소하기
              </button>

              <button
                className="edit-confirm-button"
                data-hesitation-id="order-edit-confirm"
                disabled={editDraft?.menuType !== "SINGLE"}
                onClick={onEditConfirm}
              >
                수정하기
              </button>
            </div>
          ) : (
            <button
              className="cancel-button"
              data-hesitation-id="order-cancel"
              onClick={onCancel}
            >
              취소하기
            </button>
          )}
        </main>
      </div>
    );
  }

  // ------------------------------------------------
  // 2단계 : 미디움 / 라지 세트 선택
  // ------------------------------------------------

  const burgerName =
    selectedBaseMenu?.name
      ?.replace(" 단품", "")
      .replace(" 미디움세트", "")
      .replace(" 라지세트", "") ?? "버거";

  return (
    <div className="kiosk-page">
      <header className="header">
        <KioskHomeLogo onHome={onHome} />

        <span className="menu-name">{burgerName} 세트</span>
      </header>

      <main className="content">
        <h1 className="title">주문 확인하기</h1>

        <p className="status-message">세트 크기를 선택해주세요</p>

        <div
          className="option-container"
          id="set-size-options"
          data-hesitation-target="set-size-options"
        >
          {setMenuOptions.map((menu) => {
            const soldOut = menu.stockQuantity === 0;

            return (
              <button
                key={menu.menuId}
                className={`option-card ${soldOut ? "sold-out" : ""} ${
                  isEditing && editDraft?.menuId === menu.menuId
                    ? "is-selected"
                    : ""
                }`}
                disabled={soldOut}
                data-hesitation-id={`set-size-${menu.menuId}`}
                data-hesitation-action="select"
                onClick={() => {
                  emitKioskHesitation("SELECTION_COMPLETE", {
                    screenId: KIOSK_SCREEN_IDS.SET_SIZE,
                    itemId: menu.menuId,
                  });
                  if (isEditing) {
                    onEditSelect(menu);
                  } else {
                    onSelect(menu);
                  }
                }}
              >
                <div className="image-box">
                  <img src={menu.imageUrl} alt={menu.name} />

                  {soldOut && <div className="sold-out-badge">품절</div>}
                </div>

                <span className="option-name">{menu.name}</span>

                <span className="option-price">
                  {soldOut ? "품절" : `₩${menu.price.toLocaleString("ko-KR")}`}
                </span>
              </button>
            );
          })}
        </div>

        <div className="order-edit-actions">
          <button
            className="cancel-button"
            data-hesitation-id="set-size-back"
            onClick={() => setStep("TYPE")}
          >
            이전으로
          </button>

          {isEditing && (
            <button
              className="edit-confirm-button"
              data-hesitation-id="order-edit-confirm"
              disabled={editDraft?.menuType !== "SET"}
              onClick={onEditConfirm}
            >
              수정하기
            </button>
          )}
        </div>
      </main>
    </div>
  );
}

export default KioskOrder;
