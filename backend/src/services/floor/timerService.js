// @ts-check
import prisma from '../../prismaClient.js';
import { resolveBillingStartAt, isPersonPaid } from './checkInService.js';
import { lockDaySessionsAndSeats, syncWalkInSeatHolds } from '../seating/layoutService.js';
import { getAdminDeviceInfo } from '../../utils/deviceParser.js';
import { log as auditLog } from '../audit/auditService.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import displayBus from '../display/displayBus.js';
import { asServiceError, isTestEnv, txAsDb } from '../booking/bookingHelpers.js';
import { computeAfterPaymentBoardFee } from './boardFeeHelper.js';
import { applyReturnBoardTx } from './boardMutationTx.js';
import { closeOpenPersonPausesTx, executeUndoLeaveAllTx } from './timerUndoLeaveHelper.js';

/**
 * @typedef {import('../booking/bookingHelpers.js').ApiRequest} ApiRequest
 * @typedef {import('../booking/bookingHelpers.js').ApiResponse} ApiResponse
 */

export const TIMER_ACTION_WHITELIST = ['pause', 'resume', 'end', 'restart', 'start', 'undo_leave_all'];

/**
 * Handle per-person or group timer actions: pause, resume, end, restart, start, undo_leave_all.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export async function handleTimer(req, res) {
  const { booking_ref } = req.params;
  const body = req.body || {};
  const action = String(body.action || '');
  const person_nos = body.person_nos === undefined ? 'all' : body.person_nos;
  const reason = body.reason;
  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);

  if (!TIMER_ACTION_WHITELIST.includes(action)) {
    return res.status(400).json({ error: '不認得的計時動作', code: 'UNKNOWN_TIMER_ACTION' });
  }

  try {
    /** @type {string | null} */
    let preDateStr = null;
    if (['undo_leave_all', 'end', 'start', 'restart'].includes(action)) {
      const preRes = await prisma.reservation.findFirst({
        where: { booking_ref, status: { not: 'cancelled' } },
        include: { session: true },
        orderBy: { session: { start_time: 'asc' } }
      });
      if (!preRes) {
        return res.status(404).json({ error: '找不到此筆預約' });
      }
      preDateStr = toTaipeiDateString(preRes.session.session_date);
    }

    const timerResult = await prisma.$transaction(async (tx) => {
      const db = txAsDb(tx);
      if (['undo_leave_all', 'end', 'start', 'restart'].includes(action) && preDateStr) {
        await lockDaySessionsAndSeats(db, preDateStr);
      }
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

      const rawAt = body.now || body.at;
      const now = isTestEnv() && rawAt ? new Date(String(rawAt)) : new Date();

      if (action === 'undo_leave_all') {
        return await executeUndoLeaveAllTx(tx, { booking_ref, now, staffName, staffId, deviceInfo });
      }

      let persons;
      if (person_nos !== 'all' && Array.isArray(person_nos)) {
        const reqNos = person_nos.map(Number);
        const targetRows = await tx.bookingPerson.findMany({
          where: { booking_ref, person_no: { in: reqNos } },
          include: { pauses: true }
        });
        for (const no of reqNos) {
          const found = targetRows.find((r) => r.person_no === no);
          if (!found || found.status !== 'active') {
            throw { status: 409, code: 'PERSON_REMOVED', message: `第 ${no} 位已移除，不能再操作計時` };
          }
        }
        persons = targetRows;
      } else {
        persons = await tx.bookingPerson.findMany({
          where: { booking_ref, status: 'active' },
          include: { pauses: true }
        });
      }

      let firstResForStart = null;
      if (action === 'start') {
        firstResForStart = await tx.reservation.findFirst({
          where: { booking_ref, status: { not: 'cancelled' } },
          include: { session: true },
          orderBy: { session: { start_time: 'asc' } }
        });
        if (!firstResForStart || firstResForStart.attendance !== 'checked_in') {
          throw { status: 409, message: '請先報到' };
        }
      }

      /** @type {number[]} */
      const startedPersonNos = [];
      let affectedCount = 0;
      for (const p of persons) {
        if (action === 'pause') {
          if (p.status === 'active' && p.timer_started_at && !p.timer_ended_at && !p.paused_at) {
            affectedCount++;
            await tx.timerPause.create({
              data: {
                person_id: p.id,
                started_at: now,
                reason: reason ? String(reason).trim() : '外出用餐',
                staff_name: staffName
              }
            });
            await tx.bookingPerson.update({
              where: { id: p.id },
              data: { paused_at: now }
            });
            const pBoards = await tx.bookingEquipment.findMany({
              where: { booking_ref, person_id: p.id, end_at: null, unit_group: { not: null } },
              select: { unit_group: true }
            });
            const uGroups = /** @type {string[]} */ ([...new Set(pBoards.map((b) => b.unit_group).filter(Boolean))]);
            for (const ug of uGroups) {
              const openBp = await tx.boardPause.findFirst({
                where: { unit_group: ug, ended_at: null }
              });
              if (!openBp) {
                await tx.boardPause.create({
                  data: {
                    unit_group: ug,
                    started_at: now,
                    source: 'person',
                    staff_name: staffName
                  }
                });
              }
            }
          }
        } else if (action === 'resume') {
          if (p.status === 'active' && p.paused_at && !p.timer_ended_at) {
            affectedCount++;
            const pauseDurationSec = await closeOpenPersonPausesTx(tx, p, now);
            await tx.bookingPerson.update({
              where: { id: p.id },
              data: {
                paused_at: null,
                paused_seconds: (p.paused_seconds || 0) + pauseDurationSec
              }
            });
            const pBoards = await tx.bookingEquipment.findMany({
              where: { booking_ref, person_id: p.id, end_at: null, unit_group: { not: null } },
              select: { unit_group: true }
            });
            const uGroups = /** @type {string[]} */ ([...new Set(pBoards.map((b) => b.unit_group).filter(Boolean))]);
            if (uGroups.length > 0) {
              await tx.boardPause.updateMany({
                where: { unit_group: { in: uGroups }, ended_at: null, source: 'person' },
                data: { ended_at: now }
              });
            }
          }
        } else if (action === 'end') {
          if (p.timer_ended_at) {
            const origEndDt = new Date(p.timer_ended_at);
            const openPauses = (p.pauses || []).filter((pa) => !pa.ended_at);
            const pauseExtraSec = (openPauses.length > 0 || p.paused_at)
              ? await closeOpenPersonPausesTx(tx, p, origEndDt)
              : 0;
            if (!p.left_at || pauseExtraSec > 0 || p.paused_at) {
              await tx.bookingPerson.update({
                where: { id: p.id },
                data: {
                  ...(p.left_at ? {} : { left_at: now }),
                  ...((pauseExtraSec > 0 || p.paused_at)
                    ? {
                        paused_at: null,
                        paused_seconds: (p.paused_seconds || 0) + pauseExtraSec
                      }
                    : {})
                }
              });
            }
          } else {
            const openPauses = (p.pauses || []).filter((pa) => !pa.ended_at);
            if (p.paused_at || openPauses.length > 0) {
              const pauseDurationSec = await closeOpenPersonPausesTx(tx, p, now);
              await tx.bookingPerson.update({
                where: { id: p.id },
                data: {
                  paused_at: null,
                  paused_seconds: (p.paused_seconds || 0) + pauseDurationSec,
                  timer_ended_at: now,
                  left_at: now
                }
              });
            } else {
              await tx.bookingPerson.update({
                where: { id: p.id },
                data: { timer_ended_at: now, left_at: now }
              });
            }
          }
          {
            const pBoards = await tx.bookingEquipment.findMany({
              where: { booking_ref, person_id: p.id, unit_group: { not: null } },
              select: { unit_group: true, end_at: true, ended_reason: true, added_after_payment: true }
            });
            const uGroups = /** @type {string[]} */ ([...new Set(pBoards.map((b) => b.unit_group).filter(Boolean))]);
            if (uGroups.length > 0) {
              await tx.boardPause.updateMany({
                where: { unit_group: { in: uGroups }, ended_at: null },
                data: { ended_at: now }
              });
            }
            const unreturnedAfterPayUgs = /** @type {string[]} */ ([...new Set(
              pBoards
                .filter((b) => b.added_after_payment === true && !b.end_at && !b.ended_reason)
                .map((b) => b.unit_group)
                .filter(Boolean)
            )]);
            for (const ug of unreturnedAfterPayUgs) {
              const ret = await applyReturnBoardTx(tx, {
                booking_ref,
                unit_group: ug,
                at: null,
                now
              });
              await computeAfterPaymentBoardFee(tx, booking_ref, ug, ret.actionDt, {
                staffName,
                staffId,
                deviceInfo
              });
            }
          }
        } else if (action === 'start') {
          if (p.status === 'active' && !p.timer_started_at && !p.timer_ended_at) {
            const paid = await isPersonPaid(tx, booking_ref, p.person_no, firstResForStart);
            if (!paid) {
              affectedCount++;
              startedPersonNos.push(p.person_no);
              /** @type {{ timer_started_at: Date, billing_start_at?: Date }} */
              const startUpdate = { timer_started_at: now };
              if (!p.billing_start_at) {
                startUpdate.billing_start_at = resolveBillingStartAt(firstResForStart, now);
              }
              await tx.bookingPerson.update({
                where: { id: p.id },
                data: startUpdate
              });
            }
          }
        } else if (action === 'restart') {
          const firstRes = await tx.reservation.findFirst({
            where: { booking_ref },
            include: { session: true }
          });
          const todayTaipeiStr = toTaipeiDateString(now);
          const resvDateStr = firstRes?.session?.session_date
            ? toTaipeiDateString(firstRes.session.session_date)
            : todayTaipeiStr;

          if (resvDateStr === todayTaipeiStr) {
            const isBookingPaid =
              firstRes?.is_paid === true ||
              firstRes?.billing_status === 'paid' ||
              firstRes?.billing_status === 'waived';

            const personPaid = isBookingPaid || Boolean(await tx.payment.findFirst({
              where: {
                booking_ref,
                status: 'valid',
                kind: { in: ['charge', 'waive'] },
                OR: [
                  { person_nos: { has: p.person_no } },
                  { person_nos: { equals: [] } }
                ]
              }
            }));

            if (!personPaid) {
              await tx.bookingPerson.update({
                where: { id: p.id },
                data: { timer_ended_at: null, left_at: null }
              });
            } else if (p.left_at) {
              await tx.bookingPerson.update({
                where: { id: p.id },
                data: { left_at: null }
              });
            }
          }
        }
      }

      if (action === 'pause' && affectedCount === 0) {
        throw { status: 409, code: 'NOTHING_TO_PAUSE', message: '這幾位沒有正在計時的人' };
      }
      if (action === 'resume' && affectedCount === 0) {
        throw { status: 409, code: 'NOTHING_TO_RESUME', message: '這幾位沒有正在計時的人' };
      }
      if (action === 'start') {
        if (startedPersonNos.length === 0) {
          throw { status: 409, code: 'NOTHING_TO_START', message: '這幾位已經在計時或已付款' };
        }
        await auditLog(tx, {
          booking_ref,
          event_type: 'timer_started',
          category: 'seating',
          summary: `第 ${startedPersonNos.join('、')} 位開始計時`,
          staff_name: staffName,
          staff_id: staffId,
          device_id: deviceInfo?.device_id || null,
          device_label: deviceInfo?.device_label || null
        });
      }

      if (action === 'end') {
        if (person_nos === 'all') {
          const endedNowPersonNos = persons
            .filter((p) => p.status === 'active' && !p.timer_ended_at)
            .map((p) => p.person_no)
            .sort((a, b) => a - b);
          const allBoards = await tx.bookingEquipment.findMany({
            where: { booking_ref, unit_group: { not: null } },
            select: { unit_group: true }
          });
          const allUgs = /** @type {string[]} */ ([...new Set(allBoards.map((b) => b.unit_group).filter(Boolean))]);
          if (allUgs.length > 0) {
            await tx.boardPause.updateMany({
              where: { unit_group: { in: allUgs }, ended_at: null },
              data: { ended_at: now }
            });
          }
          await tx.bookingPerson.updateMany({
            where: { booking_ref, timer_ended_at: null },
            data: { timer_ended_at: now }
          });
          await tx.bookingPerson.updateMany({
            where: { booking_ref, left_at: null },
            data: { left_at: now }
          });
          await tx.reservation.updateMany({
            where: { booking_ref },
            data: { attendance: 'completed' }
          });
          await auditLog(tx, {
            booking_ref,
            event_type: 'group_left',
            category: 'seating',
            summary: endedNowPersonNos.length > 0
              ? `全組離場（第 ${endedNowPersonNos.join('、')} 位）`
              : '全組離場',
            after_json: {
              person_nos: endedNowPersonNos,
              at: now.toISOString()
            },
            staff_name: staffName,
            staff_id: staffId,
            device_id: deviceInfo?.device_id || null,
            device_label: deviceInfo?.device_label || null
          });
        } else {
          const remainingStillSeated = await tx.bookingPerson.count({
            where: {
              booking_ref,
              left_at: null,
              status: 'active'
            }
          });
          if (remainingStillSeated === 0) {
            await tx.reservation.updateMany({
              where: { booking_ref },
              data: { attendance: 'completed' }
            });
          }
        }
      } else if (action === 'restart') {
        const hasSeatedPerson = await tx.bookingPerson.findFirst({
          where: {
            booking_ref,
            left_at: null,
            status: 'active'
          }
        });
        if (hasSeatedPerson) {
          await tx.reservation.updateMany({
            where: { booking_ref, attendance: 'completed' },
            data: { attendance: 'checked_in' }
          });
        }
      }

      if (['end', 'start', 'restart'].includes(action)) {
        const holdRes = await syncWalkInSeatHolds(db, booking_ref, now);
        return { holdRes };
      }
      return { holdRes: null };
    });

    displayBus.floorChanged();
    return res.json({
      success: true,
      server_now: new Date().toISOString(),
      warnings: timerResult?.holdRes?.warnings || [],
      seat_hold_until: timerResult?.holdRes?.seat_hold_until || null,
      billing_end_at: timerResult?.holdRes?.billing_end_at || null
    });
  } catch (error) {
    console.error('[handleTimer] Error:', error);
    const sErr = asServiceError(error);
    if (sErr.status) {
      return res.status(sErr.status).json({
        error: sErr.message,
        message: sErr.message,
        ...(sErr.code ? { code: sErr.code } : {})
      });
    }
    return res.status(500).json({ error: '計時操作失敗' });
  }
}
