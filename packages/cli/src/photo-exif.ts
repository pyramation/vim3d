import exifr from 'exifr';

export interface PhotoPose {
  readonly lat: number;
  readonly lon: number;
  readonly altitude?: number;
  readonly heading?: number;
  readonly positionError?: number;
  readonly width: number;
  readonly height: number;
  readonly horizontalFov: number;
  readonly verticalFov: number;
}

function coordinate(value: unknown, ref: unknown, positive: string, negative: string, limit: number): number {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(v => Number.isFinite(v) && v >= 0)
    || value[1] >= 60 || value[2] >= 60 || (ref !== positive && ref !== negative)) {
    throw new Error('Photo requires EXIF GPS latitude and longitude');
  }
  const degrees = value[0] + value[1] / 60 + value[2] / 3600;
  if (degrees > limit) throw new Error('EXIF GPS coordinate out of range');
  return ref === positive ? degrees : -degrees;
}

export async function readPhotoPose(input: string | Uint8Array): Promise<PhotoPose> {
  const tags = await exifr.parse(input, {
    translateValues: false,
    pick: [
      'GPSLatitude', 'GPSLatitudeRef', 'GPSLongitude', 'GPSLongitudeRef', 'GPSAltitude', 'GPSAltitudeRef',
      'GPSImgDirection', 'GPSImgDirectionRef', 'FocalLengthIn35mmFormat', 'ExifImageWidth', 'ExifImageHeight',
      'ImageWidth', 'ImageHeight', 'Orientation', 'GPSHPositioningError',
    ],
  });
  if (!tags) throw new Error('Photo has no EXIF metadata');
  const lat = coordinate(tags.GPSLatitude, tags.GPSLatitudeRef, 'N', 'S', 90);
  const lon = coordinate(tags.GPSLongitude, tags.GPSLongitudeRef, 'E', 'W', 180);
  const direction: number = tags.GPSImgDirection;
  const heading = tags.GPSImgDirectionRef === 'T' && Number.isFinite(direction) && direction >= 0 && direction < 360
    ? direction : undefined;
  const focal: number = tags.FocalLengthIn35mmFormat;
  if (!Number.isFinite(focal) || focal <= 0) throw new Error('Photo requires an EXIF 35 mm-equivalent focal length');
  let width: number = tags.ExifImageWidth ?? tags.ImageWidth;
  let height: number = tags.ExifImageHeight ?? tags.ImageHeight;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0) {
    throw new Error('Photo requires EXIF image dimensions');
  }
  if ([5, 6, 7, 8].includes(tags.Orientation)) [width, height] = [height, width];
  const altitudeRef = tags.GPSAltitudeRef instanceof Uint8Array ? tags.GPSAltitudeRef[0] : tags.GPSAltitudeRef;
  const altitude = Number.isFinite(tags.GPSAltitude) && tags.GPSAltitude >= 0 && (altitudeRef === 0 || altitudeRef === 1)
    ? tags.GPSAltitude * (altitudeRef === 1 ? -1 : 1) : undefined;
  const error: number = tags.GPSHPositioningError;
  const positionError = Number.isFinite(error) && error >= 0 ? error : undefined;
  const diagonal = Math.hypot(width, height);
  const fov = (size: number) => 2 * Math.atan(Math.hypot(36, 24) * (size / diagonal) / (2 * focal)) * 180 / Math.PI;
  return { lat, lon, altitude, heading, positionError, width, height, horizontalFov: fov(width), verticalFov: fov(height) };
}
