import { Image as ImageIcon, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getAuthToken } from '../lib/api';

interface AuthImageProps {
  filename: string;
  alt: string;
  className?: string;
  allowZoom?: boolean;
}

export function AuthImage({ filename, alt, className = 'w-16 h-16', allowZoom = true }: AuthImageProps) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    const token = getAuthToken();
    setSrc(null);
    setFailed(false);

    fetch(`/api/anexos/${encodeURIComponent(filename)}?inline=1`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((res) => {
        if (!res.ok) throw new Error('Falha ao carregar imagem');
        return res.blob();
      })
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [filename]);

  if (failed) {
    return (
      <div
        className={`${className} rounded-lg border border-[#E4E1F0] dark:border-[#2F2357] bg-[#F7F5FC] dark:bg-[#140E2A] flex items-center justify-center text-slate-400 shrink-0`}
        title="Foto indisponível"
      >
        <ImageIcon className="w-5 h-5" />
      </div>
    );
  }

  if (!src) {
    return (
      <div
        className={`${className} rounded-lg border border-[#E4E1F0] dark:border-[#2F2357] bg-[#F7F5FC] dark:bg-[#140E2A] animate-pulse shrink-0`}
      />
    );
  }

  return (
    <>
      <img
        src={src}
        alt={alt}
        onClick={() => allowZoom && setZoomed(true)}
        className={`${className} rounded-lg object-cover border border-[#E4E1F0] dark:border-[#2F2357] shrink-0 ${
          allowZoom ? 'cursor-zoom-in hover:opacity-90 transition-opacity' : ''
        }`}
      />
      {zoomed && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
          onClick={() => setZoomed(false)}
        >
          <div className="relative max-w-2xl max-h-[88vh]" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setZoomed(false)}
              className="absolute -top-3 -right-3 p-1.5 rounded-full bg-white text-slate-900 shadow-lg cursor-pointer"
              aria-label="Fechar foto"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={src}
              alt={alt}
              className="max-w-full max-h-[85vh] rounded-xl object-contain bg-black"
            />
          </div>
        </div>
      )}
    </>
  );
}
