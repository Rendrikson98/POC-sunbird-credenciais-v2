import qrcode from 'qrcode-generator';
import { useMemo } from 'react';

export function Qr({ texto, rotulo = 'QR da oferta' }: { texto: string; rotulo?: string }) {
  const qr = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(texto);
    q.make();
    return q;
  }, [texto]);
  const n = qr.getModuleCount();
  const margem = 4;
  const celulas: string[] = [];
  for (let l = 0; l < n; l++) for (let c = 0; c < n; c++) if (qr.isDark(l, c)) celulas.push(`M${c + margem} ${l + margem}h1v1h-1z`);
  return (
    <svg role="img" aria-label={rotulo} viewBox={`0 0 ${n + 2 * margem} ${n + 2 * margem}`} width={240} height={240} shapeRendering="crispEdges">
      <rect width="100%" height="100%" fill="#fff" />
      <path d={celulas.join('')} fill="#000" />
    </svg>
  );
}
