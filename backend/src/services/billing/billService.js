// @ts-check
import {
  buildInitialDraft,
  assertEnabledPaymentMethod,
  resolveConfiguredPaymentMethodKey,
  getNextDailySeq,
  resolveBillingDate,
  nextSerialNo,
  currentRevOf,
  refreshBillingCache
} from './billHelpers.js';
import { getBookingBill, saveDraft } from './billDraftService.js';
import { addPromoToBill, removePromoFromBill } from './billPromoService.js';
import { planPassTenders, quotePassTenders } from './passTenderService.js';
import {
  collectPayment,
  supplementPayment,
  refundPayment,
  voidPayment,
  markUnpaid,
  waivePayment
} from './paymentMutationService.js';

export {
  buildInitialDraft,
  assertEnabledPaymentMethod,
  resolveConfiguredPaymentMethodKey,
  getNextDailySeq,
  resolveBillingDate,
  nextSerialNo,
  currentRevOf,
  refreshBillingCache,
  getBookingBill,
  saveDraft,
  addPromoToBill,
  removePromoFromBill,
  planPassTenders,
  quotePassTenders,
  collectPayment,
  supplementPayment,
  refundPayment,
  voidPayment,
  markUnpaid,
  waivePayment
};

export default {
  getNextDailySeq,
  getBookingBill,
  saveDraft,
  refreshBillingCache,
  collectPayment,
  supplementPayment,
  refundPayment,
  voidPayment,
  markUnpaid,
  waivePayment
};
