import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';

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

    const pdfBytes = Buffer.from(pdfBase64, 'base64');
    const pdfDoc = await PDFDocument.load(pdfBytes);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

    let cornerImg = null;
    if (cornerLogoBase64) {
      const cBytes = Buffer.from(cornerLogoBase64, 'base64');
      cornerImg = cornerLogoMime.includes('jpeg') || cornerLogoMime.includes('jpg')
        ? await pdfDoc.embedJpg(cBytes)
        : await pdfDoc.embedPng(cBytes);
    }

    let watermarkImg = null;
    if (watermarkBase64) {
      const wBytes = Buffer.from(watermarkBase64, 'base64');
      watermarkImg = watermarkMime.includes('jpeg') || watermarkMime.includes('jpg')
        ? await pdfDoc.embedJpg(wBytes)
        : await pdfDoc.embedPng(wBytes);
    }

    const pages = pdfDoc.getPages();
    const totalPages = pages.length;

    const navy = rgb(0.07, 0.16, 0.32);
    const teal = rgb(0.05, 0.48, 0.52);
    const slate = rgb(0.32, 0.36, 0.44);
    const lightTint = rgb(0.96, 0.98, 0.99);
    const borderSoft = rgb(0.80, 0.85, 0.90);
    const white = rgb(1, 1, 1);

    for (let i = 0; i < totalPages; i++) {
      const page = pages[i];
      const { width, height } = page.getSize();

      // 1. Clean top header area & place crisp compact Selfcare logo
      page.drawRectangle({
        x: 0,
        y: height - 88,
        width: width,
        height: 88,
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
          y: height - 48 - (h - 24) / 2,
          width: w,
          height: h
        });
      }

      // Subtle right-side badge in header area
      const badgeText = 'DIAGNOSTIC LABORATORY';
      const badgeWidth = fontBold.widthOfTextAtSize(badgeText, 7) + 14;
      page.drawRectangle({
        x: width - 22 - badgeWidth,
        y: height - 38,
        width: badgeWidth,
        height: 16,
        color: lightTint,
        borderColor: borderSoft,
        borderWidth: 0.6
      });
      page.drawText(badgeText, {
        x: width - 22 - badgeWidth + 7,
        y: height - 32.5,
        size: 7,
        font: fontBold,
        color: teal
      });

      // 2. Mask underlying Remedies center watermark & draw Selfcare watermark
      if (watermarkImg) {
        const targetW = width * 0.54;
        const scale = targetW / watermarkImg.width;
        const w = watermarkImg.width * scale;
        const h = watermarkImg.height * scale;
        const cx = (width - w) / 2;
        const cy = (height - h) / 2;

        // Solid white mask to hide underlying partner center watermark/lotus mark
        page.drawRectangle({
          x: cx - 10,
          y: cy - 10,
          width: w + 20,
          height: h + 20,
          color: white
        });

        // Selfcare watermark
        page.drawImage(watermarkImg, {
          x: cx,
          y: cy,
          width: w,
          height: h,
          opacity: 0.12
        });
      }

      // 3. Clean bottom strip & professional two-tier Selfcare footer
      page.drawRectangle({
        x: 0,
        y: 0,
        width: width,
        height: 40,
        color: lightTint
      });

      page.drawLine({
        start: { x: 20, y: 40 },
        end: { x: width - 20, y: 40 },
        thickness: 1.1,
        color: teal
      });

      const line1Left = 'SELFCARE DIAGNOSTICS';
      const line1Right = 'Vettuvankeni, ECR, Chennai - 600115';
      page.drawText(line1Left, {
        x: 22,
        y: 24,
        size: 8,
        font: fontBold,
        color: navy
      });

      const r1Width = fontRegular.widthOfTextAtSize(line1Right, 7.2);
      page.drawText(line1Right, {
        x: width - 22 - r1Width,
        y: 24,
        size: 7.2,
        font: fontRegular,
        color: slate
      });

      const line2Left = 'Masjid St, 4th Main Rd, MG Nagar  |  +91 7010174890  |  selfcarediagnostics.in';
      const line2Right = `Page ${i + 1} of ${totalPages}`;
      page.drawText(line2Left, {
        x: 22,
        y: 10,
        size: 6.8,
        font: fontRegular,
        color: slate
      });

      const r2Width = fontBold.widthOfTextAtSize(line2Right, 6.8);
      page.drawText(line2Right, {
        x: width - 22 - r2Width,
        y: 10,
        size: 6.8,
        font: fontBold,
        color: navy
      });
    }

    const outBytes = await pdfDoc.save();
    return res.status(200).json({
      success: true,
      pageCount: totalPages,
      brandedPdfBase64: Buffer.from(outBytes).toString('base64')
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Branding failed' });
  }
}
