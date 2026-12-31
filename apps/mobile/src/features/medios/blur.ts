import { ClipOp, ImageFormat, Skia, TileMode } from "@shopify/react-native-skia";
import { File, Paths } from "expo-file-system";
import { downloadWithSession } from "../sinconexion";
import { blurSigma, blurSize, type Circle, scaleCircles } from "./blurShapes";
import { stripMetadata } from "./preparePhoto";
import { uuidv7 } from "../viajes";

const QUALITY = 85;

/**
 * Deja en el móvil (en la caché, se borra con `discardBlurFile`) la foto que se va a difuminar, que
 * Skia no sabe pedir con la sesión, y dice sus medidas. `id` solo nombra el fichero. Si ya está en
 * el móvil (`file:`, una de la galería ya preparada sin metadatos), se copia en vez de bajarla.
 */
export async function loadBlurSource(
  profileId: string,
  id: string,
  url: string,
): Promise<{ uri: string; width: number; height: number }> {
  const file = new File(Paths.cache, `blur-source-${id}.jpg`);
  if (url.startsWith("file:")) {
    if (file.exists) file.delete();
    await new File(url).copy(file);
  } else {
    await downloadWithSession(profileId, url)(file);
  }
  const image = await decode(file.uri);
  const size = { width: image.width(), height: image.height() };
  image.dispose();
  return { uri: file.uri, ...size };
}

async function decode(uri: string) {
  const image = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBytes(await new File(uri).bytes()));
  if (image === null) throw new Error("PHOTO_UNREADABLE");
  return image;
}

export function discardBlurFile(uri: string): void {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Es una copia en la caché: si no se puede borrar, ya la limpiará el sistema.
  }
}

/**
 * La foto con los círculos difuminados, como JPEG nuevo y sin metadatos. `strokes` va en píxeles
 * de la foto de partida. Se pinta fuera de pantalla a su tamaño real (con `MAX_BLUR_SIDE` de tope),
 * no al de la pantalla.
 */
export async function renderBlurred(uri: string, strokes: Circle[]): Promise<string> {
  const image = await decode(uri);
  const { width, height, scale } = blurSize(image.width(), image.height());
  const surface = Skia.Surface.MakeOffscreen(width, height) ?? Skia.Surface.Make(width, height);
  if (surface === null) throw new Error("PHOTO_UNREADABLE");

  const canvas = surface.getCanvas();
  const from = Skia.XYWHRect(0, 0, image.width(), image.height());
  const to = Skia.XYWHRect(0, 0, width, height);
  canvas.drawImageRect(image, from, to, Skia.Paint());

  const builder = Skia.PathBuilder.Make();
  for (const circle of scaleCircles(strokes, scale)) {
    builder.addCircle(circle.x, circle.y, circle.radius);
  }
  const sigma = blurSigma(width, height);
  const blurred = Skia.Paint();
  blurred.setImageFilter(Skia.ImageFilter.MakeBlur(sigma, sigma, TileMode.Clamp, null));
  canvas.save();
  canvas.clipPath(builder.build(), ClipOp.Intersect, true);
  canvas.drawImageRect(image, from, to, blurred);
  canvas.restore();
  surface.flush();

  const file = new File(Paths.cache, `blurred-${uuidv7()}.jpg`);
  file.create();
  const snapshot = surface.makeImageSnapshot();
  await file.write(snapshot.encodeToBytes(ImageFormat.JPEG, QUALITY));
  // Las imágenes ocupan memoria nativa que el recolector no ve.
  for (const native of [snapshot, surface, image]) native.dispose();
  await stripMetadata(file.uri);
  return file.uri;
}
