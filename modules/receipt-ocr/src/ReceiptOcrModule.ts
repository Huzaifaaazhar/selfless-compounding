import { NativeModule, requireNativeModule } from 'expo';
import type { OcrLine } from './ReceiptOcr.types';

declare class ReceiptOcrModule extends NativeModule<Record<string, never>> {
  readonly isSupported: boolean;
  /** Recognise text in a local image (file:// or content:// URI). Runs entirely on-device. */
  recognizeAsync(uri: string): Promise<OcrLine[]>;
}

export default requireNativeModule<ReceiptOcrModule>('ReceiptOcr');
