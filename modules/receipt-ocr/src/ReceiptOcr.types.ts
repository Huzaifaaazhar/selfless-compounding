/** One line of recognised text with its bounding box (image pixels, origin top-left). */
export interface OcrLine {
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
}
