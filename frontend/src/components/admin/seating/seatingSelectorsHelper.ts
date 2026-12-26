import {
  buildSeatStates,
  groupBookingsByAttendance,
  isSeatOccupied,
  matchesFilter
} from '../../../utils/admin/floorSelectors';
import { toTaipeiDateString } from '@shared/time.js';
import type {
  FloorAlert,
  FloorLayout,
  FloorLiveBooking,
  FloorSeat,
  FloorSessionSlot
} from '@shared/types/floor.js';
import type { SeatingFilterMode, WaitSlotItem, ZoneTableGroup } from './seatingTypes';

export interface DerivedSeatingData {
  completedBookings: FloorLiveBooking[];
  checkedInBookings: FloorLiveBooking[];
  pendingBookings: FloorLiveBooking[];
  noShowBookings: FloorLiveBooking[];
  inUsePax: number;
  pendingPax: number;
  activeSeats: FloorSeat[];
  emptySeatCount: number;
  nextEmptyWaitSeat: string;
  waitSlots: WaitSlotItem[];
  waitPax: number;
  isSlotSelected: boolean;
  seatStatesMap: Record<string, Record<string, unknown> & { booking?: FloorLiveBooking | null; conflict?: boolean; bookingRef?: string }>;
  alerts: FloorAlert[];
  filteredZoneGroupedTables: ZoneTableGroup[];
  emptySeatGroups: Array<{ key: string | number; title: string; seatCodes: string[] }>;
  totalFilteredEmptySeats: number;
  slotChips: string[];
  displayedPending: FloorLiveBooking[];
  displayedCheckedIn: FloorLiveBooking[];
  searchedCompleted: FloorLiveBooking[];
  searchedNoShow: FloorLiveBooking[];
}

