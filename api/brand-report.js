import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '25mb'
    }
  },
  maxDuration: 60
};

function stripBase64Prefix(value = '') {
  return String(value).replace(/^data:[^;]+;base64,/, '').trim();
}

async function embedLogoSafe(pdfDoc, base64, mime = 'image/png') {
  if (!base64 || typeof base64 !== 'string') return null;
  const clean = stripBase64Prefix(base64);
  if (!clean) return null;

  const bytes = Buffer.from(clean, 'base64');
  if (!bytes || bytes.length === 0) return null;

  const mimeLower = String(mime || '').toLowerCase();
  const preferJpg = mimeLower.includes('jpeg') || mimeLower.includes('jpg');

  try {
    return preferJpg ? await pdfDoc.embedJpg(bytes) : await pdfDoc.embedPng(bytes);
  } catch (_) {
    try {
      return preferJpg ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);
    } catch (__) {
      return null;
    }
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const {
      pdfBase64,
      cornerLogoBase64,
      cornerLogoMime = 'image/png',
      withBranding = true
    } = req.body || {};

    if (!pdfBase64 || typeof pdfBase64 !== 'string') {
      return res.status(400).json({ error: 'pdfBase64 is required' });
    }

    const cleanPdfBase64 = stripBase64Prefix(pdfBase64);
    const pdfBytes = Buffer.from(cleanPdfBase64, 'base64');
    if (!pdfBytes || pdfBytes.length === 0) {
      return res.status(400).json({ error: 'Invalid or empty PDF buffer' });
    }

    let pdfDoc;
    try {
      pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    } catch (loadErr) {
      return res.status(422).json({
        error:
          'Unable to load encrypted/protected PDF: ' +
          (loadErr && loadErr.message ? loadErr.message : 'Encrypted PDF')
      });
    }

    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

    const isBranded = Boolean(withBranding);
    const cornerImg = isBranded
      ? await embedLogoSafe(pdfDoc, cornerLogoBase64, cornerLogoMime)
      : null;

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

      // 1. Always mask tie-up lab top header
      page.drawRectangle({
        x: 0,
        y: height - 72,
        width: width,
        height: 72,
        color: white
      });

      // 2. Always mask tie-up lab bottom footer
      const footerH = 44;
      page.drawRectangle({
        x: 0,
        y: 0,
        width: width,
        height: footerH,
        color: white
      });

      // 3. Add Selfcare logo & footer ONLY when withBranding === true
      if (isBranded) {
        if (cornerImg && cornerImg.width > 0 && cornerImg.height > 0) {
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
          end: { x: 155, y: footerH },
          thickness: 2,
          color: navy
        });

        page.drawText('SELFCARE DIAGNOSTICS', {
          x: 22,
          y: 30,
          size: 8.2,
          font: fontBold,
          color: navy
        });

        const thanksText = 'Thank you for choosing Selfcare Diagnostics!';
        const thanksW = fontRegular.widthOfTextAtSize(thanksText, 6.8);
        page.drawText(thanksText, {
          x: width - 22 - thanksW,
          y: 30,
          size: 6.8,
          font: fontRegular,
          color: teal
        });

        page.drawText(
          'Masjid Street, 4th Main Road, Mahatma Gandhi Nagar, Vettuvankeni, ECR, Chennai - 600115',
          {
            x: 22,
            y: 18.5,
            size: 6.5,
            font: fontRegular,
            color: slate
          }
        );

        page.drawText(
          'Phone: +91 7010174890  |  Web: selfcarediagnostics.in  |  GSTIN: Verified',
          {
            x: 22,
            y: 7.5,
            size: 6.5,
            font: fontBold,
            color: navy
          }
        );
      }
    }

    let outBytes;
    try {
      outBytes = await pdfDoc.save();
    } catch (saveErr) {
      return res.status(422).json({
        error:
          'Unable to save PDF (possibly encrypted/restricted): ' +
          (saveErr && saveErr.message ? saveErr.message : 'Save failed')
      });
    }

    return res.status(200).json({
      success: true,
      pageCount: totalPages,
      logoApplied: Boolean(cornerImg),
      brandedPdfBase64: Buffer.from(outBytes).toString('base64')
    });
  } catch (err) {
    return res.status(500).json({ error: err && err.message ? err.message : 'Branding failed' });
  }
}
