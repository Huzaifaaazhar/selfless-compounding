/** Web preview: receipt scanning needs the phone's on-device OCR. */
import type { ParsedReceipt } from '@/lib/receipt';

export const scanSupported = false;
export type ScanSource = 'camera' | 'library';

export class ScanPermissionError extends Error {}

export async function scanReceipt(_source: ScanSource): Promise<ParsedReceipt | null> {
  throw new Error('Receipt scanning is available in the Android and iOS app.');
}
