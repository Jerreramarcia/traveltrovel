import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import type { ImagePickerAsset } from "expo-image-picker";
import type { ReceiptInput } from "./api";

/** Lado mayor de la foto que se envía, y el de reserva si aun así pesa demasiado. */
const MAX_SIDE = 1600;
const FALLBACK_SIDE = 1200;
/** Lo que admite la API (`RECEIPT_MAX_BASE64_LENGTH`). */
const MAX_BASE64_LENGTH = 2_000_000;
const JPEG_QUALITY = 0.7;

async function shrink(asset: ImagePickerAsset, side: number): Promise<string> {
  const context = ImageManipulator.manipulate(asset.uri);
  // Solo se reduce, nunca se amplía.
  if (Math.max(asset.width, asset.height) > side) {
    context.resize(asset.width >= asset.height ? { width: side } : { height: side });
  }
  const image = await (
    await context.renderAsync()
  ).saveAsync({
    format: SaveFormat.JPEG,
    compress: JPEG_QUALITY,
    base64: true,
  });
  return image.base64 ?? "";
}

/**
 * La foto del ticket lista para enviar: lado mayor de 1600 px, JPEG a calidad 0,7 y en base64; si
 * pasa de 2.000.000 caracteres, se repite a 1200 px. `null` si no se pudo procesar o sigue siendo
 * demasiado grande. La imagen solo vive en memoria: ni se guarda ni se escribe en ningún registro.
 */
export async function prepareReceipt(asset: ImagePickerAsset): Promise<ReceiptInput | null> {
  try {
    let imageBase64 = await shrink(asset, MAX_SIDE);
    if (imageBase64.length > MAX_BASE64_LENGTH) imageBase64 = await shrink(asset, FALLBACK_SIDE);
    if (imageBase64 === "" || imageBase64.length > MAX_BASE64_LENGTH) return null;
    return { imageBase64, mimeType: "image/jpeg" };
  } catch {
    return null;
  }
}
