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

    let watermarkImg = null;
    if (watermarkBase64) {
      const wBytes = Buffer.from(watermarkBase64, 'base64');
      watermarkImg = watermarkMime.includes('jpeg') || watermarkMime.includes('jpg')
        ? await outDoc.embedJpg(wBytes)
        : await outDoc.embedPng(wBytes);
    }

    const navy = rgb(0.07, 0.16, 0.32);
    const teal = rgb(0.05, 0.48, 0.52);
    const slate = rgb(0.32, 0.36, 0.44);
    const lightTint = rgb(0.97, 0.985, 0.995);
    const white = rgb(1, 1, 1);

    // Render scale: 200 DPI (200 / 72 ≈ 2.777) for sharp text & barcodes
    const dpiScale = 200 / 72;
    const matrix = mupdf.Matrix.scale(dpiScale, dpiScale);

    for (let i = 0; i < totalPages; i++) {
      const srcPage = srcDoc.loadPage(i);
      const bounds = srcPage.getBounds();
      const ptWidth = bounds[2] - bounds[0];
      const ptHeight = bounds[3] - bounds[1];

      // Render page to RGBA pixmap
      const pixmap = srcPage.toPixmap(matrix, mupdf.ColorSpace.DeviceRGB, false, true);
      const pxWidth = pixmap.getWidth();
      const pxHeight = pixmap.getHeight();
      const pixels = pixmap.getPixels(); // Uint8ClampedArray (R, G, B, A)

      // Scrub faint background watermarks (lotus mark / light gray-pink-green tints) to pure white
      // Keeps dark text, table borders, signatures, QR & barcodes intact
      for (let p = 0; p < pixels.length; p += 4) {
        const r = pixels[p];
        const g = pixels[p + 1];
        const b = pixels[p + 2];

        // Faint watermark pixels have high brightness across all channels (> 208)
        if (r > 208 && g > 208 && b > 208) {
          pixels[p] = 255;
          pixels[p + 1] = 255;
          pixels[p + 2] = 255;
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

      // 2. Center Selfcare Watermark (on clean scrubbed background)
      if (watermarkImg) {
        const targetW = ptWidth * 0.48;
        const scale = targetW / watermarkImg.width;
        const w = watermarkImg.width * scale;
        const h = watermarkImg.height * scale;
        page.drawImage(watermarkImg, {
          x: (ptWidth - w) / 2,
          y: (ptHeight - h) / 2,
          width: w,
          height: h,
          opacity: 0.10
        });
      }

      // 3. Clean Bottom Strip (covers stray text below barcode/QR) + Selfcare Footer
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
