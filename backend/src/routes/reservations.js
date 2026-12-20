import express from 'express';
import { createReservation, getAdminReservations, getAdminReservationDetails, getMyReservations, cancelReservation, adminCancelReservation, adminCreateReservation, updateAttendance, archiveReservationRecord, deleteReservationRecord, moveSeat, swapSeats, getSessionSeats, extendReservation, updatePaymentStatus, updateAmount, updateReservationNotes, adminUpdateReservationNotes, getAdminNavBadges, adminQuickLookup, getReservationEntryPassHandler } from '../controllers/reservationController.js';
import { verifyToken, requireAdmin, requireAnyPermission, requireRegisteredUser } from '../middlewares/authMiddleware.js';
import { verifySelfWorkToken, extractSelfWorkTokenFromReq } from '../services/selfService/workToken.js';

import { modifyBookingEquipment, adminModifyBookingEquipment } from '../controllers/equipmentController.js';
import {
  getPrepayOptionsHandler,
  postPrepayQuoteHandler,
  patchRemittanceLast5Handler,
  getAdminPrepaysHandler,
  verifyAdminPrepayHandler,
  mismatchAdminPrepayHandler,
  markOverpaidRefundedHandler,
  remindAdminPrepayHandler,
  releasePrepayPoolAccountHandler
} from '../controllers/prepayController.js';
import { prepayQuoteLimiter, entryPassLimiter, reservationCreateLimiter } from '../middlewares/rateLimiter.js';

const router = express.Router();

const reservationStaffAuth = [verifyToken, requireAnyPermission(['reservations', 'seating', 'weekly'])];
const prepayStaffAuth = [verifyToken, requireAnyPermission(['reservations', 'shop'])];

router.get('/prepay-options', verifyToken, requireRegisteredUser, getPrepayOptionsHandler);
router.post('/prepay-quote', verifyToken, requireRegisteredUser, prepayQuoteLimiter, postPrepayQuoteHandler);
router.patch('/:booking_ref/prepay/remittance', verifyToken, requireRegisteredUser, patchRemittanceLast5Handler);
const allowCustomerOrSelfWorkToken = async (req, res, next) => {
  const scopedToken = extractSelfWorkTokenFromReq(req);
  if (scopedToken) {
    const verified = verifySelfWorkToken(scopedToken);
    if (!verified.valid) {
      return res.status(401).json({ error: verified.reason === 'expired' ? '連結已過期，請從我的預約開啟' : '無效的連結憑證' });
    }
    if (req.params?.booking_ref && verified.ref !== req.params.booking_ref) {
      return res.status(403).json({ error: '此連結無權存取這筆預約' });
    }
    req.selfWorkAuth = { via: 'token', bookingRef: verified.ref };
    return next();
  }
  return verifyToken(req, res, (err) => {
    if (err) return next(err);
    return requireRegisteredUser(req, res, next);
  });
};

router.get('/:booking_ref/entry', allowCustomerOrSelfWorkToken, entryPassLimiter, getReservationEntryPassHandler);

router.get('/admin/prepays', ...prepayStaffAuth, getAdminPrepaysHandler);
router.post('/admin/prepays/:booking_ref/verify', ...prepayStaffAuth, verifyAdminPrepayHandler);
router.post('/admin/prepays/:booking_ref/mismatch', ...prepayStaffAuth, mismatchAdminPrepayHandler);
router.post('/admin/prepays/:booking_ref/overpaid-refunded', ...prepayStaffAuth, markOverpaidRefundedHandler);
router.post('/admin/prepays/:booking_ref/remind', ...prepayStaffAuth, remindAdminPrepayHandler);
router.post('/admin/prepays/:booking_ref/release-account', ...prepayStaffAuth, releasePrepayPoolAccountHandler);

router.post('/', verifyToken, requireRegisteredUser, reservationCreateLimiter, createReservation);
router.get('/my', verifyToken, requireRegisteredUser, getMyReservations);
router.delete('/:id', verifyToken, requireRegisteredUser, cancelReservation);
router.patch('/:booking_ref/notes', verifyToken, requireRegisteredUser, updateReservationNotes);
router.patch('/:booking_ref/equipment', verifyToken, requireRegisteredUser, modifyBookingEquipment);
router.post('/:id/archive', ...reservationStaffAuth, archiveReservationRecord);
router.delete('/:id/record', ...reservationStaffAuth, deleteReservationRecord);
router.get('/admin/nav-badges', verifyToken, requireAdmin, getAdminNavBadges);
router.get('/admin/quick-lookup', verifyToken, requireAnyPermission(['reservations', 'seating', 'shop', 'members', 'coupons', 'accounting', 'weekly']), adminQuickLookup);
router.get('/admin', ...reservationStaffAuth, getAdminReservations);
router.get('/admin/:booking_ref/details', ...reservationStaffAuth, getAdminReservationDetails);
router.post('/admin', ...reservationStaffAuth, adminCreateReservation);
router.post('/admin/:booking_ref/cancel', ...reservationStaffAuth, adminCancelReservation);
router.patch('/admin/:booking_ref/notes', ...reservationStaffAuth, adminUpdateReservationNotes);
router.patch('/admin/:booking_ref/equipment', verifyToken, requireAnyPermission(['reservations', 'seating', 'weekly', 'equipment']), adminModifyBookingEquipment);
router.post('/admin/:booking_ref/extend', ...reservationStaffAuth, extendReservation);
router.patch('/admin/:booking_ref/payment', ...reservationStaffAuth, updatePaymentStatus);
router.patch('/admin/:booking_ref/amount', ...reservationStaffAuth, updateAmount);
router.patch('/:id/attendance', ...reservationStaffAuth, updateAttendance);
router.put('/admin/move-seat', ...reservationStaffAuth, moveSeat);
router.put('/admin/swap-seats', ...reservationStaffAuth, swapSeats);
router.get('/admin/sessions/:id/seats', ...reservationStaffAuth, getSessionSeats);

export default router;


