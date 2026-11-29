/**
 * Receipt scanning (iOS/Android). The photo is taken or picked, normalised
 * (rotation baked in, resized), read with on-device OCR (Apple Vision on iOS,
 * Google ML Kit on Android), parsed, and then deleted. Nothing is uploaded.
 */
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { parseReceipt, type ParsedReceipt } from '@/lib/receipt';
import ReceiptOcr from '../../modules/receipt-ocr';

export const scanSupported = ReceiptOcr.isSupported;

export type ScanSource = 'camera' | 'library';

export class ScanPermissionError extends Error {
  constructor(what: string) {
    super(`Allow ${what} access in Settings to scan receipts.`);
    this.name = 'ScanPermissionError';
  }
}

function safeDelete(uri: string | undefined) {
  if (!uri) return;
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // Best effort — the cache directory is cleared by the OS anyway.
  }
}

/** Returns null if the user cancelled. */
export async function scanReceipt(source: ScanSource): Promise<ParsedReceipt | null> {
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 1,
    // Android's picker has a free-form crop, handy for cutting out the table/background.
    allowsEditing: Platform.OS === 'android',
    exif: false,
  };

  let result: ImagePicker.ImagePickerResult;
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new ScanPermissionError('camera');
    result = await ImagePicker.launchCameraAsync(options);
  } else {
    result = await ImagePicker.launchImageLibraryAsync(options);
  }
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];

  // Bake in EXIF rotation and keep the image a sensible size for OCR.
  const ctx = ImageManipulator.manipulate(asset.uri);
  const longest = Math.max(asset.width || 0, asset.height || 0);
  if (longest > 2400) {
    if ((asset.width || 0) >= (asset.height || 0)) ctx.resize({ width: 2400, height: null });
    else ctx.resize({ width: null, height: 2400 });
  }
  const rendered = await ctx.renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.92 });

  try {
    const lines = await ReceiptOcr.recognizeAsync(saved.uri);
    return parseReceipt(lines);
  } finally {
    safeDelete(saved.uri);
    if (source === 'camera') safeDelete(asset.uri);
  }
}
