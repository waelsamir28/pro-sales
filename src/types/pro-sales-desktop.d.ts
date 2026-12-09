// جسر سطح المكتب (preload في Electron). غير موجود في المتصفح العادي، لذلك الحقل اختياري.
export {};
export interface DesktopUpdateInfo { version: string; size: number }
export interface DesktopUpdateProgress { percent: number; stage: string }
declare global {
  interface Window {
    proSalesDesktop?: {
      toggleFullscreen: () => Promise<boolean>;
      onFullscreenChange: (callback: (value: boolean) => void) => () => void;
      currentUpdate?: () => Promise<DesktopUpdateInfo | null>;
      installUpdate?: () => Promise<{ ok: boolean; message?: string }>;
      onUpdateAvailable?: (callback: (info: DesktopUpdateInfo) => void) => () => void;
      onUpdateProgress?: (callback: (progress: DesktopUpdateProgress) => void) => () => void;
      onCloseRequest?: (callback: () => void) => () => void;
      quitConfirmed?: () => Promise<void>;
    };
  }
}
