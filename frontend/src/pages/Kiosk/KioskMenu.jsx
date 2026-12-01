import { useEffect, useState } from "react";
import { API_BASE_URL } from "../../apiBase";
import "./KioskMenu.css";
import KioskHomeLogo from "./KioskHomeLogo";
import { KIOSK_SCREEN_IDS } from "../../features/hesitation/kioskHesitationConfig";
import { emitKioskHesitation } from "../../features/hesitation/kioskHesitationEvents";

const burgerOptions = { SINGLE: "단품", SET: "세트" };

function KioskMenu({
  onSelectMenu,
  cart = [],
  onPayment,
  onEditCartItem,
  onRemoveCartItem,
  onHome,
  onHesitationStateChange,
}) {
  // 현재 선택한 카테고리
  const [selectedCategory, setSelectedCategory] = useState("BURGER");

  const [menus, setMenus] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const categories = [
    { value: "BURGER", label: "버거" },
    { value: "SIDE", label: "사이드" },
    { value: "DRINK", label: "음료" },
  ];

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_BASE_URL}/api/menus/category/${selectedCategory}`, {
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error("메뉴 조회 실패");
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
        setError("메뉴를 불러오지 못했습니다.");
        setLoading(false);
      });

    return () => controller.abort();
  }, [selectedCategory]);

  useEffect(() => {
    onHesitationStateChange?.({
      screenId: KIOSK_SCREEN_IDS.MENU,
      category: selectedCategory,
      loading,
      error: Boolean(error),
      selectionComplete: false,
      canProceed: !loading && !error,
    });
  }, [loading, error, selectedCategory, onHesitationStateChange]);

  // 버거는 같은 menuGroup을 하나로 묶어서 표시
  // 사이드 / 음료는 전부 표시
  const burgerGroups = new Map();

  if (selectedCategory === "BURGER") {
    menus.forEach((menu) => {
      const key = menu.menuGroup ?? menu.menuId;
      const current = burgerGroups.get(key);

      const available = Number(menu.stockQuantity) > 0;
      const currentAvailable = current
        ? Number(current.stockQuantity) > 0
        : false;

      if (
        !current ||
        (available && !currentAvailable) ||
        (available &&
          currentAvailable &&
          menu.menuType === "SINGLE" &&
          current.menuType !== "SINGLE")
      ) {
        burgerGroups.set(key, menu);
      }
    });
  }

  const displayMenus =
    selectedCategory === "BURGER" ? Array.from(burgerGroups.values()) : menus;

  // 장바구니 총 가격
  const cartTotal = cart.reduce((sum, item) => sum + (item.totalPrice || 0), 0);

  // 장바구니 총 수량
  const cartCount = cart.reduce((sum, item) => sum + (item.quantity || 0), 0);

  return (
    <div className="kiosk-page kiosk-menu-page">
      {/* 상단 */}
      <header className="header">
        <KioskHomeLogo onHome={onHome} />
        <span className="menu-name">메뉴 선택</span>
      </header>

      <main className="menu-layout">
        {/* 왼쪽 카테고리 */}
        <aside className="category-sidebar">
          {categories.map((category) => (
            <button
              key={category.value}
              type="button"
              className={`category-button ${
                selectedCategory === category.value ? "active" : ""
              }`}
              data-hesitation-id={`category-${category.value}`}
              data-hesitation-action="category"
              onClick={() => {
                if (selectedCategory === category.value) return;
                // 카테고리가 바뀐 즉시 측정을 끄고 새 메뉴의 응답을 기다립니다.
                setLoading(true);
                setError("");
                setSelectedCategory(category.value);
              }}
            >
              {category.label}
            </button>
          ))}
        </aside>

        {/* 오른쪽 메뉴 */}
        <section className="menu-content">
          <h1 className="title">
            {selectedCategory === "BURGER" && "버거를 선택해주세요"}

            {selectedCategory === "SIDE" && "사이드 메뉴를 선택해주세요"}

            {selectedCategory === "DRINK" && "음료를 선택해주세요"}
          </h1>

          {loading && (
            <p className="status-message">메뉴를 불러오는 중입니다...</p>
          )}

          {error && <p className="status-message error-message">{error}</p>}

          {!loading && !error && (
            <div
              className="menu-grid"
              id="menu-options"
              data-hesitation-target="menu-options"
            >
              {displayMenus.map((menu) => {
                const soldOut = menu.stockQuantity === 0;

                return (
                  <button
                    key={menu.menuId}
                    type="button"
                    className={`menu-card ${soldOut ? "sold-out" : ""}`}
                    disabled={soldOut}
                    data-hesitation-id={`menu-${menu.menuId}`}
                    data-hesitation-action="select"
                    onClick={() => {
                      emitKioskHesitation("SELECTION_COMPLETE", {
                        screenId: KIOSK_SCREEN_IDS.MENU,
                        itemId: menu.menuId,
                      });
                      onSelectMenu(menu);
                    }}
                  >
                    <div className="menu-image-box">
                      <img src={menu.imageUrl} alt={menu.name} />

                      {soldOut && (
                        <span className="sold-out-badge">품절</span>
                      )}
                    </div>

                    <span className="menu-card-name">
                      {selectedCategory === "BURGER"
                        ? menu.name
                            .replace(" 단품", "")
                            .replace(" 미디움세트", "")
                            .replace(" 라지세트", "")
                        : menu.name}
                    </span>

                    {/* 사이드 / 음료 가격 */}
                    {selectedCategory !== "BURGER" && (
                      <span className="menu-card-price">
                        {soldOut
                          ? "품절"
                          : `₩${menu.price.toLocaleString("ko-KR")}`}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <footer className="cart-summary" aria-label="장바구니">
        <div className="cart-summary-top">
          <div className="cart-title">
            주문서
            <span className="cart-count">{cartCount}</span>
          </div>

          <div className="cart-total">
            <span>총 결제 금액</span>

            <strong>{cartTotal.toLocaleString("ko-KR")}원</strong>
          </div>
        </div>

        <div className="cart-items">
          {cart.length === 0 && <p className="cart-empty">담은 메뉴가 없습니다</p>}
          {cart.map((item) => (
            <div className="cart-item" key={item.cartId}>
              <button
                type="button"
                className="cart-item-edit"
                data-hesitation-id={`cart-edit-${item.cartId}`}
                onClick={() => onEditCartItem(item)}
                aria-label={`${item.selectedMenu?.name} 주문 수정`}
              >
                <div className="cart-item-info">
                  <strong>{item.selectedMenu?.name}</strong>

                  <span>
                    {[
                      burgerOptions[item.selectedMenu?.menuType],
                      item.selectedSide?.name,
                      item.selectedDrink?.name,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>

                <div className="cart-item-quantity">{item.quantity}개</div>

                <strong className="cart-item-price">
                  {item.totalPrice?.toLocaleString("ko-KR")}원
                </strong>
              </button>

              <button
                type="button"
                className="cart-item-delete"
                data-hesitation-id={`cart-remove-${item.cartId}`}
                onClick={() => onRemoveCartItem(item.cartId)}
                aria-label={`${item.selectedMenu?.name} 주문 삭제`}
              >
                ×
              </button>
            </div>
          ))}
        </div>

        <button
          type="button"
          className="cart-payment-button"
          data-hesitation-id="cart-checkout"
          disabled={cart.length === 0}
          onClick={onPayment}
        >
          결제하기
        </button>
      </footer>
    </div>
  );
}

export default KioskMenu;
