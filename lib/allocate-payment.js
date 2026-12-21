// Shared by the browser and the Debt Tracker tools. Work in whole pennies.
function allocatePayment(debt, amount) {
  const cents = value => Math.round(value * 100);
  let remaining = cents(amount);
  if (!Number.isSafeInteger(remaining) || remaining <= 0) return [];
  const balances = new Map(debt.items.map(item => [item.id, cents(item.amount)]));
  for (const payment of debt.payments) {
    if (!balances.has(payment.itemId)) return [];
    balances.set(payment.itemId, balances.get(payment.itemId) - cents(payment.amount));
  }

  // Equal balances keep their original item order.
  const open = [...balances].filter(([, left]) => left > 0);
  const exact = open.find(([, left]) => left === remaining);
  if (exact) return [{ itemId: exact[0], amount: remaining / 100 }];

  const parts = [];
  for (const [itemId, left] of open.sort((a, b) => a[1] - b[1])) {
    const paid = Math.min(remaining, left);
    parts.push({ itemId, amount: paid / 100 });
    remaining -= paid;
    if (!remaining) return parts;
  }
  return []; // Never save a partial allocation of an overpayment.
}

if (typeof module !== "undefined") module.exports = allocatePayment;
