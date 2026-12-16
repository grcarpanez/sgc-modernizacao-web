import { toPng } from "html-to-image";
import { jsPDF } from "jspdf";

/**
 * Gera PNG de alta precisão a partir de um elemento de arte já renderizado em tamanho real
 * (1080x1440, 1080x1350 ou 1080x1920), suportando escala 1x ou 2x (alta nitidez).
 */
export async function renderElementToPngDataUrl(
  element: HTMLElement,
  pixelRatio: 1 | 2 = 2
): Promise<string> {
  if (typeof document !== "undefined" && "fonts" in document) {
    await document.fonts.ready;
  }

  return toPng(element, {
    cacheBust: true,
    pixelRatio,
    width: element.offsetWidth,
    height: element.offsetHeight,
    backgroundColor: element.style.backgroundColor || "#FFFFFF",
    style: {
      transform: "none",
      transformOrigin: "top left",
    },
  });
}

export function triggerDataUrlDownload(dataUrl: string, filename: string) {
  const link = document.createElement("a");
  link.download = filename;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(",");
  const mimeMatch = header.match(/data:(.*?);base64/);
  const mime = mimeMatch ? mimeMatch[1] : "image/png";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

/**
 * Exporta um ou mais slides em PDF clicável!
 * Cada contato com WhatsApp vira link wa.me, telefone fixo vira tel:, e o endereço abre o Google Maps,
 * mantendo 100% da fidelidade visual da imagem e sem precisar sublinhar os textos na arte.
 */
export async function exportSlidesToClickablePdf(
  elements: HTMLElement[],
  filename: string
): Promise<void> {
  if (elements.length === 0) return;

  const first = elements[0];
  const widthPx = first.offsetWidth || 1080;
  const heightPx = first.offsetHeight || 1440;

  // 1 pt = 0.75 px (mesma proporção 810x1080 pt usada pelo Canva no PDF!)
  const pxToPt = 0.75;
  const pageWidthPt = widthPx * pxToPt;
  const pageHeightPt = heightPx * pxToPt;

  const pdf = new jsPDF({
    orientation: pageHeightPt >= pageWidthPt ? "portrait" : "landscape",
    unit: "pt",
    format: [pageWidthPt, pageHeightPt],
    compress: true,
  });

  for (let idx = 0; idx < elements.length; idx++) {
    const el = elements[idx];
    if (idx > 0) {
      pdf.addPage([pageWidthPt, pageHeightPt], pageHeightPt >= pageWidthPt ? "portrait" : "landscape");
    }

    const pngDataUrl = await renderElementToPngDataUrl(el, 2);
    pdf.addImage(pngDataUrl, "PNG", 0, 0, pageWidthPt, pageHeightPt, undefined, "FAST");

    // Mapeia coordenadas exatas dos elementos marcados com data-pdf-link
    const rootRect = el.getBoundingClientRect();
    const scaleX = rootRect.width > 0 ? pageWidthPt / rootRect.width : pxToPt;
    const scaleY = rootRect.height > 0 ? pageHeightPt / rootRect.height : pxToPt;

    const linkNodes = el.querySelectorAll<HTMLElement>("[data-pdf-link]");
    linkNodes.forEach((node) => {
      const url = node.getAttribute("data-pdf-link");
      if (!url) return;
      const rect = node.getBoundingClientRect();
      const x = (rect.left - rootRect.left) * scaleX;
      const y = (rect.top - rootRect.top) * scaleY;
      const w = rect.width * scaleX;
      const h = rect.height * scaleY;
      if (w > 2 && h > 2) {
        pdf.link(x, y, w, h, { url });
      }
    });
  }

  pdf.save(filename);
}
