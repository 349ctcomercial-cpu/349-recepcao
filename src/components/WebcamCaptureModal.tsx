import { Camera, RefreshCw, RotateCcw, Check, X, AlertCircle } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { encodeCanvasCompact } from '../lib/permissions';

interface WebcamCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onCapture: (foto: {
    mime: 'image/jpeg' | 'image/webp';
    base64: string;
    preview: string;
    nome: string;
  }) => void;
}

export function WebcamCaptureModal({ open, onClose, onCapture }: WebcamCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [captured, setCaptured] = useState<{
    mime: 'image/jpeg' | 'image/webp';
    dataUrl: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setError(null);
      setLoading(true);
      try {
        if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
          throw new Error('Este navegador ou dispositivo não permite acesso direto à câmera.');
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 960 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
      } catch (err) {
        const msg =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'Permissão de câmera negada. Libere o acesso à câmera no navegador ou envie uma foto do dispositivo.'
            : err instanceof DOMException && err.name === 'NotFoundError'
              ? 'Nenhuma câmera foi encontrada neste dispositivo.'
              : err instanceof Error
                ? err.message
                : 'Não foi possível abrir a câmera.';
        setError(msg);
      } finally {
        setLoading(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!open) {
      stopStream();
      setCaptured(null);
      setError(null);
      return;
    }
    if (!captured) {
      void startCamera(facingMode);
    }
    return () => stopStream();
  }, [open, facingMode, captured, startCamera, stopStream]);

  if (!open) return null;

  function handleSnap() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const maxDim = 900;
    let width = video.videoWidth;
    let height = video.videoHeight;
    const scale = Math.min(1, maxDim / Math.max(width, height));
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, width, height);
    const encoded = encodeCanvasCompact(canvas, video, 85 * 1024, 0.68);
    setCaptured({ mime: encoded.mime, dataUrl: encoded.dataUrl });
    stopStream();
  }

  function handleConfirm() {
    if (!captured) return;
    const ext = captured.mime === 'image/webp' ? 'webp' : 'jpg';
    onCapture({
      mime: captured.mime,
      base64: captured.dataUrl,
      preview: captured.dataUrl,
      nome: `foto_camera_${Date.now()}.${ext}`,
    });
    setCaptured(null);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Tirar foto com a câmera"
    >
      <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl">
        <div className="px-5 py-3.5 border-b border-[#E4E1F0] dark:border-[#2F2357] flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Camera className="w-4 h-4 text-brand" />
            <span>Tirar foto ao vivo</span>
          </div>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-[#F2EFFB] dark:hover:bg-[#261B4B] cursor-pointer"
            aria-label="Fechar câmera"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="relative aspect-[4/3] w-full bg-[#120C26] rounded-xl overflow-hidden flex items-center justify-center">
            {error ? (
              <div className="p-6 text-center space-y-2 text-xs text-slate-200">
                <AlertCircle className="w-7 h-7 mx-auto text-amber-400" />
                <p className="leading-relaxed">{error}</p>
              </div>
            ) : captured ? (
              <img src={captured.dataUrl} alt="Foto capturada" className="w-full h-full object-contain" />
            ) : (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="w-full h-full object-cover"
                />
                {loading && (
                  <div className="absolute inset-0 bg-[#120C26]/70 flex items-center justify-center text-xs text-white/90">
                    Iniciando câmera...
                  </div>
                )}
              </>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            {captured ? (
              <>
                <button
                  type="button"
                  onClick={() => setCaptured(null)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Tirar outra</span>
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-lg btn-brand cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Usar esta foto</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={Boolean(error)}
                  onClick={() =>
                    setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] disabled:opacity-40 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Trocar câmera</span>
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      stopStream();
                      onClose();
                    }}
                    className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(error) || loading}
                    onClick={handleSnap}
                    className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-lg btn-brand disabled:opacity-40 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Capturar</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
