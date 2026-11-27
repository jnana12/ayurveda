import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import type { LocalMedicine } from '../types/medicine';

function sanitizeFileSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to convert image blob to base64'));
      }
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function stripDataUrlPrefix(dataUrl: string): string {
  const commaIdx = dataUrl.indexOf(',');
  return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
}

/**
 * Downloads a medicine image and persists it locally:
 * - On native Android/iOS: writes to Directory.Data at `meds/<sku_id>.jpg`
 *   and returns `Capacitor.convertFileSrc(uri)` for 100% offline rendering.
 * - On web preview: converts to a self-contained base64 data URL so it
 *   persists inside IndexedDB and renders offline in the browser.
 */
export async function cacheMedicineImage(
  skuId: string,
  remoteUrl: string,
): Promise<string> {
  const response = await fetch(remoteUrl);
  if (!response.ok) {
    throw new Error(`Image download failed (${response.status}): ${remoteUrl}`);
  }

  const blob = await response.blob();
  const dataUrl = await blobToDataUrl(blob);

  if (Capacitor.isNativePlatform()) {
    const base64 = stripDataUrlPrefix(dataUrl);
    const relativePath = `meds/${sanitizeFileSegment(skuId)}.jpg`;

    const writeResult = await Filesystem.writeFile({
      path: relativePath,
      data: base64,
      directory: Directory.Data,
      recursive: true,
    });

    return Capacitor.convertFileSrc(writeResult.uri);
  }

  return dataUrl;
}

/** Returns the best available image source (local offline file first). */
export function resolveMedicineImageSrc(med: LocalMedicine): string | null {
  return med.local_image_path || med.remote_image_url || null;
}
