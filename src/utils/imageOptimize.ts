const MAX_FILE_SIZE_BYTES = 18 * 1024 * 1024; // 18 MB raw input limit
const MAX_DIMENSION_PX = 1280;
const JPEG_QUALITY = 0.82;
const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i;

export interface OptimizedScreenshot {
  base64Data: string;
  mimeType: 'image/jpeg';
  previewDataUrl: string;
  width: number;
  height: number;
  originalName: string;
}

function loadImageElement(srcUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(
        new Error(
          'No pudimos abrir esta imagen en tu navegador. Si es formato HEIC de iPhone, intenta tomar una captura de pantalla o usar JPG/PNG.',
        ),
      );
    img.src = srcUrl;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('No se pudo leer el archivo de imagen.'));
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo de imagen.'));
    reader.readAsDataURL(file);
  });
}

export async function optimizeScreenshotFile(
  file: File,
): Promise<OptimizedScreenshot> {
  const hasImageMime = file.type.startsWith('image/');
  const hasImageExt = IMAGE_EXT_REGEX.test(file.name || '');
  const emptyMime = !file.type || file.type === 'application/octet-stream';

  if (!hasImageMime && !hasImageExt && !emptyMime) {
    throw new Error(
      'El archivo seleccionado no es una imagen. Sube una captura en PNG, JPG o WEBP.',
    );
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error(
      'La imagen supera el tamaño máximo permitido (18 MB). Intenta con una captura más ligera.',
    );
  }

  let img: HTMLImageElement;
  let blobUrl: string | null = null;
  try {
    try {
      blobUrl = URL.createObjectURL(file);
      img = await loadImageElement(blobUrl);
    } catch {
      const dataUrl = await readFileAsDataUrl(file);
      img = await loadImageElement(dataUrl);
    }

    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;

    if (!naturalW || !naturalH) {
      throw new Error('La imagen parece estar vacía o dañada.');
    }

    const scale = Math.min(1, MAX_DIMENSION_PX / Math.max(naturalW, naturalH));
    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Tu navegador no pudo procesar la imagen.');
    }

    // White background prevents transparent PNG regions turning black in JPEG
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) {
      throw new Error('No se pudo preparar la captura para el análisis.');
    }

    const base64Data = dataUrl.slice(commaIdx + 1);
    return {
      base64Data,
      mimeType: 'image/jpeg',
      previewDataUrl: dataUrl,
      width: targetW,
      height: targetH,
      originalName: file.name || 'captura.jpg',
    };
  } finally {
    if (blobUrl) {
      URL.revokeObjectURL(blobUrl);
    }
  }
}
