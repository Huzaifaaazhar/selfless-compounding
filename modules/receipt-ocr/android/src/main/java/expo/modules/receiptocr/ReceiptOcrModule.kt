package expo.modules.receiptocr

import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * On-device text recognition that returns every line *with its position*.
 * Receipts are laid out in columns (item name … price), so positions are
 * needed to put each price back on the same row as its item.
 */
class ReceiptOcrModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ReceiptOcr")

    Constant("isSupported") { true }

    AsyncFunction("recognizeAsync") { uriString: String, promise: Promise ->
      try {
        val context = appContext.reactContext ?: throw Exception("React context is not available")
        val uri = when {
          uriString.startsWith("content://") || uriString.startsWith("file://") -> Uri.parse(uriString)
          else -> {
            val file = File(uriString)
            if (!file.exists()) throw Exception("File not found: $uriString")
            Uri.fromFile(file)
          }
        }
        val image = InputImage.fromFilePath(context, uri)
        val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        recognizer.process(image)
          .addOnSuccessListener { result ->
            val lines = ArrayList<Map<String, Any>>()
            for (block in result.textBlocks) {
              for (line in block.lines) {
                val box = line.boundingBox ?: continue
                lines.add(
                  mapOf(
                    "text" to line.text,
                    "left" to box.left.toDouble(),
                    "top" to box.top.toDouble(),
                    "width" to box.width().toDouble(),
                    "height" to box.height().toDouble(),
                  )
                )
              }
            }
            recognizer.close()
            promise.resolve(lines)
          }
          .addOnFailureListener { error ->
            recognizer.close()
            promise.reject(CodedException("ERR_OCR_FAILED", error.message ?: "Text recognition failed", error))
          }
      } catch (error: Exception) {
        promise.reject(CodedException("ERR_OCR_IMAGE", error.message ?: "Could not read the image", error))
      }
    }
  }
}
