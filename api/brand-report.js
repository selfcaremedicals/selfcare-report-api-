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
    const white = rgb(1, 1, 1);

    for (let i = 0; i < totalPages; i++) {
      const page = pages[i];
      const { width, height } = page.getSize();

      // STEP 1: Top Header - Clean white area + Left Corner Logo (No right-side label)
      page.drawRectangle({
        x: 0,
        y: height - 72,
        width: width,
        height: 72,
        color: white
      });

      if (cornerImg) {
        const maxW = 116;
        const maxH = 36;
        const scale = Math.min(maxW / cornerImg.width, maxH / cornerImg.height);
        const w = cornerImg.width * scale;
        const h = cornerImg.height * scale;
        page.drawImage(cornerImg, {
          x: 22,
          y: height - 20 - h,
          width: w,
          height: h
        });
      }

      // STEP 2: Center Reports/Watermark Section - Clean White Background first
      let centerBox = null;
      if (watermarkImg) {
        const targetW = width * 0.48;
        const scale = targetW / watermarkImg.width;
        const w = watermarkImg.width * scale;
        const h = watermarkImg.height * scale;
        const cx = (width - w) / 2;
        const cy = (height - h) / 2;

        // White background in center area before adding center logo
        page.drawRectangle({
          x: cx - 6,
          y: cy - 6,
          width: w + 12,
          height: h + 12,
          color: white
        });

        centerBox = { x: cx, y: cy, width: w, height: h };
      }

      // STEP 3: Bottom Barcode & QR Below Area - Clean White Background first
      const footerH = 36;
      page.drawRectangle({
        x: 0,
        y: 0,
        width: width,
        height: footerH,
        color: white
      });

      // STEP 4: Add Center Logo (Watermark) on top of Step 2 white background
      if (watermarkImg && centerBox) {
        page.drawImage(watermarkImg, {
          x: centerBox.x,
          y: centerBox.y,
          width: centerBox.width,
          height: centerBox.height,
          opacity: 0.12
        });
      }

      // STEP 5: Add Selfcare Footer on top of Step 3 white background
      page.drawRectangle({
        x: 0,
        y: 0,
        width: width,
        height: footerH,
        color: lightTint
      });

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

      page.drawText('SELFCARE DIAGNOSTICS', {
        x: 22,
        y: 22,
        size: 8.2,
        font: fontBold,
        color: navy
      });

      page.drawText('Masjid St, 4th Main Rd, MG Nagar, Vettuvankeni, ECR, Chennai - 600115', {
        x: 22,
        y: 9.5,
        size: 6.7,
        font: fontRegular,
        color: slate
      });

      const rightTop = 'Helpline: +91 7010174890';
      const rightTopW = fontBold.widthOfTextAtSize(rightTop, 7.2);
      page.drawText(rightTop, {
        x: width - 22 - rightTopW,
        y: 22,
        size: 7.2,
        font: fontBold,
        color: teal
      });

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
