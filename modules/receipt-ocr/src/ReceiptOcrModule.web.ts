import { NativeModule, registerWebModule } from 'expo';
import type { OcrLine } from './ReceiptOcr.types';

// Receipt scanning is only available in the Android and iOS apps.
class ReceiptOcrModule extends NativeModule<Record<string, never>> {
  readonly isSupported = false;
  async recognizeAsync(_uri: string): Promise<OcrLine[]> {
    throw new Error('Receipt scanning is available in the Android and iOS app.');
  }
}

export default registerWebModule(ReceiptOcrModule, 'ReceiptOcrModule');
