import ExpoModulesCore
import UIKit
import Vision

/// On-device text recognition (Apple Vision) that returns every line with its
/// position, so receipt prices can be matched back to their item names.
public class ReceiptOcrModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ReceiptOcr")

    Constant("isSupported") { true }

    AsyncFunction("recognizeAsync") { (url: URL) -> [[String: Any]] in
      let data = try Data(contentsOf: url)
      guard let image = UIImage(data: data), let cgImage = image.cgImage else {
        throw Exception(name: "ERR_OCR_IMAGE", description: "Could not read the image")
      }

      let orientation = cgOrientation(image.imageOrientation)
      // Size of the image as Vision sees it after applying the orientation.
      let rotated = [.left, .leftMirrored, .right, .rightMirrored].contains(orientation)
      let width = Double(rotated ? cgImage.height : cgImage.width)
      let height = Double(rotated ? cgImage.width : cgImage.height)

      let request = VNRecognizeTextRequest()
      request.recognitionLevel = .accurate
      // Receipts are mostly abbreviations and numbers — autocorrect hurts more than it helps.
      request.usesLanguageCorrection = false

      let handler = VNImageRequestHandler(cgImage: cgImage, orientation: orientation, options: [:])
      try handler.perform([request])

      var lines: [[String: Any]] = []
      for observation in request.results ?? [] {
        guard let candidate = observation.topCandidates(1).first else { continue }
        // Vision boxes are normalised with the origin at the bottom-left.
        let box = observation.boundingBox
        lines.append([
          "text": candidate.string,
          "left": Double(box.minX) * width,
          "top": Double(1 - box.maxY) * height,
          "width": Double(box.width) * width,
          "height": Double(box.height) * height,
        ])
      }
      return lines
    }
  }
}

private func cgOrientation(_ o: UIImage.Orientation) -> CGImagePropertyOrientation {
  switch o {
  case .up: return .up
  case .upMirrored: return .upMirrored
  case .down: return .down
  case .downMirrored: return .downMirrored
  case .left: return .left
  case .leftMirrored: return .leftMirrored
  case .right: return .right
  case .rightMirrored: return .rightMirrored
  @unknown default: return .up
  }
}
