"use client";
import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, LoaderCircle, ScanLine } from "lucide-react";
import { useApp, type ModalPayload } from "./app-context";
import { Modal, EmptyState } from "./ui";

// اقتراح 12: مسح الباركود بالكاميرا عبر BarcodeDetector (بدون مكتبات خارجية)
export function CameraScanModal({ payload }: { payload: ModalPayload }) {
  const { closeModal, toast } = useApp();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [detected, setDetected] = useState("");

  useEffect(() => {
    let cancelled = false;
    let detector: { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> } | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    async function start() {
      const BarcodeDetectorCtor = (window as unknown as { BarcodeDetector?: new (options?: { formats: string[] }) => { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
      if (!BarcodeDetectorCtor) { setError("المتصفح لا يدعم مسح الباركود بالكاميرا. استخدم ماسحًا ليزري أو أدخل الكود يدويًا."); return; }
      try {
        detector = new BarcodeDetectorCtor({ formats: ["ean_13", "ean_8", "code_128", "code_39", "upc_a", "upc_e", "itf14", "qr_code"] });
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); setReady(true); }
        timer = setInterval(async () => {
          if (cancelled || !videoRef.current || !detector) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const value = codes[0]?.rawValue;
            if (value) {
              setDetected(value);
              payload.onScan?.(value);
              toast(`تم مسح الباركود: ${value}`);
              closeModal();
            }
          } catch { /* إطار غير واضح — نتابع */ }
        }, 350);
      } catch {
        setError("تعذر تشغيل الكاميرا. تأكد من منح إذن الكاميرا للمتصفح.");
      }
    }
    start();
    return () => { cancelled = true; if (timer) clearInterval(timer); streamRef.current?.getTracks().forEach(t => t.stop()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <Modal title="مسح الباركود بالكاميرا" subtitle="وجّه الكاميرا نحو الباركود وسيتم التعرف عليه تلقائيًا" icon={ScanLine} onClose={closeModal}>
    {error ? <EmptyState icon={CameraOff} title="الكاميرا غير متاحة" description={error} /> : (
      <div className="camera-scan-wrap">
        <video ref={videoRef} className="camera-scan-video" playsInline muted />
        {!ready && <div className="camera-scan-loading"><LoaderCircle className="spin" size={28} /><span>جارٍ تشغيل الكاميرا...</span></div>}
        <div className="camera-scan-frame"><ScanLine size={40} /></div>
        {detected && <p className="camera-scan-detected" dir="ltr">{detected}</p>}
        <p className="camera-scan-hint"><Camera size={14} /> يدعم EAN-13 و Code128 و QR — يعمل على Chrome وEdge وأندرويد</p>
      </div>
    )}
  </Modal>;
}
