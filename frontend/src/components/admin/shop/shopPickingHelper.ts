import type { ShopOrder } from '@shared/types/shop.js';
import type { PickingProductTotal, PickingSummary, PickingUnparsedNote } from './shopTypes';

export function computePickingSummary(
  showPickingModal: boolean,
  orders: ShopOrder[],
  selectedOrderIds: number[]
): PickingSummary {
  if (!showPickingModal) {
    return {
      targetOrders: [],
      products: [],
      beadColors: [],
      totalBeadBags: 0,
      unparsedNotes: []
    };
  }

  const targetOrders =
    selectedOrderIds.length > 0
      ? orders.filter((o) => selectedOrderIds.includes(o.id))
      : orders.filter((o) => o.order_status !== 'cancelled' && o.order_status !== 'picked_up');

  const productTotals = new Map<string, PickingProductTotal>();
  const beadColorTotals = new Map<string, number>();
  const unparsedNotes: PickingUnparsedNote[] = [];

  for (const order of targetOrders) {
    for (const item of order.items || []) {
      const key = item.product_code_snapshot || item.product_name_snapshot;
      const prevProd = productTotals.get(key) || {
        code: item.product_code_snapshot,
        name: item.product_name_snapshot,
        qty: 0,
        ordersCount: 0
      };
      prevProd.qty += item.quantity || 0;
      prevProd.ordersCount += 1;
      productTotals.set(key, prevProd);

      if (item.customization_note) {
        const noteStr = String(item.customization_note);
        const regex = /([A-Za-z]+\d+)\s*[×xX*]\s*(\d+)/g;
        let match: RegExpExecArray | null;
        let foundAny = false;
        while ((match = regex.exec(noteStr)) !== null) {
          foundAny = true;
          const rawCode = match[1].toUpperCase().replace(/^ZG(\d+)$/, 'Z$1');
          const bagCount = parseInt(match[2], 10) || 0;
          if (bagCount > 0) {
            beadColorTotals.set(rawCode, (beadColorTotals.get(rawCode) || 0) + bagCount);
          }
        }
        if (!foundAny) {
          unparsedNotes.push({
            order_ref: order.order_ref,
            customer: order.user?.name || '顧客',
            qty: item.quantity,
            note: noteStr
          });
        }
      }
    }
  }

  const sortedBeadColors = Array.from(beadColorTotals.entries()).sort(([a], [b]) =>
    a.localeCompare(b, undefined, { numeric: true })
  );

  return {
    targetOrders,
    products: Array.from(productTotals.values()),
    beadColors: sortedBeadColors,
    totalBeadBags: sortedBeadColors.reduce((sum, [, q]) => sum + q, 0),
    unparsedNotes
  };
}
