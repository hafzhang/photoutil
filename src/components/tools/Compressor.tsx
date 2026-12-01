import ImageTool from './ImageTool';
import { SUPPORTED_MIMES } from '../../lib/format';

export default function Compressor() {
  return (
    <ImageTool
      accept={SUPPORTED_MIMES}
      targetMime="same"
      nameSuffix="-compressed"
      showStrength
      showResize
    />
  );
}
