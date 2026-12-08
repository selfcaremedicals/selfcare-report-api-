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

    const pdfBytes = Buffer.from(pdfBase64, 'base64');
    const pdfDoc = await PDFDocument.load(pdfBytes);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

    let cornerImg = null;
    if (cornerLogoBase64) {
      const cBytes = Buffer.from(cornerLogoBase64, 'base64');
      try {
        cornerImg =
          cornerLogoMime.includes('jpeg') || cornerLogoMime.includes('jpg')
            ? await pdfDoc.embedJpg(cBytes)
            : await pdfDoc.embedPng(cBytes);
      } catch (_) {
        cornerImg = null;
      }
    }

    let watermarkImg = null;
    if (watermarkBase64) {
      const wBytes = Buffer.from(watermarkBase64, 'base64');
      try {
        watermarkImg =
          watermarkMime.includes('jpeg') || watermarkMime.includes('jpg')
            ? await pdfDoc.embedJpg(wBytes)
            : await pdfDoc.embedPng(wBytes);
      } catch (_) {
        watermarkImg = null;
      }
    }

    const navy = rgb(0.07, 0.16, 0.32);
    const teal = rgb(0.05, 0.48, 0.52);
    const slate = rgb(0.32, 0.36, 0.44);
    const lightTint = rgb(0.97, 0.985, 0.995);
    const white = rgb(1, 1, 1);

    const pages = pdfDoc.getPages();
    const totalPages = pages.length;

    for (let i = 0; i < totalPages; i++) {
      const page = pages[i];
      const { width, height } = page.getSize();

      // 1. Clean top header strip + compact Selfcare corner logo
      page.drawRectangle({
        x: 0,
        y: height - 72,
        width: width,
        height: 72,
        color: white
      });

      if (cornerImg) {
        const maxW = 115;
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

      // 2. Subtle center watermark
      if (watermarkImg) {
        const targetW = width * 0.46;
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

      // 3. Clean two-line Selfcare footer
      const footerH = 40;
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

      page.drawLine({
        start: { x: 20, y: footerH },
        end: { x: width - 20, y: footerH },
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

      page.drawText(
        'Masjid St, 4th Main Rd, MG Nagar, Vettuvankeni, ECR, Chennai - 600115',
        {
          x: 22,
          y: 10,
          size: 6.8,
          font: fontRegular,
          color: slate
        }
      );

      const rightTop = 'Helpline: +91 7010174890';
      const rightTopW = fontBold.widthOfTextAtSize(rightTop, 7.4);
      page.drawText(rightTop, {
        x: width - 22 - rightTopW,
        y: 24,
        size: 7.4,
        font: fontBold,
        color: teal
      });

      const rightBot = 'selfcarediagnostics.in';
      const rightBotW = fontRegular.widthOfTextAtSize(rightBot, 7);
      page.drawText(rightBot, {
        x: width - 22 - rightBotW,
        y: 10,
        size: 7,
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
