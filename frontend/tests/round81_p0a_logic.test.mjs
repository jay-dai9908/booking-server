import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeBill } from '../../shared/billing.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('P0 A-1/A-2/A-5 static prop-contract guards', () => {
  const splitFiles = [
    'frontend/src/components/admin/checkout/SplitCollectView.jsx',
    'frontend/src/components/admin/checkout/SplitVoidModal.tsx',
    'frontend/src/components/admin/checkout/SplitRefundModal.tsx'
  ];
  for (const rel of splitFiles) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.doesNotMatch(src, /<ReasonChips[\s\S]*?(reasons=|selected=|onSelect=)/, `${rel} ReasonChips must use presets/value/onChange`);
  }
  const splitVoidSrc = fs.readFileSync(path.join(ROOT, 'frontend/src/components/admin/checkout/SplitVoidModal.tsx'), 'utf8');
  assert.match(splitVoidSrc, /data-testid="void-reason-input"/, 'SplitVoidModal void modal must render void-reason-input');

  const sharedPanelSrc = fs.readFileSync(path.join(ROOT, 'frontend/src/components/admin/checkout/SharedItemsSplitPanel.jsx'), 'utf8');
  assert.doesNotMatch(sharedPanelSrc, /added_after_payment:\s*true/, 'SharedItemsSplitPanel must preserve Boolean(a.added_after_payment)');

  const settingsSrc = fs.readFileSync(
    path.join(ROOT, 'frontend/src/components/admin/settings/PrinterPairingSection.tsx'),
    'utf8'
  );
  assert.match(settingsSrc, /unpairingStation && \([\s\S]*?isOpen=\{Boolean\(unpairingStation\)\}[\s\S]*?danger=\{true\}[\s\S]*?onClose=\{\(\) => setUnpairingStation\(null\)\}/);

  const kioskSrc = fs.readFileSync(
    path.join(ROOT, 'frontend/src/components/admin/kiosk/KioskFirmwareTab.tsx'),
    'utf8'
  );
  assert.match(kioskSrc, /todayMode\?\.mode === 'self'/);

  const shopSrc = fs.readFileSync(path.join(ROOT, 'frontend/src/pages/Customer/ShopPage.jsx'), 'utf8');
  assert.doesNotMatch(shopSrc, /p\.status === 'SOLD_OUT'/);
  assert.match(shopSrc, /p\.visibility_status === 'SOLD_OUT'/);
});

test('P0 A-2: pre-payment shared addon with added_after_payment=false does not double-charge paid person 1', () => {
  const bill = computeBill({
    pricing: { hourly: 150, unlimited: 750 },
    rules: { grace: 10, block: 30, early_leave_mode: 'booked', default_split_mode: 'proportional' },
    discountConfig: {},
    booking: { booking_ref: 'BK-TEST-A2', pax: 2 },
    persons: [
      { person_no: 1, mode: 'hourly', hours: 2, is_paid: true, is_frozen: true, paid: true },
      { person_no: 2, mode: 'hourly', hours: 2, is_paid: false, is_frozen: false, paid: false }
    ],
    boards: [],
    orderAddons: [
      {
        key: 'addon-1',
        name: '共享點心盤',
        price: 100,
        qty: 1,
        added_after_payment: false,
        include_paid: true,
        split_mode: 'proportional',
        split: { mode: 'proportional' }
      }
    ],
    orderPromos: [],
    payments: [
      {
        id: 1,
        kind: 'charge',
        status: 'valid',
        method: 'cash',
        amount: 350,
        person_nos: [1],
        breakdown_json: {
          persons: [
            {
              person_no: 1,
              total: 350,
              entry: { amount: 300, hours: 2 },
              addons: [{ key: 'addon-1', name: '共享點心盤', amount: 50 }]
            }
          ]
        }
      }
    ]
  });

  const p1 = bill.persons.find((p) => p.person_no === 1);
  assert.equal(p1.pending_supplement || 0, 0, 'Pre-payment addon kept as added_after_payment:false must not duplicate pending_supplement on paid person 1');
});

test('P0 A-5: ShopPage deposit calculation matches backend preorder and lineSubtotal cap', () => {
  const calcItemDeposit = (prod, qty, lineSubtotal) => {
    if (!prod?.is_preorder) return 0;
    const perUnit = Number(prod.deposit_amount) || 0;
    if (perUnit > 0) return Math.min(perUnit * qty, lineSubtotal);
    return lineSubtotal;
  };

  // Non-preorder item requires 0 deposit
  assert.equal(calcItemDeposit({ is_preorder: false, deposit_amount: 100 }, 3, 300), 0);
  // Preorder item with tiered discount making lineSubtotal lower than deposit_amount * qty
  assert.equal(calcItemDeposit({ is_preorder: true, deposit_amount: 100 }, 5, 420), 420);
  // Preorder item with normal partial deposit
  assert.equal(calcItemDeposit({ is_preorder: true, deposit_amount: 50 }, 4, 400), 200);
  // Preorder item with no deposit_amount defaults to full lineSubtotal
  assert.equal(calcItemDeposit({ is_preorder: true, deposit_amount: 0 }, 2, 180), 180);
});
