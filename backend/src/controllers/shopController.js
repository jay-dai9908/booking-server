// Thin controller facade — re-exports domain handlers while preserving all named exports.
export { createProductOrder } from '../services/shop/shopOrderCreateService.js';
export {
  getPublicProducts,
  getPublicPaymentMethods,
  updateRemittanceLast5,
  adminUpdateRemittanceLast5,
  getMyProductOrders
} from '../services/shop/shopOrderService.js';
export {
  getAdminProductOrders,
  verifyOrderPayment,
  collectOrderBalance,
  notifyOrderArrival
} from '../services/shop/shopAdminVerifyService.js';
export {
  updateAdminOrder,
  cancelAdminOrder
} from '../services/shop/shopAdminOrderManageService.js';
export {
  releaseOrderPoolAccount,
  getAdminAccountPool,
  batchImportAccountPool,
  updateAccountPoolItem
} from '../services/shop/accountPoolAdminService.js';
export {
  getAdminPaymentMethods,
  updateAdminPaymentMethod,
  updateShopGlobalSettings,
  getAdminProducts,
  createAdminProduct,
  updateAdminProduct
} from '../services/shop/shopCatalogAdminService.js';
