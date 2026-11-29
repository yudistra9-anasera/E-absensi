import React from 'react';

/**
 * Official e-Absensi Brand Emblem Component
 * Uses the exact official raster PNG emblem asset from identity upload:
 * - Green palm leaf shield silhouette
 * - Person head circle at top center in dark forest green
 * - Right wing in warm golden amber
 * - Left wing with layered palm frond leaves and white curved vein ribs
 */
export const EAbsensiEmblem: React.FC<{ className?: string; size?: number | string }> = ({
  className = '',
  size = 36,
}) => (
  <img
    src="/e-Absensi_logo.png"
    alt="e-Absensi Emblem"
    width={typeof size === 'number' ? size : undefined}
    height={typeof size === 'number' ? size : undefined}
    className={`object-contain select-none ${className}`}
    style={{
      width: typeof size === 'number' ? `${size}px` : size,
      height: typeof size === 'number' ? `${size}px` : size,
    }}
  />
);

/**
 * Complete Full Official Logo
 * Exact replica of uploaded image (e-Absensi_logo.png):
 * Emblem + "e-Absensi" + Gold Line + "DISIPLIN HARI INI / PRODUKTIF ESOK NANTI"
 */
export const EAbsensiFullLogo: React.FC<{
  className?: string;
  maxHeight?: string | number;
}> = ({ className = '', maxHeight = 220 }) => (
  <div className={`flex flex-col items-center select-none ${className}`}>
    <img
      src="/e-Absensi_logo.png"
      alt="e-Absensi PT ETAM BERSAMA LESTARI"
      className="object-contain drop-shadow-xs max-w-full"
      style={{
        maxHeight: typeof maxHeight === 'number' ? `${maxHeight}px` : maxHeight,
      }}
    />
  </div>
);
