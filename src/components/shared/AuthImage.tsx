import React, { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { fetchAuthenticatedFile } from '../../lib/api.ts';

interface AuthImageProps {
  src: string;
  alt: string;
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLImageElement>) => void;
}

export const AuthImage: React.FC<AuthImageProps> = ({ src, alt, className = '', onClick }) => {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(
    src.startsWith('/api/files/') ? null : src
  );
  const [loading, setLoading] = useState<boolean>(src.startsWith('/api/files/'));
  const [error, setError] = useState<boolean>(false);

  useEffect(() => {
    if (!src.startsWith('/api/files/')) {
      setResolvedUrl(src);
      setLoading(false);
      setError(false);
      return;
    }

    const controller = new AbortController();
    let objectUrl: string | null = null;
    setLoading(true);
    setError(false);

    fetchAuthenticatedFile(src, controller.signal)
      .then(({ blob }) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setResolvedUrl(objectUrl);
        setLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setError(true);
        setLoading(false);
      });

    return () => {
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [src]);

  if (loading) {
    return (
      <div
        className={`animate-pulse bg-slate-200 dark:bg-slate-800 flex items-center justify-center ${className}`}
        aria-label={`Memuat ${alt}`}
      />
    );
  }

  if (error || !resolvedUrl) {
    return (
      <div
        className={`bg-slate-100 dark:bg-slate-800 text-slate-400 flex flex-col items-center justify-center gap-1 p-3 text-[11px] ${className}`}
      >
        <ImageOff className="h-5 w-5" />
        <span className="text-center">Gagal memuat gambar</span>
      </div>
    );
  }

  return (
    <img
      src={resolvedUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      onClick={onClick}
      className={className}
    />
  );
};
