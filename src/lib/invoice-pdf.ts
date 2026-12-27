import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

export async function captureElementAsCanvas(element: HTMLElement): Promise<HTMLCanvasElement> {
  return html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: "#FFFFFF",
    logging: false,
  });
}

export async function downloadInvoicePdf(
  element: HTMLElement,
  fileName: string
): Promise<Blob> {
  const canvas = await captureElementAsCanvas(element);
  const imgData = canvas.toDataURL("image/png");

  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 10;
  const maxWidth = pageWidth - margin * 2;
  const imgHeight = (canvas.height * maxWidth) / canvas.width;

  const finalHeight = Math.min(imgHeight, pageHeight - margin * 2);
  const finalWidth = (canvas.width * finalHeight) / canvas.height;

  pdf.addImage(imgData, "PNG", margin, margin, finalWidth, finalHeight);
  pdf.save(`${fileName}.pdf`);
  return pdf.output("blob");
}

export async function generateInvoicePngBlob(element: HTMLElement): Promise<Blob> {
  const canvas = await captureElementAsCanvas(element);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not generate image blob"));
    }, "image/png");
  });
}

