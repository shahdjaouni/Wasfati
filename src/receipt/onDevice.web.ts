type TesseractApi = {
  recognize: (image: string, lang: string, options: { langPath: string }) => Promise<{ data: { text?: string } }>;
};

/** Arabic + English Tesseract, downloaded the first time she scans in the browser. */
export async function readOnDevice(uri: string): Promise<string> {
  const tesseract = await loadTesseract();
  const result = await tesseract.recognize(uri, 'ara+eng', {
    langPath: 'https://tessdata.projectnaptha.com/4.0.0',
  });
  return result.data.text ?? '';
}

async function loadTesseract(): Promise<TesseractApi> {
  const host = window as unknown as { Tesseract?: TesseractApi };
  if (host.Tesseract) return host.Tesseract;
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('tesseract'));
    document.head.appendChild(script);
  });
  if (!host.Tesseract) throw new Error('tesseract');
  return host.Tesseract;
}
