import { PRINT_BARCODE, renderBarcodeCanvas, renderStaffHeaderBannerCanvas } from './barcode';
import {
  buildEscPosTicket,
  canvasToEscPosRaster,
  imageDataUrlToEscPosRaster,
  uint8ToBase64,
} from './escpos';
import { isElectron } from './platform';

export type ThermalPrintResult = {
  ok: boolean;
  message: string;
  printer?: string;
};

function desktopApi() {
  if (typeof window === 'undefined') return undefined;
  return window.tailorDesktop;
}

export function canPrintThermal() {
  return isElectron() && Boolean(desktopApi()?.printRaw);
}

export async function printThermalTicket(input: {
  title?: string;
  headerLines?: string[];
  lines: string[];
  barcodeValue: string;
  dateLabel?: string;
  orderNumber?: string;
  footer?: string;
  afterBarcodeLines?: string[];
  headerImageUrl?: string;
  copies?: number;
  barcodePlacement?: 'middle' | 'end';
  bold?: boolean;
  showBarcodeValue?: boolean;
}): Promise<ThermalPrintResult> {
  const api = desktopApi();
  if (!api?.printRaw) {
    return { ok: false, message: 'Thermal print is only available in the Windows app' };
  }

  const canvas =
    input.dateLabel != null || input.orderNumber != null
      ? renderStaffHeaderBannerCanvas(
          input.dateLabel ?? '',
          input.orderNumber ?? '',
          input.barcodeValue,
        )
      : renderBarcodeCanvas(input.barcodeValue, {
          height: PRINT_BARCODE.height,
          moduleWidth: PRINT_BARCODE.moduleWidth,
          maxWidth: PRINT_BARCODE.maxWidth,
          displayValue: false,
        });
  const raster = canvasToEscPosRaster(canvas);
  let headerRaster: Uint8Array | undefined;
  if (input.headerImageUrl) {
    try {
      headerRaster = await imageDataUrlToEscPosRaster(input.headerImageUrl, 240);
    } catch {
      headerRaster = undefined;
    }
  }

  const copyCount = Math.max(1, Math.min(2, input.copies ?? 1));
  const payloads: Uint8Array[] = [];
  for (let index = 0; index < copyCount; index += 1) {
    payloads.push(
      buildEscPosTicket({
        title: input.title ?? '',
        headerLines:
          input.dateLabel != null || input.orderNumber != null ? [] : input.headerLines,
        lines: input.lines,
        barcodeValue: input.barcodeValue,
        raster,
        headerRaster,
        footer: input.footer,
        afterBarcodeLines: input.afterBarcodeLines,
        barcodePlacement: input.barcodePlacement,
        bold: input.bold,
        showBarcodeValue: input.showBarcodeValue,
      }),
    );
  }
  const total = payloads.reduce((sum, part) => sum + part.length, 0);
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const part of payloads) {
    combined.set(part, offset);
    offset += part.length;
  }

  return api.printRaw(uint8ToBase64(combined));
}
