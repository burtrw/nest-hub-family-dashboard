// Encodes the rendered dashboard to look like a photo off a phone rather than a
// screenshot: large JPEG, plausible camera EXIF. Nest Hub's Photo Frame is
// believed to skip screenshot-like images, and a bare PNG with no metadata is
// the textbook case.
import fs from 'node:fs';
// piexifjs is CommonJS. ESM interop hands back a namespace, and this version
// exposes the IFD tag maps directly rather than under a TagValues object.
import piexifModule from 'piexifjs';
const piexif = piexifModule.default ?? piexifModule;
import { IMAGE, CANVAS } from './config.js';

export const isJpeg = () => IMAGE.format === 'jpeg';
export const ext = () => (isJpeg() ? 'jpg' : 'png');
export const mimeType = () => (isJpeg() ? 'image/jpeg' : 'image/png');

const two = (n) => String(n).padStart(2, '0');
const exifDate = (d) =>
  `${d.getFullYear()}:${two(d.getMonth() + 1)}:${two(d.getDate())} ` +
  `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;

/** Screenshot `page` to `filePath`, then stamp camera EXIF onto it. */
export async function capture(page, filePath, when = new Date()) {
  await page.screenshot(
    isJpeg() ? { path: filePath, type: 'jpeg', quality: IMAGE.quality } : { path: filePath },
  );
  if (isJpeg()) stampExif(filePath, when);
  return filePath;
}

export function stampExif(filePath, when = new Date()) {
  const { ImageIFD, ExifIFD } = piexif;
  const w = CANVAS.width * IMAGE.scale;
  const h = CANVAS.height * IMAGE.scale;
  const stamp = exifDate(when);

  const exif = {
    '0th': {
      [ImageIFD.Make]: IMAGE.exif.make,
      [ImageIFD.Model]: IMAGE.exif.model,
      [ImageIFD.Software]: IMAGE.exif.software,
      [ImageIFD.DateTime]: stamp,
      [ImageIFD.Orientation]: 1,
      [ImageIFD.XResolution]: [72, 1],
      [ImageIFD.YResolution]: [72, 1],
      [ImageIFD.ResolutionUnit]: 2,
      [ImageIFD.ImageWidth]: w,
      [ImageIFD.ImageLength]: h,
    },
    Exif: {
      [ExifIFD.DateTimeOriginal]: stamp,
      [ExifIFD.DateTimeDigitized]: stamp,
      [ExifIFD.PixelXDimension]: w,
      [ExifIFD.PixelYDimension]: h,
      [ExifIFD.LensModel]: IMAGE.exif.lens,
      [ExifIFD.FNumber]: [17, 10],          // f/1.7
      [ExifIFD.ExposureTime]: [1, 120],
      [ExifIFD.ISOSpeedRatings]: 55,
      [ExifIFD.FocalLength]: [67, 10],      // 6.7mm
      [ExifIFD.ColorSpace]: 1,              // sRGB
    },
    GPS: {},
    '1st': {},
    thumbnail: null,
  };

  const bin = fs.readFileSync(filePath).toString('binary');
  fs.writeFileSync(filePath, Buffer.from(piexif.insert(piexif.dump(exif), bin), 'binary'));
}
