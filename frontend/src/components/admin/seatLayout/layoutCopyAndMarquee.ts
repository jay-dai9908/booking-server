import type {
  SeatLayoutSeat,
  SeatLayoutTable
} from './layoutGeometry';

export function buildSingleTableCopy(
  tables: SeatLayoutTable[],
  seats: SeatLayoutSeat[],
  tableId: number,
  nowMs: number = Date.now()
): {
  newTable: SeatLayoutTable;
  newSeats: SeatLayoutSeat[];
  newLabel: string;
} | null {
  const table = tables.find((t) => t.id === tableId);
  if (!table) return null;

  const existingLabels = tables.map((t) => t.label);
  let nextNum = 1;
  while (existingLabels.includes(String(nextNum)) || existingLabels.includes(`桌 ${nextNum}`)) {
    nextNum++;
  }
  const newLabel = `桌 ${nextNum}`;

  const newTable: SeatLayoutTable = {
    ...table,
    id: nowMs,
    key: `table_${nowMs}`,
    label: newLabel,
    cx: table.cx + 30,
    cy: table.cy + 30
  };

  const tableSeats = seats.filter((s) => s.table_id === tableId);
  const newSeats: SeatLayoutSeat[] = tableSeats.map((s, idx) => ({
    ...s,
    id: nowMs + idx,
    table_id: nowMs,
    code: `${nextNum}-${idx + 1}`,
    origin_code: `${nextNum}-${idx + 1}`
  }));

  return { newTable, newSeats, newLabel };
}

export function buildCopiedSelection(
  tables: SeatLayoutTable[],
  seats: SeatLayoutSeat[],
  selectedTableIds: number[],
  selectedSeatCodes: string[]
): {
  newTables: SeatLayoutTable[];
  newAttachedSeats: SeatLayoutSeat[];
  newStandaloneSeats: SeatLayoutSeat[];
  newTableIds: number[];
  newSeatCodes: string[];
} {
  const tablesToCopy = tables.filter((t) => selectedTableIds.includes(t.id));
  const seatsToCopy = seats.filter((s) => s.table_id == null && selectedSeatCodes.includes(s.code));

  let nextTableNum = 1;
  const existingLabels = tables.map((t) => t.label);
  const getNextTableLabel = () => {
    while (existingLabels.includes(String(nextTableNum)) || existingLabels.includes(`桌 ${nextTableNum}`)) {
      nextTableNum++;
    }
    const lbl = `桌 ${nextTableNum}`;
    existingLabels.push(lbl);
    return { num: nextTableNum++, label: lbl };
  };

  const newTables: SeatLayoutTable[] = [];
  const newAttachedSeats: SeatLayoutSeat[] = [];
  const newTableIds: number[] = [];

  for (const origTable of tablesToCopy) {
    const newId = Date.now() + Math.floor(Math.random() * 10000);
    const { num, label } = getNextTableLabel();
    newTableIds.push(newId);
    newTables.push({
      ...origTable,
      id: newId,
      key: `table_${newId}`,
      label,
      cx: origTable.cx + 40,
      cy: origTable.cy + 40
    });

    const attached = seats.filter((s) => s.table_id === origTable.id);
    attached.forEach((s, idx) => {
      newAttachedSeats.push({
        ...s,
        id: Date.now() + Math.floor(Math.random() * 100000) + idx,
        table_id: newId,
        table_key: `table_${newId}`,
        code: `${num}-${idx + 1}`,
        origin_code: `${num}-${idx + 1}`
      });
    });
  }

  const existingCodes = seats.map((s) => s.code);
  let sNum = 1;
  const getNextStandaloneCode = () => {
    while (existingCodes.includes(`S-${sNum}`)) {
      sNum++;
    }
    const code = `S-${sNum}`;
    existingCodes.push(code);
    return code;
  };

  const newStandaloneSeats: SeatLayoutSeat[] = [];
  const newSeatCodes: string[] = [];
  for (const origSeat of seatsToCopy) {
    const newCode = getNextStandaloneCode();
    newSeatCodes.push(newCode);
    newStandaloneSeats.push({
      ...origSeat,
      id: Date.now() + Math.floor(Math.random() * 100000),
      code: newCode,
      lx: origSeat.lx + 40,
      ly: origSeat.ly + 40,
      adjacent_codes: [],
      opposite_codes: [],
      origin_code: newCode
    });
  }

  return { newTables, newAttachedSeats, newStandaloneSeats, newTableIds, newSeatCodes };
}

export function extractSeatLayoutApiError(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'response' in err) {
    const resp = (err as { response?: { data?: { error?: string; message?: string } } }).response;
    const msg = resp?.data?.error || resp?.data?.message;
    if (typeof msg === 'string' && msg) return msg;
  }
  return fallback;
}
