// جسر سطح المكتب (preload في Electron). غير موجود في المتصفح العادي، لذلك الحقل اختياري.
export {};
declare global {
  interface Window {
    cashMeDesktop?: {
      toggleFullscreen: () => Promise<boolean>;
      onFullscreenChange: (callback: (value: boolean) => void) => () => void;
    };
  }
}
