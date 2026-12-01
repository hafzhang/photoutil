import ImageTool from './ImageTool';
import { extFromMime } from '../../lib/format';

interface Props {
  from: string;
  to: string;
}

export default function Converter({ from, to }: Props) {
  const fromExt = extFromMime(from).toUpperCase();
  const toExt = extFromMime(to).toUpperCase();

  return (
    <ImageTool
      accept={[from]}
      targetMime={to}
      showStrength
      defaultStrength="none"
      dropLabel={`Drop ${fromExt} files here, or click to choose`}
      dropHint={`Converted to ${toExt} locally in your browser — nothing is uploaded.`}
    />
  );
}
