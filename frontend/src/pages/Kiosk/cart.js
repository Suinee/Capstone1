export function getCartItemKey(order) {
  return JSON.stringify([
    order.selectedMenu.menuId,
    order.selectedMenu.menuType ?? null,
    order.selectedSide?.menuId ?? null,
    order.selectedDrink?.menuId ?? null,
  ]);
}

export function getOrderTotalPrice(order) {
  const optionPrice = order.selectedMenu?.menuType === "SET"
    ? Number(order.selectedSide?.setExtraPrice ?? 0) +
      Number(order.selectedDrink?.setExtraPrice ?? 0)
    : 0;
  return (Number(order.selectedMenu?.price ?? 0) + optionPrice) * order.quantity;
}

function withQuantity(order, quantity) {
  const item = { ...order, quantity };
  return { ...item, totalPrice: getOrderTotalPrice(item) };
}

export function addCartItem(cart, order) {
  const key = getCartItemKey(order);
  const existing = cart.find((item) => getCartItemKey(item) === key);
  if (!existing) {
    return [...cart, withQuantity({ ...order, cartId: crypto.randomUUID() }, order.quantity)];
  }
  // 기존 행의 위치와 ID를 유지하며 선택한 수량을 더한다.
  return cart.map((item) => item.cartId === existing.cartId
    ? withQuantity(item, item.quantity + order.quantity)
    : item);
}

export function updateCartItem(cart, cartId, order) {
  const key = getCartItemKey(order);
  const existing = cart.find((item) => item.cartId !== cartId && getCartItemKey(item) === key);
  if (existing) {
    return cart.filter((item) => item.cartId !== cartId).map((item) =>
      item.cartId === existing.cartId
        ? withQuantity(item, item.quantity + order.quantity)
        : item);
  }
  return cart.map((item) => item.cartId === cartId
    ? withQuantity({ ...order, cartId }, order.quantity)
    : item);
}
