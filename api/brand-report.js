import * as mupdf from 'mupdf';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '25mb'
    }
  },
  maxDuration: 60
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const {
      pdfBase64,
      cornerLogoBase64,
      cornerLogoMime = 'image/png',
      watermarkBase64,
      watermarkMime = 'image/png'
    } = req.body || {};

    if (!pdfBase64) {
      return res.status(400).json({ error: 'pdfBase64 is required' });
    }

    const inputBytes = Buffer.from(pdfBase64, 'base64');
    const srcDoc = mupdf.Document.openDocument(inputBytes, 'application/pdf');
    const totalPages = srcDoc.countPages();

    // Pre-decode watermark PNG/JPEG into an RGBA pixmap for pixel-level background compositing
    let wmPixmap = null;
    if (watermarkBase64) {
      const wExt = (watermarkMime.includes('jpeg') || watermarkMime.includes('jpg')) ? 'image/jpeg' : 'image/png';
      const wDoc = mupdf.Document.openDocument(Buffer.from(watermarkBase64, 'base64'), wExt);
      if (wDoc.countPages() > 0) {
        const wPage = wDoc.loadPage(0);
        wmPixmap = wPage.toPixmap(mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB, true, true);
      }
    }

    const outDoc = await PDFDocument.create();
    const fontBold = await outDoc.embedFont(StandardFonts.HelveticaBold);
    const fontRegular = await outDoc.embedFont(StandardFonts.Helvetica);

    let cornerImg = null;
    if (cornerLogoBase64) {
      const cBytes = Buffer.from(cornerLogoBase64, 'base64');
      cornerImg = cornerLogoMime.includes('jpeg') || cornerLogoMime.includes('jpg')
        ? await outDoc.embedJpg(cBytes)
        : await outDoc.embedPng(cBytes);
    }

    const navy = rgb(0.07, 0.16, 0.32);
    const teal = rgb(0.05, 0.48, 0.52);
    const slate = rgb(0.32, 0.36, 0.44);
    const lightTint = rgb(0.97, 0.985, 0.995);
    const white = rgb(1, 1, 1);

    const dpiScale = 200 / 72;
    const matrix = mupdf.Matrix.scale(dpiScale, dpiScale);

    for (let i = 0; i < totalPages; i++) {
      const srcPage = srcDoc.loadPage(i);
      const bounds = srcPage.getBounds();
      const ptWidth = bounds[2] - bounds[0];
      const ptHeight = bounds[3] - bounds[1];

      const pixmap = srcPage.toPixmap(matrix, mupdf.ColorSpace.DeviceRGB, false, true);
      const pxWidth = pixmap.getWidth();
      const pxHeight = pixmap.getHeight();
      const pixels = pixmap.getPixels();

      // Step A: Scrub faint background watermarks (Remedies lotus / light tints) to pure white
      for (let p = 0; p < pixels.length; p += 4) {
        const r = pixels[p];
        const g = pixels[p + 1];
        const b = pixels[p + 2];
        if (r > 208 && g > 208 && b > 208) {
          pixels[p] = 255;
          pixels[p + 1] = 255;
          pixels[p + 2] = 255;
        }
      }

      // Step B: Composite center watermark ONLY onto clean white background pixels
      // (skips dark text, borders, signatures, QR & barcodes so watermark stays strictly behind them)
      if (wmPixmap) {
        const wmW = wmPixmap.getWidth();
        const wmH = wmPixmap.getHeight();
        const wmPixels = wmPixmap.getPixels(); // RGBA (4 channels)
        const wmHasAlpha = wmPixmap.getNumberOfComponents() >= 4;

        const targetW = Math.round(pxWidth * 0.46);
        const scale = targetW / wmW;
        const targetH = Math.round(wmH * scale);

        const startX = Math.round((pxWidth - targetW) / 2);
        const startY = Math.round((pxHeight - targetH) / 2);
        const wmStrength = 0.11; // subtle watermark strength

        for (let ty = 0; ty < targetH; ty++) {
          const py = startY + ty;
          if (py < 0 || py >= pxHeight) continue;
          const sy = Math.min(wmH - 1, Math.floor(ty / scale));

          for (let tx = 0; tx < targetW; tx++) {
            const px = startX + tx;
            if (px < 0 || px >= pxWidth) continue;
            const sx = Math.min(wmW - 1, Math.floor(tx / scale));

            const pIdx = (py * pxWidth + px) * 4;
            const pr = pixels[pIdx];
            const pg = pixels[pIdx + 1];
            const pb = pixels[pIdx + 2];

            // Only draw on near-white background pixels; leave text/boxes/lines untouched
            if (pr > 242 && pg > 242 && pb > 242) {
              const sIdx = (sy * wmW + sx) * pixmap.getNumberOfComponents();
              const wr = wmPixels[sIdx];
              const wg = wmPixels[sIdx + 1];
              const wb = wmPixels[sIdx + 2];
              const wa = wmHasAlpha ? (wmPixels[sIdx + 3] / 255) : 1;

              const alpha = wa * wmStrength;
              if (alpha > 0.005) {
                pixels[pIdx] = Math.round(pr * (1 - alpha) + wr * alpha);
                pixels[pIdx + 1] = Math.round(pg * (1 - alpha) + wg * alpha);
                pixels[pIdx + 2] = Math.round(pb * (1 - alpha) + wb * alpha);
              }
            }
          }
        }
      }

      const cleanPngBytes = pixmap.asPNG();
      const pageImg = await outDoc.embedPng(cleanPngBytes);

      const page = outDoc.addPage([ptWidth, ptHeight]);
      page.drawImage(pageImg, {
        x: 0,
        y: 0,
        width: ptWidth,
        height: ptHeight
      });

      // 1. Clean Top Header + Left Selfcare Logo (no right-side label)
      page.drawRectangle({
        x: 0,
        y: ptHeight - 72,
        width: ptWidth,
        height: 72,
        color: white
      });

      if (cornerImg) {
        const maxW = 118;
        const maxH = 38;
        const scale = Math.min(maxW / cornerImg.width, maxH / cornerImg.height);
        const w = cornerImg.width * scale;
        const h = cornerImg.height * scale;
        page.drawImage(cornerImg, {
          x: 22,
          y: ptHeight - 20 - h,
          width: w,
          height: h
        });
      }

      // 2. Clean Bottom Strip (covers stray text below barcode/QR) + Selfcare Footer
      const footerH = 40;
      page.drawRectangle({
        x: 0,
        y: 0,
        width: ptWidth,
        height: footerH,
        color: white
      });

      page.drawRectangle({
        x: 0,
        y: 0,
        width: ptWidth,
        height: footerH,
        color: lightTint
      });

      page.drawLine({
        start: { x: 20, y: footerH },
        end: { x: ptWidth - 20, y: footerH },
        thickness: 1.2,
        color: teal
      });

      page.drawLine({
        start: { x: 20, y: footerH },
        end: { x: 150, y: footerH },
        thickness: 1.8,
        color: navy
      });

      page.drawText('SELFCARE DIAGNOSTICS', {
        x: 22,
        y: 24,
        size: 8.4,
        font: fontBold,
        color: navy
      });

      page.drawText('Masjid St, 4th Main Rd, MG Nagar, Vettuvankeni, ECR, Chennai - 600115', {
        x: 22,
        y: 10,
        size: 6.8,
        font: fontRegular,
        color: slate
      });

      const rightTop = 'Helpline: +91 7010174890';
      const rightTopW = fontBold.widthOfTextAtSize(rightTop, 7.4);
      page.drawText(rightTop, {
        x: ptWidth - 22 - rightTopW,
        y: 24,
        size: 7.4,
        font: fontBold,
        color: teal
      });

      const rightBot = 'selfcarediagnostics.in';
      const rightBotW = fontRegular.widthOfTextAtSize(rightBot, 7);
      page.drawText(rightBot, {
        x: ptWidth - 22 - rightBotW,
        y: 10,
        size: 7,
        font: fontRegular,
        color: slate
      });
    }

    const outBytes = await outDoc.save();
    return res.status(200).json({
      success: true,
      pageCount: totalPages,
      brandedPdfBase64: Buffer.from(outBytes).toString('base64')
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Branding failed' });
  }
}
