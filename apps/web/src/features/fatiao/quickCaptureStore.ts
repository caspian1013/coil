import { create } from "zustand";

interface FatiaoQuickCaptureState {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
}

export const useFatiaoQuickCaptureStore = create<FatiaoQuickCaptureState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

export function openFatiaoQuickCapture(): void {
  useFatiaoQuickCaptureStore.getState().setOpen(true);
}

export function closeFatiaoQuickCapture(): void {
  useFatiaoQuickCaptureStore.getState().setOpen(false);
}
