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

    for (let i = 0; i < totalPages; i++) {
      const page = pages[i];
      const { width, height } = page.getSize();

      // 1. Hide top tie-up logo & "Lab Report" above NAME / UHID details
      page.drawRectangle({
        x: 0,
        y: height - 92,
        width: width,
        height: 92,
        color: rgb(1, 1, 1)
      });

      // Add top-left Selfcare logo
      if (cornerImg) {
        const maxW = 135;
        const maxH = 44;
        const scale = Math.min(maxW / cornerImg.width, maxH / cornerImg.height);
        const w = cornerImg.width * scale;
        const h = cornerImg.height * scale;
        page.drawImage(cornerImg, {
          x: 24,
          y: height - 62,
          width: w,
          height: h
        });
      }

      // 2. Center 10% opacity watermark
      if (watermarkImg) {
        const targetW = width * 0.56;
        const scale = targetW / watermarkImg.width;
        const w = watermarkImg.width * scale;
        const h = watermarkImg.height * scale;
        page.drawImage(watermarkImg, {
          x: (width - w) / 2,
          y: (height - h) / 2,
          width: w,
          height: h,
          opacity: 0.10
        });
      }

      // 3. Hide only bottom-most tie-up strip BELOW Doctor signature, QR & NABL logo
      page.drawRectangle({
        x: 0,
        y: 0,
        width: width,
        height: 36,
        color: rgb(1, 1, 1)
      });

      // Add compact Selfcare footer
      page.drawLine({
        start: { x: 20, y: 34 },
        end: { x: width - 20, y: 34 },
        thickness: 0.75,
        color: rgb(0.65, 0.68, 0.72)
      });

      const footerLine1 =
        'SELFCARE DIAGNOSTICS - Masjid Street, 4th Main Road, Mahatma Gandhi Nagar, Vettuvankeni, ECR, Chennai - 600115';
      const footerLine2 =
        `Phone: +91 7010174890 | Web: selfcarediagnostics.in | GSTIN: Verified | Thank you for choosing Selfcare Diagnostics! (Page ${i + 1} of ${totalPages})`;

      page.drawText(footerLine1, {
        x: 20,
        y: 22,
        size: 7.2,
        font: fontBold,
        color: rgb(0.1, 0.12, 0.16)
      });

      page.drawText(footerLine2, {
        x: 20,
        y: 11,
        size: 6.8,
        font: fontRegular,
        color: rgb(0.25, 0.28, 0.34)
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
