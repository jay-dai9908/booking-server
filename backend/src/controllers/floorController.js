// @ts-check
import {
  getLive,
  checkIn,
  moveSeat,
  seatPerson,
  moveGroup
} from '../services/floor/checkInSeatService.js';
import {
  TIMER_ACTION_WHITELIST,
  handleTimer
} from '../services/floor/timerService.js';
import {
  addPerson,
  removePerson
} from '../services/floor/personMutationService.js';
import {
  computeAfterPaymentBoardFee,
  previewBoardChange,
  swapBoard,
  returnBoard,
  reassignBoard,
  addBoardRental,
  pauseBoard,
  resumeBoard
} from '../services/floor/boardRentalService.js';
import {
  getFloorKioskRecent,
  getFloorKioskBookingStatus
} from '../services/floor/floorKioskQueryService.js';

export {
  getLive,
  checkIn,
  moveSeat,
  seatPerson,
  moveGroup,
  TIMER_ACTION_WHITELIST,
  handleTimer,
  addPerson,
  removePerson,
  computeAfterPaymentBoardFee,
  previewBoardChange,
  swapBoard,
  returnBoard,
  reassignBoard,
  addBoardRental,
  pauseBoard,
  resumeBoard,
  getFloorKioskRecent,
  getFloorKioskBookingStatus
};

export default {
  getLive,
  checkIn,
  moveSeat,
  moveGroup,
  handleTimer,
  addPerson,
  removePerson,
  swapBoard,
  returnBoard,
  reassignBoard,
  addBoardRental,
  pauseBoard,
  resumeBoard,
  getFloorKioskRecent,
  getFloorKioskBookingStatus
};
