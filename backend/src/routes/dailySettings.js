import express from 'express';
import {
  getDailySetting,
  getDailySettingsRange,
  updateDailySetting,
  updateDayType,
  batchUpdateDailySettings,
  getGlobalSetting,
  updateGlobalSetting,
  getClosureImpactHandler,
  getClosureImpactCsvHandler,
  postClosureCancelHandler,
  postClosureNotifySingleHandler
} from '../controllers/dailySettingController.js';
import {
  getPublicPricePeriods,
  listPricePeriods,
  previewPricePeriodImpact,
  createPricePeriod,
  updatePricePeriod,
  endEarlyPricePeriod,
  deletePricePeriod
} from '../controllers/pricePeriodController.js';
import { verifyToken, requireAdmin, requirePermission } from '../middlewares/authMiddleware.js';

const router = express.Router();

router.get('/global', getGlobalSetting);
router.put('/global', verifyToken, requireAdmin, updateGlobalSetting);
router.get('/range', getDailySettingsRange);

router.get('/price-periods/public', getPublicPricePeriods);
router.get('/price-periods', verifyToken, requirePermission('sessions'), listPricePeriods);
router.post('/price-periods/preview-impact', verifyToken, requirePermission('sessions'), previewPricePeriodImpact);
router.post('/price-periods', verifyToken, requirePermission('sessions'), createPricePeriod);
router.put('/price-periods/:id', verifyToken, requirePermission('sessions'), updatePricePeriod);
router.post('/price-periods/:id/end-early', verifyToken, requirePermission('sessions'), endEarlyPricePeriod);
router.delete('/price-periods/:id', verifyToken, requirePermission('sessions'), deletePricePeriod);

router.post('/batch', verifyToken, requirePermission('sessions'), batchUpdateDailySettings);
router.put('/day-type', verifyToken, requirePermission('sessions'), updateDayType);

router.get('/', getDailySetting);
router.put('/', verifyToken, requirePermission('sessions'), updateDailySetting);

router.get('/:date/closure-impact.csv', verifyToken, requirePermission('sessions'), getClosureImpactCsvHandler);
router.get('/:date/closure-impact', verifyToken, requirePermission('sessions'), getClosureImpactHandler);
router.post('/:date/closure/cancel', verifyToken, requirePermission('sessions'), postClosureCancelHandler);
router.post('/:date/closure/notify', verifyToken, requirePermission('sessions'), postClosureNotifySingleHandler);

export default router;

