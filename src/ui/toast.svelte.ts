type Toast = { text: string; action?: { label: string; run: () => void } };
export const toast = $state<{ current: Toast | null }>({ current: null });
let timer: ReturnType<typeof setTimeout>;

export function showToast(text: string, action?: Toast['action'], ms = 5000) {
  clearTimeout(timer);
  toast.current = { text, action };
  timer = setTimeout(() => (toast.current = null), ms);
}
