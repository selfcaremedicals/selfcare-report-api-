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
    const lightTint = rgb(0.97, 0.985, 0.995);
    const borderSoft = rgb(0.78, 0.85, 0.90);
    const white = rgb(1, 1, 1);

    for (let i = 0; i < totalPages; i++) {
      const page = pages[i];
      const { width, height } = page.getSize();

      // 1. Clean top header strip & place crisp Selfcare logo
      page.drawRectangle({
        x: 0,
        y: height - 72,
        width: width,
        height: 72,
        color: white
      });

      if (cornerImg) {
        const maxW = 112;
        const maxH = 34;
        const scale = Math.min(maxW / cornerImg.width, maxH / cornerImg.height);
        const w = cornerImg.width * scale;
        const h = cornerImg.height * scale;
        page.drawImage(cornerImg, {
          x: 22,
          y: height - 22 - h,
          width: w,
          height: h
        });
      }

      // Subtle right-side badge in header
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

      // 2. Center Selfcare watermark (without hiding report table text)
      if (watermarkImg) {
        const targetW = width * 0.50;
        const scale = targetW / watermarkImg.width;
        const w = watermarkImg.width * scale;
        const h = watermarkImg.height * scale;
        page.drawImage(watermarkImg, {
          x: (width - w) / 2,
          y: (height - h) / 2,
          width: w,
          height: h,
          opacity: 0.08
        });
      }

      // 3. Professional bottom footer (covers stray bottom text cleanly, no duplicate page number)
      const footerH = 36;
      page.drawRectangle({
        x: 0,
        y: 0,
        width: width,
        height: footerH,
        color: white
      });

      page.drawRectangle({
        x: 0,
        y: 0,
        width: width,
        height: footerH,
        color: lightTint
      });

      // Thin two-tone top rule on footer
      page.drawLine({
        start: { x: 20, y: footerH },
        end: { x: width - 20, y: footerH },
        thickness: 1.2,
        color: teal
      });

      page.drawLine({
        start: { x: 20, y: footerH },
        end: { x: 145, y: footerH },
        thickness: 1.6,
        color: navy
      });

      // Left tier 1: Brand Name
      page.drawText('SELFCARE DIAGNOSTICS', {
        x: 22,
        y: 22,
        size: 8.2,
        font: fontBold,
        color: navy
      });

      // Left tier 2: Address
      page.drawText('Masjid St, 4th Main Rd, MG Nagar, Vettuvankeni, ECR, Chennai - 600115', {
        x: 22,
        y: 9.5,
        size: 6.7,
        font: fontRegular,
        color: slate
      });

      // Right tier 1: Phone
      const rightTop = 'Helpline: +91 7010174890';
      const rightTopW = fontBold.widthOfTextAtSize(rightTop, 7.2);
      page.drawText(rightTop, {
        x: width - 22 - rightTopW,
        y: 22,
        size: 7.2,
        font: fontBold,
        color: teal
      });

      // Right tier 2: Website
      const rightBot = 'selfcarediagnostics.in';
      const rightBotW = fontRegular.widthOfTextAtSize(rightBot, 6.8);
      page.drawText(rightBot, {
        x: width - 22 - rightBotW,
        y: 9.5,
        size: 6.8,
        font: fontRegular,
        color: slate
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