export function computeDerivedSeatingData(args: {
  layout: Partial<FloorLayout>;
  bookings: FloorLiveBooking[];
  backendAlerts: FloorAlert[];
  sessions: FloorSessionSlot[];
  selectedDate: string;
  selectedSlot: string;
  searchQuery: string;
  filterMode: SeatingFilterMode;
  now: Date;
}): DerivedSeatingData {
  const { layout, bookings, backendAlerts, sessions, selectedDate, selectedSlot, searchQuery, filterMode, now } = args;
  const {
    completed: completedBookings,
    checkedIn: checkedInBookings,
    pending: pendingBookings,
    noShow: noShowBookings
  } = groupBookingsByAttendance(bookings, now) as {
    completed: FloorLiveBooking[];
    checkedIn: FloorLiveBooking[];
    pending: FloorLiveBooking[];
    noShow: FloorLiveBooking[];
  };

  const inUsePax = checkedInBookings.reduce((sum, b) => sum + (b.pax || 0), 0);
  const pendingPax = pendingBookings.reduce((sum, b) => sum + (b.pax || 0), 0);
  const activeSeats = (layout.seats || []).filter((s) => s.is_active);
  const emptySeatCount = Math.max(0, activeSeats.length - inUsePax);

  const allAssigned = bookings.flatMap((b) => b.assigned_seats || []);
  let waitIdx = 1;
  while (allAssigned.includes(`WAIT-${waitIdx}`)) waitIdx++;
  const nextEmptyWaitSeat = `WAIT-${waitIdx}`;

  const waitSeatMap: Record<string, { booking: FloorLiveBooking; person: FloorLiveBooking['persons'][number] | undefined; personNo: number }> = {};
  let waitPax = 0;
  for (const b of bookings) {
    const seats = b.assigned_seats || [];
    if (seats.some((s) => s && s.startsWith('WAIT-'))) waitPax += b.pax || 0;
    seats.forEach((seatCode, idx) => {
      if (seatCode && seatCode.startsWith('WAIT-')) {
        waitSeatMap[seatCode] = { booking: b, person: (b.persons || [])[idx], personNo: idx + 1 };
      }
    });
  }
  const occupiedNums = Object.keys(waitSeatMap).map((k) => parseInt(k.replace('WAIT-', ''), 10)).filter((n) => !Number.isNaN(n));
  const totalWaitSlots = Math.max(2, (occupiedNums.length > 0 ? Math.max(...occupiedNums) : 0) + 2);
  const waitSlots: WaitSlotItem[] = [];
  for (let i = 1; i <= totalWaitSlots; i++) {
    const code = `WAIT-${i}`;
    const occ = waitSeatMap[code];
    waitSlots.push({ code, label: `等待 ${i}`, occupied: Boolean(occ), booking: occ?.booking, person: occ?.person, personNo: occ?.personNo });
  }

  const isSlotSelected = Boolean(selectedSlot && selectedSlot !== '現在' && selectedSlot !== 'now');
  let effectiveNow = now;
  if (isSlotSelected) {
    const dateStr = selectedDate || toTaipeiDateString(now);
    const parsed = new Date(`${dateStr}T${selectedSlot}:00+08:00`);
    if (!Number.isNaN(parsed.getTime())) effectiveNow = parsed;
  }

  const seatStatesMap = buildSeatStates(layout, bookings, effectiveNow, { isSlotPreview: isSlotSelected, realNow: now }) as Record<
    string,
    Record<string, unknown> & { booking?: FloorLiveBooking | null; conflict?: boolean; bookingRef?: string }
  >;

  const alerts: FloorAlert[] = [...backendAlerts];
  const unattended = ((seatStatesMap?.attentionList as unknown) as FloorAlert[] | undefined) || [];
  for (const u of unattended) {
    if (!alerts.some((a) => a.booking_ref === u.booking_ref)) alerts.push(u);
  }

  const alertBookingRefs = new Set<string>();
  const alertSeatCodes = new Set<string>();
  for (const a of alerts) {
    if (a.booking_ref) alertBookingRefs.add(a.booking_ref);
    if (a.seat_code) alertSeatCodes.add(a.seat_code);
  }
  for (const [code, info] of Object.entries(seatStatesMap || {})) {
    if (code === 'attentionList') continue;
    if (info?.conflict) {
      alertSeatCodes.add(code);
      if (info.bookingRef) alertBookingRefs.add(info.bookingRef);
    }
  }

  const zones = [...(layout.zones || [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const allTables = layout.tables || [];
  const allSeats = layout.seats || [];
  const zoneGroupedTables: ZoneTableGroup[] = [];
  for (const zone of zones) {
    const zoneTables = allTables.filter((t) => t.zone_id === zone.id).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    if (zoneTables.length === 0) continue;
    const zoneSeats = allSeats.filter((s) => s.zone_id === zone.id && s.is_active);
    const prefix = zone.sort_order != null && !zone.name.startsWith(String(zone.sort_order + 1)) ? `${zone.sort_order + 1} ` : '';
    zoneGroupedTables.push({
      zone,
      zoneTitle: `${prefix}${zone.name}`,
      totalSeats: zoneSeats.length,
      inUseSeats: zoneSeats.filter((s) => isSeatOccupied(seatStatesMap[s.code])).length,
      tables: zoneTables
    });
  }
  const unzonedTables = allTables.filter((t) => !t.zone_id || !zones.some((z) => z.id === t.zone_id)).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  if (unzonedTables.length > 0) {
    const unzonedSeats = allSeats.filter((s) => unzonedTables.some((t) => t.id === s.table_id) && s.is_active);
    zoneGroupedTables.push({
      zone: null,
      zoneTitle: '其他區域',
      totalSeats: unzonedSeats.length,
      inUseSeats: unzonedSeats.filter((s) => isSeatOccupied(seatStatesMap[s.code])).length,
      tables: unzonedTables
    });
  }

  const filteredZoneGroupedTables = !filterMode || filterMode === 'all'
    ? zoneGroupedTables
    : zoneGroupedTables
        .map((grp) => ({
          ...grp,
          tables: grp.tables.filter((t) =>
            allSeats.filter((s) => s.table_id === t.id).some((s) =>
              matchesFilter({ ...(seatStatesMap[s.code] || { state: s.is_active === false ? 'off' : 'empty' }), isActive: s.is_active }, filterMode, alertBookingRefs)
            )
          )
        }))
        .filter((grp) => grp.tables.length > 0);

  const emptySeatGroups = zoneGroupedTables
    .map((grp) => {
      const tableIds = new Set(grp.tables.map((t) => t.id));
      const seatCodes = allSeats
        .filter((s) => s.table_id !== null && tableIds.has(s.table_id) && s.is_active !== false && matchesFilter({ ...(seatStatesMap[s.code] || { state: 'empty' }), isActive: s.is_active }, 'empty', alertBookingRefs))
        .map((s) => s.code);
      return { key: grp.zone?.id || 'unzoned', title: grp.zone?.name || grp.zoneTitle, seatCodes };
    })
    .filter((g) => g.seatCodes.length > 0);
  const totalFilteredEmptySeats = emptySeatGroups.reduce((sum, g) => sum + g.seatCodes.length, 0);

  const times = new Set<string>();
  for (const s of sessions) if (s.start_time) times.add(s.start_time.slice(0, 5));
  if (times.size === 0) for (let h = 10; h <= 20; h++) times.add(`${String(h).padStart(2, '0')}:00`);
  const slotChips = ['現在', ...[...times].sort()];

  const filterBySearch = (list: FloorLiveBooking[]) => {
    if (!searchQuery.trim()) return list;
    const q = searchQuery.trim().toLowerCase();
    return list.filter((b) =>
      (b.name && b.name.toLowerCase().includes(q)) ||
      (b.phone && b.phone.includes(q)) ||
      (b.booking_ref && b.booking_ref.toLowerCase().includes(q)) ||
      (b.customer_note && b.customer_note.toLowerCase().includes(q)) ||
      (b.admin_note && b.admin_note.toLowerCase().includes(q)) ||
      (b.notes && b.notes.toLowerCase().includes(q))
    );
  };

  const searchedPending = filterBySearch(pendingBookings);
  const searchedCheckedIn = filterBySearch(checkedInBookings);
  const searchedCompleted = filterBySearch(completedBookings);
  const searchedNoShow = filterBySearch(noShowBookings);
  const matchesAlert = (b: FloorLiveBooking) =>
    alertBookingRefs.has(b.booking_ref) || (b.assigned_seats || []).some((sc) => alertSeatCodes.has(sc));

  return {
    completedBookings, checkedInBookings, pendingBookings, noShowBookings,
    inUsePax, pendingPax, activeSeats, emptySeatCount, nextEmptyWaitSeat,
    waitSlots, waitPax, isSlotSelected, seatStatesMap, alerts,
    filteredZoneGroupedTables, emptySeatGroups, totalFilteredEmptySeats, slotChips,
    displayedPending: filterMode === 'alert' ? searchedPending.filter(matchesAlert) : searchedPending,
    displayedCheckedIn: filterMode === 'alert' ? searchedCheckedIn.filter(matchesAlert) : searchedCheckedIn,
    searchedCompleted, searchedNoShow
  };
}
