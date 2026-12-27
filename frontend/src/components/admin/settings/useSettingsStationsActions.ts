import { useState, type Dispatch, type SetStateAction } from 'react';
import type { AxiosError } from 'axios';
import {
  getPrintJobs,
  testPrintStation,
  unpairPrintStation,
  updatePrintStation,
  type PrintStationDto
} from '../../../api/settings';
import { setPrintGloballyEnabled } from '../../../utils/sunmiPrinter';
import type { ConfirmDisablePrintState } from './settingsTypes';

interface UseSettingsStationsActionsOptions {
  printStations: PrintStationDto[];
  setPrintStations: Dispatch<SetStateAction<PrintStationDto[]>>;
  setPrintEnabled: Dispatch<SetStateAction<boolean>>;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  handleSaveAll: (overridePatch?: Record<string, unknown> | null) => Promise<void>;
  fetchGlobalSettings: (opts?: { silent?: boolean }) => Promise<void>;
}

export function useSettingsStationsActions({
  setPrintStations,
  setPrintEnabled,
  showToast,
  handleSaveAll,
  fetchGlobalSettings
}: UseSettingsStationsActionsOptions) {
  const [unpairingStation, setUnpairingStation] = useState<PrintStationDto | null>(null);
  const [renamingStation, setRenamingStation] = useState<PrintStationDto | null>(null);
  const [renameInput, setRenameInput] = useState('');
  const [confirmDisablePrint, setConfirmDisablePrint] = useState<ConfirmDisablePrintState | null>(null);

  const handleTogglePrintEnabled = async (checked: boolean) => {
    if (!checked) {
      try {
        const res = await getPrintJobs();
        const jobs = Array.isArray(res) ? res : res?.jobs || [];
        const unprinted = jobs.filter((j) => j.status === 'queued' || j.status === 'claimed');
        if (unprinted.length > 0) {
          setConfirmDisablePrint({ count: unprinted.length });
          return;
        }
      } catch (e) {
        console.warn('Failed to check unprinted jobs:', e);
      }
      setPrintEnabled(false);
      setPrintGloballyEnabled(false);
      await handleSaveAll({ print_enabled: false });
    } else {
      setPrintEnabled(true);
      setPrintGloballyEnabled(true);
      await handleSaveAll({ print_enabled: true });
    }
  };

  const handleConfirmDisablePrintWithCancel = async () => {
    setConfirmDisablePrint(null);
    setPrintEnabled(false);
    setPrintGloballyEnabled(false);
    await handleSaveAll({ print_enabled: false, cancel_pending_jobs: true });
  };

  const handleRenameStation = (st: PrintStationDto) => {
    setRenamingStation(st);
    setRenameInput(st.name || '');
  };

  const handleSaveRename = async () => {
    if (!renamingStation) return;
    const newName = renameInput.trim();
    if (!newName) {
      showToast('請輸入列印站名稱');
      return;
    }
    try {
      await updatePrintStation(renamingStation.id, { name: newName });
      setPrintStations((prev) => prev.map((s) => (s.id === renamingStation.id ? { ...s, name: newName } : s)));
      showToast('已修改列印站名稱');
      setRenamingStation(null);
    } catch (err) {
      const axiosErr = err as AxiosError<{ error?: string }> | null;
      showToast(axiosErr?.response?.data?.error || '修改名稱失敗');
    }
  };

  const handleToggleStationAccepting = async (st: PrintStationDto) => {
    const nextAccepting = st.accepting === false;
    try {
      await updatePrintStation(st.id, { accepting: nextAccepting });
      setPrintStations((prev) => prev.map((s) => (s.id === st.id ? { ...s, accepting: nextAccepting } : s)));
      showToast(nextAccepting ? '已恢復接單' : '已暫停接單');
    } catch (err) {
      const axiosErr = err as AxiosError<{ error?: string }> | null;
      showToast(axiosErr?.response?.data?.error || '操作失敗');
    }
  };

  const handleTestStationPrint = async (st: PrintStationDto) => {
    try {
      await testPrintStation(st.id);
      showToast(`已對「${st.name}」送出測試列印工作！`);
    } catch (err) {
      const axiosErr = err as AxiosError<{ error?: string }> | null;
      showToast(axiosErr?.response?.data?.error || '測試列印失敗');
    }
  };

  const handleConfirmUnpairStation = async () => {
    if (!unpairingStation) return;
    try {
      await unpairPrintStation(unpairingStation.id);
      setUnpairingStation(null);
      await fetchGlobalSettings();
    } catch {
      showToast('解除配對失敗', 'error');
    }
  };

  return {
    unpairingStation,
    setUnpairingStation,
    renamingStation,
    setRenamingStation,
    renameInput,
    setRenameInput,
    confirmDisablePrint,
    setConfirmDisablePrint,
    handleTogglePrintEnabled,
    handleConfirmDisablePrintWithCancel,
    handleRenameStation,
    handleSaveRename,
    handleToggleStationAccepting,
    handleTestStationPrint,
    handleConfirmUnpairStation
  };
}
