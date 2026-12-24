export interface BcvResult {
  rate: number;
  date: string;
}

async function fetchWithTimeout(url: string, timeoutMs = 6000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { cache: 'no-store', signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchOfficialBcvRate(): Promise<BcvResult | null> {
  const sources: Array<() => Promise<BcvResult>> = [
    async () => {
      const r = await fetchWithTimeout('https://ve.dolarapi.com/v1/dolares/oficial');
      if (!r.ok) throw new Error('dolarapi');
      const d = (await r.json()) as {
        promedio?: number;
        venta?: number;
        compra?: number;
        fechaActualizacion?: string;
      };
      const val = Number(d.promedio || d.venta || d.compra);
      if (!val || val <= 0) throw new Error('invalid');
      const dt = d.fechaActualizacion
        ? new Date(d.fechaActualizacion).toLocaleDateString('es-VE')
        : new Date().toLocaleDateString('es-VE');
      return { rate: Number(val.toFixed(2)), date: dt };
    },
    async () => {
      const r = await fetchWithTimeout('https://rates.dolarvzla.com/bcv/current.json');
      if (!r.ok) throw new Error('dolarvzla');
      const d = (await r.json()) as { current?: { usd?: number; date?: string } };
      const val = Number(d?.current?.usd);
      if (!val || val <= 0) throw new Error('invalid');
      return { rate: Number(val.toFixed(2)), date: d?.current?.date || new Date().toLocaleDateString('es-VE') };
    },
    async () => {
      const r = await fetchWithTimeout('https://datos.cromstudio.com.ve/tasa');
      if (!r.ok) throw new Error('cromstudio');
      const d = (await r.json()) as { tasas?: { USD?: number }; fecha_valor?: string };
      const val = Number(d?.tasas?.USD);
      if (!val || val <= 0) throw new Error('invalid');
      return { rate: Number(val.toFixed(2)), date: d?.fecha_valor || new Date().toLocaleDateString('es-VE') };
    },
  ];

  for (const src of sources) {
    try {
      const res = await src();
      if (res.rate > 0) return res;
    } catch {
      // Try next official mirror
    }
  }
  return null;
}
