import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';

const PAGE_WIDTH = 595.28; // A4 width in pt
const PAGE_HEIGHT = 841.89; // A4 height in pt
const MARGIN_LEFT = 62;
const MARGIN_RIGHT = 52;
const MARGIN_TOP = 54;
const MARGIN_BOTTOM = 54;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_LEFT - MARGIN_RIGHT;

export interface ProcedureDocStepRow {
  step_no: number;
  instruction: string;
  requires_evidence: boolean;
}

export interface ProcedureDocTestPointRow {
  point_no: number;
  nominal_value: string | number;
  tolerance: string | number | null;
  max_uncertainty: string | number | null;
}

export interface ProcedureDocParameterRow {
  id: number;
  name: string;
  unit: string;
  repeat_count: number;
  calculation_method: string;
  test_points: ProcedureDocTestPointRow[];
}

export interface OfficialProcedureDocInput {
  id: number;
  version: string;
  status: string;
  effective_from: string | null;
  service_name: string;
  service_field: string;
  service_kind: string;
  standard_code: string;
  environment_requirement: Record<string, any> | null;
  required_equipment: Record<string, any> | string[] | null;
  steps: ProcedureDocStepRow[];
  parameters: ProcedureDocParameterRow[];
}

export interface OfficialMasterStandardCertInput {
  id: number;
  name: string;
  serial_number: string;
  accuracy_class: string | null;
  calibration_expiry: string;
  status: string;
}

interface FontSet {
  regular: string;
  bold: string;
  italic: string;
  boldItalic: string;
}

const resolveVietnameseFonts = (): FontSet => {
  const firstExisting = (paths: Array<string | undefined>): string =>
    paths.find((p): p is string => Boolean(p && fs.existsSync(p))) || 'Helvetica';

  const notoFallback = firstExisting([
    process.env.PDF_FONT_PATH,
    path.resolve(process.cwd(), 'src', 'assets', 'fonts', 'NotoSans-Regular.ttf'),
    path.resolve(process.cwd(), 'dist', 'assets', 'fonts', 'NotoSans-Regular.ttf'),
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  ]);

  const regular = firstExisting([
    'C:\\Windows\\Fonts\\times.ttf',
    'C:\\Windows\\Fonts\\arial.ttf',
    notoFallback,
  ]);
  const bold = firstExisting([
    'C:\\Windows\\Fonts\\timesbd.ttf',
    'C:\\Windows\\Fonts\\arialbd.ttf',
    regular,
  ]);
  const italic = firstExisting([
    'C:\\Windows\\Fonts\\timesi.ttf',
    'C:\\Windows\\Fonts\\ariali.ttf',
    regular,
  ]);
  const boldItalic = firstExisting([
    'C:\\Windows\\Fonts\\timesbi.ttf',
    'C:\\Windows\\Fonts\\arialbi.ttf',
    bold,
  ]);

  return { regular, bold, italic, boldItalic };
};

const registerFonts = (doc: PDFKit.PDFDocument) => {
  const f = resolveVietnameseFonts();
  if (f.regular === 'Helvetica') {
    return {
      regular: 'Helvetica',
      bold: 'Helvetica-Bold',
      italic: 'Helvetica-Oblique',
      boldItalic: 'Helvetica-BoldOblique',
    };
  }
  doc.registerFont('VN-Regular', f.regular);
  doc.registerFont('VN-Bold', f.bold);
  doc.registerFont('VN-Italic', f.italic);
  doc.registerFont('VN-BoldItalic', f.boldItalic);
  return {
    regular: 'VN-Regular',
    bold: 'VN-Bold',
    italic: 'VN-Italic',
    boldItalic: 'VN-BoldItalic',
  };
};

const FIELD_COMMITTEE: Record<string, { tc: string; fieldVi: string; fieldEn: string }> = {
  DIEN: {
    tc: 'TC 4 "Phương tiện đo điện – điện từ"',
    fieldVi: 'Điện – Điện từ',
    fieldEn: 'Electrical and Electromagnetic Measuring Instruments',
  },
  KHOILUONG: {
    tc: 'TC 1 "Phương tiện đo khối lượng"',
    fieldVi: 'Khối lượng – Lực',
    fieldEn: 'Mass and Force Measuring Instruments',
  },
  DODAI: {
    tc: 'TC 7 "Phương tiện đo độ dài và các đại lượng liên quan"',
    fieldVi: 'Độ dài – Hình học',
    fieldEn: 'Dimensional and Length Measuring Instruments',
  },
  APSUAT: {
    tc: 'TC 3 "Phương tiện đo áp suất – lưu lượng"',
    fieldVi: 'Áp suất – Cơ học',
    fieldEn: 'Pressure and Mechanical Measuring Instruments',
  },
  NHIET: {
    tc: 'TC 5 "Phương tiện đo nhiệt độ – độ ẩm"',
    fieldVi: 'Nhiệt độ – Độ ẩm',
    fieldEn: 'Temperature and Humidity Measuring Instruments',
  },
};

const stripActionPrefix = (serviceName: string): string =>
  serviceName
    .replace(/^(Hiệu chuẩn|Kiểm định|Thử nghiệm|Đo kiểm)\s+/i, '')
    .trim();

const formatStandardCodeSpaced = (raw: string): string => {
  // "ĐLVN 272:2014" -> "ĐLVN 272 : 2014" (đúng kiểu in ĐLVN quốc gia)
  return raw.replace(/\s*:\s*/g, ' : ').trim();
};

const extractYear = (code: string, effectiveFrom?: string | null): string => {
  const m = /(19\d{2}|20\d{2})/.exec(code);
  if (m) return m[1];
  if (effectiveFrom) {
    const d = new Date(effectiveFrom);
    if (!Number.isNaN(d.getTime())) return String(d.getFullYear());
  }
  return '2025';
};

const formatDateVi = (val?: string | Date | null): string => {
  if (!val) return '01/01/2026';
  const d = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
};

const parseEnvConditions = (
  env: Record<string, any> | null,
): { tempText: string; humText: string; warmupText: string | null; extraNote: string | null } => {
  let tempText = '(23 ± 2) °C';
  let humText = '(30 ÷ 70) %RH';
  let warmupText: string | null = null;
  let extraNote: string | null = null;

  if (env && typeof env === 'object') {
    if (env.temperature) {
      tempText = String(env.temperature);
    } else if (env.temperature_c) {
      const tc = env.temperature_c;
      if (tc.min !== undefined && tc.max !== undefined) {
        tempText = `(${tc.min} ÷ ${tc.max}) °C`;
      } else {
        tempText = `(${tc.target ?? 23} ± ${tc.tolerance ?? 2}) °C`;
      }
    }

    if (env.humidity) {
      humText = String(env.humidity);
    } else if (env.humidity_percent) {
      const rh = env.humidity_percent;
      humText = `(${rh.min ?? 30} ÷ ${rh.max ?? 70}) %RH`;
    }

    if (env.warmup_minutes) {
      warmupText = `${env.warmup_minutes} phút`;
    }
    if (env.notes) {
      extraNote = String(env.notes);
    }
  }

  return { tempText, humText, warmupText, extraNote };
};

const extractEquipmentItems = (reqEquip: Record<string, any> | string[] | null): string[] => {
  if (!reqEquip) return [];
  if (Array.isArray(reqEquip)) {
    return reqEquip.map((s) => String(s).trim()).filter(Boolean);
  }
  if (typeof reqEquip === 'object') {
    if (typeof reqEquip.description === 'string' && reqEquip.description.trim()) {
      return reqEquip.description
        .split(/[;,\n]/)
        .map((s: string) => s.trim())
        .filter(Boolean);
    }
    if (Array.isArray(reqEquip.items)) {
      return reqEquip.items.map((s: unknown) => String(s).trim()).filter(Boolean);
    }
  }
  return [];
};

/**
 * Vẽ chữ chạy theo vòng cung tròn (dùng cho con dấu đỏ cơ quan Đo lường)
 */
const drawCircularText = (
  doc: PDFKit.PDFDocument,
  text: string,
  cx: number,
  cy: number,
  radius: number,
  startAngleDeg: number,
  endAngleDeg: number,
  isBottom: boolean,
  fontName: string,
  fontSize: number,
  color: string,
) => {
  const chars = Array.from(text);
  if (chars.length === 0) return;

  const startRad = (startAngleDeg * Math.PI) / 180;
  const endRad = (endAngleDeg * Math.PI) / 180;
  const step = chars.length > 1 ? (endRad - startRad) / (chars.length - 1) : 0;

  doc.save();
  doc.font(fontName).fontSize(fontSize).fillColor(color);

  chars.forEach((ch, idx) => {
    const angle = startRad + step * idx;
    const x = cx + radius * Math.cos(angle);
    const y = cy + radius * Math.sin(angle);

    doc.save();
    doc.translate(x, y);
    const rotDeg = (angle * 180) / Math.PI + (isBottom ? -90 : 90);
    doc.rotate(rotDeg);
    const charW = doc.widthOfString(ch);
    doc.text(ch, -charW / 2, -fontSize * 0.45, { lineBreak: false });
    doc.restore();
  });

  doc.restore();
};

const drawFivePointStar = (
  doc: PDFKit.PDFDocument,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  color: string,
) => {
  doc.save();
  doc.fillColor(color);
  const points: Array<[number, number]> = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (-90 + i * 36) * (Math.PI / 180);
    points.push([cx + r * Math.cos(angle), cy + r * Math.sin(angle)]);
  }
  doc.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    doc.lineTo(points[i][0], points[i][1]);
  }
  doc.closePath().fill();
  doc.restore();
};

const drawOfficialRedCircularStamp = (
  doc: PDFKit.PDFDocument,
  cx: number,
  cy: number,
  outerRadius: number,
  topArcText: string,
  bottomArcText: string,
  centerTopText: string,
  centerBottomText: string,
  boldFont: string,
  opacity = 0.88,
) => {
  const red = '#C81E1E';
  doc.save();
  doc.fillOpacity(opacity).strokeOpacity(opacity);

  doc.lineWidth(2.1).strokeColor(red).circle(cx, cy, outerRadius).stroke();
  doc.lineWidth(0.7).strokeColor(red).circle(cx, cy, outerRadius - 3.2).stroke();
  doc.lineWidth(0.95).strokeColor(red).circle(cx, cy, outerRadius - 17.5).stroke();

  drawCircularText(
    doc,
    topArcText,
    cx,
    cy,
    outerRadius - 10,
    -172,
    -8,
    false,
    boldFont,
    5.4,
    red,
  );
  drawCircularText(
    doc,
    bottomArcText,
    cx,
    cy,
    outerRadius - 10,
    144,
    36,
    true,
    boldFont,
    5.6,
    red,
  );

  drawFivePointStar(doc, cx - (outerRadius - 10), cy + 2.5, 2.4, 1.0, red);
  drawFivePointStar(doc, cx + (outerRadius - 10), cy + 2.5, 2.4, 1.0, red);
  drawFivePointStar(doc, cx, cy - 11.5, 7.2, 3.0, red);

  doc
    .font(boldFont)
    .fontSize(7.1)
    .fillColor(red)
    .text(centerTopText, cx - 32, cy + 1, { width: 64, align: 'center', lineBreak: false });

  doc
    .font(boldFont)
    .fontSize(6.0)
    .fillColor(red)
    .text(centerBottomText, cx - 32, cy + 10.5, { width: 64, align: 'center', lineBreak: false });

  doc.restore();
};

/**
 * Vẽ con dấu giáp lai đỏ ở mép phải trang lẻ (y hệt văn bản ĐLVN thật đóng dấu giáp lai!)
 */
const drawEdgeGiapLaiStamp = (
  doc: PDFKit.PDFDocument,
  cy: number,
  boldFont: string,
) => {
  doc.save();
  // Clip đúng trong khổ trang A4 để chỉ lộ 1 phần con dấu giáp lai bên mép phải
  doc.rect(0, 0, PAGE_WIDTH, PAGE_HEIGHT).clip();
  drawOfficialRedCircularStamp(
    doc,
    PAGE_WIDTH + 16,
    cy,
    46,
    'ỦY BAN TCĐLCL QUỐC GIA',
    'CỤC ĐO LƯỜNG',
    'GIÁP LAI',
    'ĐLVN',
    boldFont,
    0.72,
  );
  doc.restore();
};

const drawHandwrittenSignature = (doc: PDFKit.PDFDocument, x: number, y: number) => {
  doc.save();
  doc
    .strokeColor('#1E40AF')
    .lineWidth(1.4)
    .lineCap('round')
    .lineJoin('round')
    .moveTo(x - 26, y + 6)
    .bezierCurveTo(x - 14, y - 13, x - 5, y + 11, x + 5, y - 5)
    .bezierCurveTo(x + 13, y - 17, x + 21, y + 9, x + 32, y - 2)
    .bezierCurveTo(x + 39, y - 7, x + 46, y + 4, x + 54, y - 3)
    .stroke();
  doc
    .strokeColor('#1E40AF')
    .lineWidth(0.85)
    .moveTo(x - 20, y + 10.5)
    .bezierCurveTo(x, y + 7, x + 25, y + 6, x + 50, y + 8.5)
    .stroke();
  doc.restore();
};

const drawRedBoxStamp = (
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  title: string,
  subtitleLine1: string,
  subtitleLine2: string,
  boldFont: string,
  regularFont: string,
) => {
  const red = '#B91C1C';
  const boxW = 142;
  const boxH = 42;
  doc.save();
  doc.rotate(-5, { origin: [x + boxW / 2, y + boxH / 2] });
  doc.lineWidth(1.6).strokeColor(red).roundedRect(x, y, boxW, boxH, 4).stroke();
  doc.lineWidth(0.6).strokeColor(red).roundedRect(x + 2.5, y + 2.5, boxW - 5, boxH - 5, 2.5).stroke();
  doc
    .font(boldFont)
    .fontSize(8.2)
    .fillColor(red)
    .text(title, x + 5, y + 6.5, { width: boxW - 10, align: 'center', lineBreak: false });
  doc
    .font(boldFont)
    .fontSize(6.5)
    .fillColor(red)
    .text(subtitleLine1, x + 5, y + 18.5, { width: boxW - 10, align: 'center', lineBreak: false });
  doc
    .font(regularFont)
    .fontSize(6.3)
    .fillColor(red)
    .text(subtitleLine2, x + 5, y + 28.5, { width: boxW - 10, align: 'center', lineBreak: false });
  doc.restore();
};

/**
 * Vẽ bảng đen trắng chuẩn văn bản ĐLVN Quốc gia (đường kẻ mảnh đen #111827, không nền màu lòe loẹt)
 */
const drawStandardTable = (
  doc: PDFKit.PDFDocument,
  headers: Array<{ label: string; width: number; align?: 'left' | 'center' | 'right' }>,
  rows: Array<Array<{ text: string; bold?: boolean; italic?: boolean; align?: 'left' | 'center' | 'right' }>>,
  fonts: { regular: string; bold: string; italic: string; boldItalic: string },
  caption?: string,
) => {
  const ensureTableSpace = (h: number) => {
    if (doc.y + h > PAGE_HEIGHT - MARGIN_BOTTOM - 16) {
      doc.addPage();
      doc.y = MARGIN_TOP + 24;
    }
  };

  if (caption) {
    ensureTableSpace(46);
    doc
      .font(fonts.italic)
      .fontSize(10.5)
      .fillColor('#111827')
      .text(caption, MARGIN_LEFT, doc.y, { width: CONTENT_WIDTH, align: 'right' });
    doc.moveDown(0.25);
  }

  const drawHeaderRow = (): number => {
    doc.font(fonts.bold).fontSize(9.8);
    let maxH = 22;
    headers.forEach((h) => {
      const th = doc.heightOfString(h.label, { width: h.width - 10, lineGap: 1.5 });
      if (th + 10 > maxH) maxH = th + 10;
    });
    ensureTableSpace(maxH + 22);
    const y = doc.y;
    let x = MARGIN_LEFT;
    headers.forEach((h) => {
      doc
        .save()
        .lineWidth(0.7)
        .strokeColor('#111827')
        .rect(x, y, h.width, maxH)
        .stroke()
        .restore();
      const th = doc.heightOfString(h.label, { width: h.width - 10, lineGap: 1.5 });
      doc
        .font(fonts.bold)
        .fontSize(9.8)
        .fillColor('#111827')
        .text(h.label, x + 5, y + (maxH - th) / 2, {
          width: h.width - 10,
          align: h.align || 'center',
          lineGap: 1.5,
        });
      x += h.width;
    });
    return y + maxH;
  };

  let curY = drawHeaderRow();

  rows.forEach((row) => {
    let rowH = 20;
    row.forEach((cell, cIdx) => {
      const colW = headers[cIdx]?.width || 80;
      doc.font(cell.bold ? fonts.bold : cell.italic ? fonts.italic : fonts.regular).fontSize(9.8);
      const th = doc.heightOfString(cell.text, { width: colW - 10, lineGap: 2 });
      if (th + 10 > rowH) rowH = th + 10;
    });

    if (curY + rowH > PAGE_HEIGHT - MARGIN_BOTTOM - 14) {
      doc.addPage();
      doc.y = MARGIN_TOP + 24;
      curY = drawHeaderRow();
    }

    let x = MARGIN_LEFT;
    row.forEach((cell, cIdx) => {
      const colW = headers[cIdx]?.width || 80;
      const align = cell.align || headers[cIdx]?.align || 'left';
      doc
        .save()
        .lineWidth(0.6)
        .strokeColor('#111827')
        .rect(x, curY, colW, rowH)
        .stroke()
        .restore();

      const cellFont = cell.bold ? fonts.bold : cell.italic ? fonts.italic : fonts.regular;
      doc.font(cellFont).fontSize(9.8).fillColor('#111827');
      const th = doc.heightOfString(cell.text, { width: colW - 10, lineGap: 2 });
      const textY = align === 'center' ? curY + (rowH - th) / 2 : curY + 5;
      doc.text(cell.text, x + 5, textY, {
        width: colW - 10,
        align,
        lineGap: 2,
      });
      x += colW;
    });
    curY += rowH;
  });

  doc.y = curY + 10;
};

/**
 * Sinh Văn bản Kỹ thuật Đo lường Việt Nam (ĐLVN) CHUẨN QUỐC GIA 100% theo thể thức bản gốc:
 * - Trang 1: Bìa ĐLVN chính thống (logo chữ ĐLVN có 2 gạch ngang, băng xám trên & dưới, tên VN + EN, HÀ NỘI - NĂM, dấu giáp lai đỏ mép phải)
 * - Trang 2: Lời nói đầu (Ban kỹ thuật TC, Viện Đo lường VN đề nghị, Ủy ban TCĐLCL Quốc gia ban hành)
 * - Trang 3..N: Đầy đủ 9 mục ĐLVN chuẩn (1 Phạm vi → 2 Giải thích từ ngữ → 3 Bảng 1 Phép HC → 4 Bảng 2 Phương tiện HC → 5 Điều kiện HC → 6 Chuẩn bị → 7 Tiến hành & Bảng 3 Điểm đo/Sai số → 8 Đánh giá ĐKĐBĐ + Bảng 4 → 9 Xử lý chung)
 * - Trang cuối: Phụ lục 1 – BIÊN BẢN HIỆU CHUẨN + dấu giáp lai đỏ ở mép phải các trang lẻ!
 */
export const generateOfficialProcedurePdf = async (
  data: OfficialProcedureDocInput,
  outputPath: string,
): Promise<{ filePath: string; sha256: string; bytes: number }> => {
  await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });

  const doc = new PDFDocument({
    size: 'A4',
    margins: {
      top: MARGIN_TOP,
      bottom: MARGIN_BOTTOM,
      left: MARGIN_LEFT,
      right: MARGIN_RIGHT,
    },
    bufferPages: true,
    info: {
      Title: `${data.standard_code} - ${data.service_name}`,
      Author: 'Ủy ban Tiêu chuẩn Đo lường Chất lượng Quốc gia - Viện Đo lường Việt Nam',
      Subject: `Văn bản kỹ thuật đo lường Việt Nam ${data.standard_code}`,
    },
  });

  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));

  const fonts = registerFonts(doc);
  const rawCode = data.standard_code || `ĐLVN ${String(data.id).padStart(3, '0')}:2025`;
  const spacedCode = formatStandardCodeSpaced(rawCode);
  const year = extractYear(rawCode, data.effective_from);
  const isVerification = data.service_kind === 'Verification';
  const actionVi = isVerification ? 'kiểm định' : 'hiệu chuẩn';
  const actionViUpper = isVerification ? 'KIỂM ĐỊNH' : 'HIỆU CHUẨN';
  const actionEn = isVerification ? 'Verification procedure' : 'Calibration procedure';
  const subjectName = stripActionPrefix(data.service_name);
  const fieldMeta = FIELD_COMMITTEE[data.service_field] || {
    tc: 'TC 0 "Phương tiện đo lường chung"',
    fieldVi: data.service_field || 'Đo lường',
    fieldEn: 'Measuring Instruments',
  };
  const envInfo = parseEnvConditions(data.environment_requirement);
  const equipItems = extractEquipmentItems(data.required_equipment);

  // ═══════════════════════════════════════════════════════════════════════
  // TRANG 1: BÌA VĂN BẢN KỸ THUẬT ĐO LƯỜNG VIỆT NAM (CHUẨN BẢN GỐC ĐLVN)
  // ═══════════════════════════════════════════════════════════════════════
  // Logo chữ ĐLVN có 2 vạch ngang đậm trên/dưới
  const dlvnX = 104;
  const dlvnY = 92;
  doc
    .save()
    .lineWidth(1.8)
    .strokeColor('#4B5563')
    .moveTo(dlvnX, dlvnY - 5)
    .lineTo(dlvnX + 54, dlvnY - 5)
    .stroke()
    .moveTo(dlvnX, dlvnY + 18)
    .lineTo(dlvnX + 54, dlvnY + 18)
    .stroke()
    .restore();
  doc
    .font(fonts.bold)
    .fontSize(15)
    .fillColor('#4B5563')
    .text('ĐLVN', dlvnX, dlvnY - 1, { width: 54, align: 'center', lineBreak: false });

  doc
    .font(fonts.bold)
    .fontSize(12.5)
    .fillColor('#374151')
    .text('VĂN BẢN KỸ THUẬT ĐO LƯỜNG VIỆT NAM', dlvnX + 74, dlvnY + 1, {
      width: PAGE_WIDTH - dlvnX - 110,
      lineBreak: false,
    });

  // Băng xám ngang phía trên (đặc trưng 100% sách ĐLVN Việt Nam)
  doc
    .save()
    .fillColor('#9CA3AF')
    .rect(36, 128, PAGE_WIDTH - 72, 24)
    .fill()
    .restore();

  // Mã số ĐLVN căn giữa
  doc
    .font(fonts.bold)
    .fontSize(15)
    .fillColor('#374151')
    .text(spacedCode, MARGIN_LEFT, 212, { width: CONTENT_WIDTH, align: 'center' });

  // Tên quy trình tiếng Việt + tiếng Anh ở giữa trang bìa
  doc
    .font(fonts.bold)
    .fontSize(15.5)
    .fillColor('#1F2937')
    .text(
      `${subjectName.toUpperCase()} - QUY TRÌNH ${actionViUpper}`,
      MARGIN_LEFT - 10,
      415,
      { width: CONTENT_WIDTH + 20, align: 'center', lineGap: 4 },
    );

  doc
    .font(fonts.italic)
    .fontSize(13)
    .fillColor('#374151')
    .text(
      `${fieldMeta.fieldEn} - ${actionEn}`,
      MARGIN_LEFT - 10,
      doc.y + 12,
      { width: CONTENT_WIDTH + 20, align: 'center', lineGap: 3 },
    );

  // HÀ NỘI - NĂM & Băng xám lớn đáy trang bìa
  doc
    .font(fonts.bold)
    .fontSize(12.5)
    .fillColor('#374151')
    .text(`HÀ NỘI - ${year}`, MARGIN_LEFT, PAGE_HEIGHT - 134, {
      width: CONTENT_WIDTH,
      align: 'center',
      lineBreak: false,
    });

  doc
    .save()
    .fillColor('#9CA3AF')
    .rect(36, PAGE_HEIGHT - 102, PAGE_WIDTH - 72, 74)
    .fill()
    .restore();

  // ═══════════════════════════════════════════════════════════════════════
  // TRANG 2: LỜI NÓI ĐẦU (CHUẨN BẢN GỐC ĐLVN)
  // ═══════════════════════════════════════════════════════════════════════
  doc.addPage();
  doc
    .font(fonts.bold)
    .fontSize(11.5)
    .fillColor('#111827')
    .text('Lời nói đầu:', MARGIN_LEFT + 18, 350);

  doc
    .font(fonts.regular)
    .fontSize(11.2)
    .fillColor('#111827')
    .text(
      `${spacedCode} do Ban kỹ thuật đo lường ${fieldMeta.tc} biên soạn, Viện Đo lường Việt Nam đề nghị, Ủy ban Tiêu chuẩn Đo lường Chất lượng Quốc gia ban hành.`,
      MARGIN_LEFT + 18,
      374,
      { width: CONTENT_WIDTH - 36, align: 'justify', lineGap: 4 },
    );

  doc
    .font(fonts.italic)
    .fontSize(10.2)
    .fillColor('#374151')
    .text(
      `Phiên bản triển khai kiểm soát nội bộ tại Phòng Hiệu chuẩn ISOCAL theo tiêu chuẩn ISO/IEC 17025:2017 (${data.version}, hiệu lực áp dụng từ ${formatDateVi(data.effective_from)}).`,
      MARGIN_LEFT + 18,
      doc.y + 18,
      { width: CONTENT_WIDTH - 36, align: 'justify', lineGap: 3.5 },
    );

  // ═══════════════════════════════════════════════════════════════════════
  // TRANG 3+: NỘI DUNG KỸ THUẬT ĐẦY ĐỦ 9 MỤC CHUẨN ĐLVN
  // ═══════════════════════════════════════════════════════════════════════
  doc.addPage();

  // Header khung 2 gạch trang đầu nội dung (y hệt trang 3 ĐLVN 398:2025)
  const h3Y = MARGIN_TOP;
  doc
    .save()
    .lineWidth(0.75)
    .strokeColor('#374151')
    .moveTo(MARGIN_LEFT, h3Y)
    .lineTo(PAGE_WIDTH - MARGIN_RIGHT, h3Y)
    .stroke()
    .moveTo(MARGIN_LEFT, h3Y + 24)
    .lineTo(PAGE_WIDTH - MARGIN_RIGHT, h3Y + 24)
    .stroke()
    .restore();

  doc
    .font(fonts.bold)
    .fontSize(11)
    .fillColor('#374151')
    .text('VĂN BẢN KỸ THUẬT ĐO LƯỜNG VIỆT NAM', MARGIN_LEFT, h3Y + 6, {
      width: CONTENT_WIDTH * 0.68,
      lineBreak: false,
    });
  doc
    .font(fonts.bold)
    .fontSize(11)
    .fillColor('#374151')
    .text(spacedCode, MARGIN_LEFT + CONTENT_WIDTH * 0.68, h3Y + 6, {
      width: CONTENT_WIDTH * 0.32,
      align: 'right',
      lineBreak: false,
    });

  // Tiêu đề quy trình trang 3
  doc
    .font(fonts.bold)
    .fontSize(13.5)
    .fillColor('#111827')
    .text(`${subjectName} - Quy trình ${actionVi}`, MARGIN_LEFT, h3Y + 34, {
      width: CONTENT_WIDTH,
    });
  doc
    .font(fonts.italic)
    .fontSize(11.5)
    .fillColor('#374151')
    .text(`${fieldMeta.fieldEn} - ${actionEn}`, MARGIN_LEFT, doc.y + 3, {
      width: CONTENT_WIDTH,
    });

  doc.moveDown(1.1);

  const ensureBodySpace = (needed: number) => {
    if (doc.y + needed > PAGE_HEIGHT - MARGIN_BOTTOM - 14) {
      doc.addPage();
      doc.y = MARGIN_TOP + 24;
    }
  };

  const sectionHeading = (title: string) => {
    ensureBodySpace(36);
    doc
      .font(fonts.bold)
      .fontSize(11.2)
      .fillColor('#111827')
      .text(title, MARGIN_LEFT, doc.y, { width: CONTENT_WIDTH });
    doc.moveDown(0.35);
  };

  const subHeading = (title: string) => {
    ensureBodySpace(28);
    doc
      .font(fonts.bold)
      .fontSize(10.6)
      .fillColor('#111827')
      .text(title, MARGIN_LEFT, doc.y, { width: CONTENT_WIDTH });
    doc.moveDown(0.25);
  };

  const bodyPara = (text: string) => {
    ensureBodySpace(24);
    doc
      .font(fonts.regular)
      .fontSize(10.5)
      .fillColor('#111827')
      .text(text, MARGIN_LEFT, doc.y, { width: CONTENT_WIDTH, align: 'justify', lineGap: 3 });
    doc.moveDown(0.35);
  };

  const bulletLine = (text: string, indent = 12) => {
    ensureBodySpace(20);
    doc
      .font(fonts.regular)
      .fontSize(10.5)
      .fillColor('#111827')
      .text(`-  ${text}`, MARGIN_LEFT + indent, doc.y, {
        width: CONTENT_WIDTH - indent,
        align: 'justify',
        lineGap: 2.8,
      });
    doc.moveDown(0.18);
  };

  // 1 Phạm vi áp dụng
  sectionHeading('1  Phạm vi áp dụng');
  bodyPara(
    `Văn bản kỹ thuật này quy định quy trình ${actionVi} ban đầu, ${actionVi} định kỳ và ${actionVi} sau sửa chữa đối với "${subjectName}" thuộc lĩnh vực ${fieldMeta.fieldVi}, được sử dụng làm căn cứ thẩm định năng lực kỹ thuật (ISO/IEC 17025:2017 Điều 7.1) và thực hiện đo kiểm tại phòng thí nghiệm hoặc tại hiện trường.`,
  );

  // 2 Giải thích từ ngữ
  sectionHeading('2  Giải thích từ ngữ');
  bodyPara('Trong văn bản kỹ thuật này, các từ ngữ dưới đây được hiểu như sau:');
  subHeading('2.1  Phương tiện đo cần hiệu chuẩn (UUT – Unit Under Test)');
  bodyPara(
    `Là "${subjectName}" của khách hàng gửi đến để đánh giá đặc trưng đo lường so với chuẩn đo lường liên kết chuẩn quốc gia.`,
  );
  subHeading('2.2  Chuẩn đối chứng (Master Standard)');
  bodyPara(
    'Là thiết bị chuẩn vật lý của phòng thí nghiệm có cấp chính xác cao hơn phương tiện đo cần kiểm tra, có số chế tạo (Serial Number) duy nhất và giấy chứng nhận hiệu chuẩn còn hiệu lực.',
  );

  // 3 Các phép hiệu chuẩn — Bảng 1
  sectionHeading(`3  Các phép ${actionVi}`);
  bodyPara(`Phải lần lượt tiến hành các phép ${actionVi} ghi trong Bảng 1.`);
  drawStandardTable(
    doc,
    [
      { label: 'TT', width: 42, align: 'center' },
      { label: `Tên phép ${actionVi}`, width: CONTENT_WIDTH - 42 - 150, align: 'center' },
      { label: 'Theo điều mục của quy trình', width: 150, align: 'center' },
    ],
    [
      [
        { text: '1', align: 'center' },
        { text: 'Kiểm tra bên ngoài' },
        { text: '7.1', align: 'center' },
      ],
      [
        { text: '2', align: 'center' },
        { text: 'Kiểm tra kỹ thuật' },
        { text: '7.2', align: 'center' },
      ],
      [
        { text: '3', align: 'center' },
        { text: 'Kiểm tra đo lường' },
        { text: '7.3', align: 'center' },
      ],
      [
        { text: '4', align: 'center' },
        { text: 'Đánh giá độ không đảm bảo đo' },
        { text: '8', align: 'center' },
      ],
    ],
    fonts,
    'Bảng 1',
  );

  // 4 Phương tiện hiệu chuẩn — Bảng 2
  sectionHeading(`4  Phương tiện ${actionVi}`);
  bodyPara(`Phải sử dụng các phương tiện ${actionVi} nêu trong Bảng 2.`);
  const b2Rows: Array<Array<{ text: string; bold?: boolean; align?: 'left' | 'center' | 'right' }>> = [
    [
      { text: '1', align: 'center', bold: true },
      { text: 'Chuẩn đo lường', bold: true },
      { text: '' },
      { text: '', align: 'center' },
    ],
  ];
  if (equipItems.length > 0) {
    equipItems.forEach((eq, idx) => {
      b2Rows.push([
        { text: `1.${idx + 1}`, align: 'center' },
        { text: eq },
        {
          text:
            '- Đạt cấp chính xác theo đặc trưng kỹ thuật công bố\n- Còn hiệu lực liên kết chuẩn quốc gia (VMI), trạng thái Active',
        },
        { text: '7.3', align: 'center' },
      ]);
    });
  } else {
    b2Rows.push([
      { text: '1.1', align: 'center' },
      { text: `Chuẩn đối chứng lĩnh vực ${fieldMeta.fieldVi}` },
      {
        text: '- Độ không đảm bảo đo mở rộng U ≤ 1/3 MPE của phương tiện đo\n- Còn hiệu lực giấy chứng nhận hiệu chuẩn',
      },
      { text: '7.3', align: 'center' },
    ]);
  }
  b2Rows.push(
    [
      { text: '2', align: 'center', bold: true },
      { text: 'Phương tiện đo khác', bold: true },
      { text: '' },
      { text: '', align: 'center' },
    ],
    [
      { text: '2.1', align: 'center' },
      { text: 'Thiết bị đo nhiệt độ, độ ẩm không khí' },
      { text: '- Phạm vi đo: (0 ÷ 100) °C; (10 ÷ 95) %RH\n- Giá trị độ chia: ≤ 0,1 °C; ≤ 1 %RH' },
      { text: '5, 7.3', align: 'center' },
    ],
    [
      { text: '3', align: 'center', bold: true },
      { text: 'Phương tiện phụ trợ', bold: true },
      { text: '' },
      { text: '', align: 'center' },
    ],
    [
      { text: '3.1', align: 'center' },
      { text: 'Dụng cụ vệ sinh & phụ kiện kết nối chuẩn' },
      { text: '- Dung dịch vệ sinh, khăn lau không xơ, cáp/đầu nối chuyên dụng' },
      { text: '6', align: 'center' },
    ],
  );

  drawStandardTable(
    doc,
    [
      { label: 'TT', width: 42, align: 'center' },
      { label: `Tên phương tiện ${actionVi}`, width: 155, align: 'center' },
      { label: 'Đặc trưng kỹ thuật đo lường cơ bản', width: CONTENT_WIDTH - 42 - 155 - 82, align: 'center' },
      { label: 'Áp dụng cho điều mục', width: 82, align: 'center' },
    ],
    b2Rows,
    fonts,
    'Bảng 2',
  );

  // 5 Điều kiện hiệu chuẩn
  sectionHeading(`5  Điều kiện ${actionVi}`);
  bodyPara(`Khi tiến hành ${actionVi}, phải đảm bảo các điều kiện môi trường sau đây:`);
  bulletLine(`Nhiệt độ: ${envInfo.tempText}`);
  bulletLine(`Độ ẩm tương đối: ${envInfo.humText}`);
  if (envInfo.warmupText) {
    bulletLine(`Thời gian ổn định nhiệt / sấy máy tối thiểu: ${envInfo.warmupText}`);
  }
  if (envInfo.extraNote) {
    bulletLine(`Yêu cầu môi trường khác: ${envInfo.extraNote}`);
  }
  doc.moveDown(0.35);

  // 6 Chuẩn bị hiệu chuẩn
  sectionHeading(`6  Chuẩn bị ${actionVi}`);
  subHeading('6.1  Chuẩn bị hệ thống chuẩn đo lường');
  bulletLine('Kiểm tra hạn hiệu lực giấy chứng nhận chuẩn đối chứng và tình trạng hoạt động của chuẩn.');
  bulletLine('Vệ sinh sạch sẽ thiết bị chuẩn, dây dẫn/gá lắp và khởi động nguồn ổn định trước khi đo.');
  subHeading('6.2  Chuẩn bị phương tiện đo cần hiệu chuẩn');
  bulletLine('Làm sạch bên ngoài thiết bị, kiểm tra phụ kiện kèm theo và ghi nhận mã số Serial.');
  bulletLine(
    `Đặt phương tiện đo trong môi trường phòng thí nghiệm tối thiểu ${envInfo.warmupText || '30 phút'} để đạt cân bằng nhiệt.`,
  );
  doc.moveDown(0.35);

  // 7 Tiến hành hiệu chuẩn
  sectionHeading(`7  Tiến hành ${actionVi}`);
  subHeading('7.1  Kiểm tra bên ngoài');
  bodyPara('Phải kiểm tra bên ngoài của phương tiện đo theo các yêu cầu sau đây:');
  bulletLine('Trên phương tiện đo phải ghi đầy đủ nhãn hiệu, kiểu (Model), số chế tạo (Serial), hãng sản xuất.');
  bulletLine('Vỏ máy, màn hình/vạch khắc hiển thị rõ nét, không nứt vỡ, không móp méo hay rỉ sét.');
  bulletLine('Nếu phát hiện khuyết tật ảnh hưởng kết quả đo, phải chụp ảnh minh chứng và lấy xác nhận đồng ý bằng văn bản của khách hàng trước khi tiếp tục.');

  subHeading('7.2  Kiểm tra kỹ thuật');
  bodyPara('Phải kiểm tra trạng thái làm việc và độ ổn định cơ bản của phương tiện đo:');
  bulletLine('Nguồn cấp ổn định, các phím chức năng/núm chỉnh hoặc cơ cấu truyền động hoạt động trơn tru.');
  bulletLine('Kiểm tra điểm "0" (Zero check) và độ nhạy chỉ thị ở các thang đo theo công bố của nhà sản xuất.');

  subHeading('7.3  Kiểm tra đo lường');
  if (data.steps.length > 0) {
    bodyPara(`Tiến hành thao tác đo lường lần lượt theo trình tự ${data.steps.length} bước kỹ thuật dưới đây:`);
    data.steps.forEach((step) => {
      bulletLine(
        `Bước ${step.step_no}: ${step.instruction}${step.requires_evidence ? ' (Yêu cầu chụp ảnh minh chứng tại bước này).' : ''}`,
      );
    });
    doc.moveDown(0.35);
  }

  // Bảng 3: Các điểm kiểm tra & sai số cho phép (lấy đúng từ DB!)
  if (data.parameters.length > 0) {
    bodyPara('Giá trị danh định tại các điểm kiểm tra, số lần đo lặp và sai số cho phép (MPE) được quy định trong Bảng 3:');
    const b3Rows: Array<Array<{ text: string; bold?: boolean; align?: 'left' | 'center' | 'right' }>> = [];
    data.parameters.forEach((param) => {
      const pts = Array.isArray(param.test_points) ? param.test_points : [];
      pts.forEach((pt, idx) => {
        b3Rows.push([
          { text: idx === 0 ? `${param.name} (${param.unit})` : '', bold: idx === 0 },
          { text: `Điểm #${pt.point_no}`, align: 'center' },
          { text: `${pt.nominal_value} ${param.unit}`, align: 'center' },
          {
            text:
              pt.tolerance !== null && pt.tolerance !== undefined
                ? `± ${pt.tolerance} ${param.unit}`
                : 'Theo NSX',
            align: 'center',
            bold: true,
          },
          {
            text:
              pt.max_uncertainty !== null && pt.max_uncertainty !== undefined
                ? `≤ ${pt.max_uncertainty} ${param.unit}`
                : '—',
            align: 'center',
          },
          { text: `${param.repeat_count}`, align: 'center' },
        ]);
      });
    });

    if (b3Rows.length > 0) {
      drawStandardTable(
        doc,
        [
          { label: 'Thông số đo', width: 145, align: 'center' },
          { label: 'Điểm đo', width: 52, align: 'center' },
          { label: 'Giá trị danh định', width: 88, align: 'center' },
          { label: 'Sai số cho phép', width: 82, align: 'center' },
          { label: 'Độ KĐBĐ tối đa', width: 76, align: 'center' },
          { label: 'Lặp', width: CONTENT_WIDTH - 145 - 52 - 88 - 82 - 76, align: 'center' },
        ],
        b3Rows,
        fonts,
        'Bảng 3',
      );
    }
  }

  // 8 Đánh giá độ không đảm bảo đo (chuẩn ĐLVN có công thức & Bảng 4)
  sectionHeading('8  Đánh giá độ không đảm bảo đo');
  subHeading('8.1  Mô hình toán học');
  bodyPara('Mô hình toán học dùng để đánh giá độ không đảm bảo đo (ĐKĐBĐ) của phép đo được biểu diễn theo công thức (1):');
  ensureBodySpace(24);
  doc
    .font(fonts.italic)
    .fontSize(11)
    .fillColor('#111827')
    .text('E  =  X_tb  −  X_c  +  δX_res  +  δX_mt', MARGIN_LEFT, doc.y, {
      width: CONTENT_WIDTH - 36,
      align: 'center',
    });
  doc
    .font(fonts.regular)
    .fontSize(10.2)
    .text('(1)', MARGIN_LEFT, doc.y - 13, { width: CONTENT_WIDTH, align: 'right' });
  doc.moveDown(0.35);
  bodyPara(
    'Trong đó: E là sai số cơ bản của phương tiện đo; X_tb là giá trị trung bình của n lần đo lặp; X_c là giá trị chuẩn từ chuẩn đối chứng; δX_res là số hiệu chính do độ phân giải; δX_mt là số hiệu chính do ảnh hưởng điều kiện môi trường.',
  );

  subHeading('8.2  Bảng thành phần độ không đảm bảo đo');
  drawStandardTable(
    doc,
    [
      { label: 'TT', width: 32, align: 'center' },
      { label: 'Nguồn độ không đảm bảo đo', width: 155, align: 'center' },
      { label: 'Ký hiệu', width: 56, align: 'center' },
      { label: 'Phân bố', width: 64, align: 'center' },
      { label: 'ĐKĐBĐ chuẩn (u_i)', width: 108, align: 'center' },
      { label: 'Hệ số |c_i|', width: CONTENT_WIDTH - 32 - 155 - 56 - 64 - 108, align: 'center' },
    ],
    [
      [
        { text: '1', align: 'center' },
        { text: 'Chuẩn đo lường đối chứng' },
        { text: 'u_s', align: 'center', italic: true },
        { text: 'Chuẩn', align: 'center' },
        { text: 'U_s / 2', align: 'center' },
        { text: '1', align: 'center' },
      ],
      [
        { text: '2', align: 'center' },
        { text: 'Độ lặp lại của phép đo (Loại A)' },
        { text: 'u_rep', align: 'center', italic: true },
        { text: 'Chuẩn', align: 'center' },
        { text: 's / √n', align: 'center' },
        { text: '1', align: 'center' },
      ],
      [
        { text: '3', align: 'center' },
        { text: 'Độ phân giải của phương tiện đo' },
        { text: 'u_res', align: 'center', italic: true },
        { text: 'Chữ nhật', align: 'center' },
        { text: 'd / (2√3)', align: 'center' },
        { text: '1', align: 'center' },
      ],
      [
        { text: '4', align: 'center' },
        { text: 'Ảnh hưởng điều kiện môi trường' },
        { text: 'u_mt', align: 'center', italic: true },
        { text: 'Chữ nhật', align: 'center' },
        { text: 'Δ_mt / √3', align: 'center' },
        { text: '1', align: 'center' },
      ],
    ],
    fonts,
    'Bảng 4',
  );

  subHeading('8.3  Độ không đảm bảo đo tổng hợp và độ không đảm bảo đo mở rộng');
  bodyPara(
    'Độ không đảm bảo đo tổng hợp: u_c = √(u_s² + u_rep² + u_res² + u_mt²). Độ không đảm bảo đo mở rộng được xác định theo công thức: U = k × u_c với hệ số phủ k = 2 và độ tin cậy P ≈ 95%.',
  );

  // 9 Xử lý chung (giữ nguyên cụm không để câu 9.1 bị cắt dở sang trang sau)
  ensureBodySpace(115);
  sectionHeading('9  Xử lý chung');
  bodyPara(
    `9.1  Phương tiện đo sau khi ${actionVi} nếu đạt đầy đủ các yêu cầu quy định theo quy trình này sẽ được cấp chứng chỉ ${actionVi} (Giấy chứng nhận ${actionVi} điện tử ký số và Tem kiểm định/hiệu chuẩn mã QR tra cứu công khai).`,
  );
  bodyPara(
    `9.2  Phương tiện đo sau khi ${actionVi} nếu không đạt một trong các yêu cầu quy định sẽ không được cấp chứng chỉ ${actionVi} và xóa bỏ dấu/tem cũ (nếu có).`,
  );
  bodyPara(`9.3  Chu kỳ ${actionVi} khuyến nghị đối với phương tiện đo là 12 tháng.`);

  // ═══════════════════════════════════════════════════════════════════════
  // TRANG CUỐI: PHỤ LỤC 1 — BIÊN BẢN HIỆU CHUẨN (CHUẨN TRANG 11-12 ĐLVN GỐC)
  // ═══════════════════════════════════════════════════════════════════════
  doc.addPage();
  doc.y = MARGIN_TOP + 22;

  doc
    .font(fonts.boldItalic)
    .fontSize(10.8)
    .fillColor('#111827')
    .text('Phụ lục 1', MARGIN_LEFT, doc.y, { width: CONTENT_WIDTH, align: 'right' });
  doc.moveDown(0.35);

  const phY = doc.y;
  doc
    .font(fonts.bold)
    .fontSize(10.2)
    .text('Tên cơ quan hiệu chuẩn', MARGIN_LEFT, phY, { width: 195, align: 'center' });
  doc
    .font(fonts.regular)
    .fontSize(9.8)
    .text('PHÒNG HIỆU CHUẨN ISOCAL', MARGIN_LEFT, phY + 14, { width: 195, align: 'center' });

  doc
    .font(fonts.bold)
    .fontSize(11)
    .text(`BIÊN BẢN ${actionViUpper}`, MARGIN_LEFT + 210, phY, {
      width: CONTENT_WIDTH - 210,
      align: 'center',
    });
  doc
    .font(fonts.regular)
    .fontSize(10)
    .text('Số : ............................', MARGIN_LEFT + 210, phY + 15, {
      width: CONTENT_WIDTH - 210,
      align: 'center',
    });

  doc.y = phY + 42;
  const dottedLines = [
    `Tên phương tiện đo :  ${subjectName}`,
    'Kiểu (Model) : ...........................................   Số chế tạo (S/N) : ..................................',
    'Cơ sở sản xuất : .........................................   Năm sản xuất : .......................................',
    'Cơ sở sử dụng (Khách hàng) : .........................................................................................',
    `Phương pháp thực hiện : ${spacedCode} (${data.version})`,
    'Chuẩn, thiết bị chính được sử dụng : ..............................................................................',
    `Điều kiện môi trường :   Nhiệt độ: ( ....... ± ....... ) °C        Độ ẩm: ( ....... ÷ ....... ) %RH`,
    'Người thực hiện : ........................................   Ngày thực hiện : ..... / ..... / 20.....',
  ];
  dottedLines.forEach((line) => {
    doc
      .font(fonts.regular)
      .fontSize(10)
      .fillColor('#111827')
      .text(line, MARGIN_LEFT, doc.y, { width: CONTENT_WIDTH, lineGap: 3 });
    doc.moveDown(0.28);
  });

  doc.moveDown(0.3);
  doc
    .font(fonts.bold)
    .fontSize(10.8)
    .text(`KẾT QUẢ ${actionViUpper}`, MARGIN_LEFT, doc.y, {
      width: CONTENT_WIDTH,
      align: 'center',
    });
  doc.moveDown(0.4);

  subHeading('1.  Kết quả kiểm tra bên ngoài và kiểm tra kỹ thuật');
  drawStandardTable(
    doc,
    [
      { label: 'TT', width: 36, align: 'center' },
      { label: 'Nội dung kiểm tra', width: 170, align: 'center' },
      { label: 'Yêu cầu', width: 135, align: 'center' },
      { label: 'Kết quả', width: 65, align: 'center' },
      { label: 'Ghi chú', width: CONTENT_WIDTH - 36 - 170 - 135 - 65, align: 'center' },
    ],
    [
      [
        { text: '1', align: 'center' },
        { text: 'Nhãn mác, kiểu máy, số Serial' },
        { text: 'Đầy đủ, rõ nét' },
        { text: '', align: 'center' },
        { text: '' },
      ],
      [
        { text: '2', align: 'center' },
        { text: 'Tình trạng vỏ, màn hình / vạch chia' },
        { text: 'Nguyên vẹn, không hư hỏng' },
        { text: '', align: 'center' },
        { text: '' },
      ],
      [
        { text: '3', align: 'center' },
        { text: 'Kiểm tra hoạt động & điểm "0"' },
        { text: 'Ổn định, đúng tính năng' },
        { text: '', align: 'center' },
        { text: '' },
      ],
    ],
    fonts,
  );

  subHeading('2.  Kết quả kiểm tra đo lường');
  const maxRepeatCount = Math.min(
    5,
    Math.max(
      1,
      ...data.parameters.map((p) => Math.max(1, Number(p.repeat_count) || 1)),
    ),
  );
  const allAppendixPoints = data.parameters.flatMap((p) =>
    (Array.isArray(p.test_points) ? p.test_points : []).map((pt) => `${pt.nominal_value} ${p.unit || ''}`.trim()),
  );

  const appendixHeaders: Array<{ label: string; width: number; align: 'center' }> =
    maxRepeatCount === 1
      ? [
          { label: 'Điểm đo', width: 110, align: 'center' },
          { label: 'Giá trị đo', width: 120, align: 'center' },
          { label: 'Sai số (E)', width: 120, align: 'center' },
          { label: 'Độ KĐBĐ (U)', width: CONTENT_WIDTH - 350, align: 'center' },
        ]
      : (() => {
          const pointW = maxRepeatCount >= 4 ? 72 : 85;
          const meanW = maxRepeatCount >= 4 ? 68 : 84;
          const errW = maxRepeatCount >= 4 ? 68 : 80;
          const repeatW = Math.floor((CONTENT_WIDTH - pointW - meanW - errW) / maxRepeatCount);
          const usedW = pointW + repeatW * maxRepeatCount + meanW;
          const cols: Array<{ label: string; width: number; align: 'center' }> = [
            { label: 'Điểm đo', width: pointW, align: 'center' },
          ];
          for (let r = 1; r <= maxRepeatCount; r++) {
            cols.push({ label: `Lần ${r}`, width: repeatW, align: 'center' });
          }
          cols.push({ label: 'Trung bình', width: meanW, align: 'center' });
          cols.push({ label: 'Sai số', width: CONTENT_WIDTH - usedW, align: 'center' });
          return cols;
        })();

  const totalCols = appendixHeaders.length;
  const makeAppendixRow = (label: string) =>
    Array.from({ length: totalCols }, (_, colIdx) => ({
      text: colIdx === 0 ? label : '',
      align: 'center' as const,
    }));

  const sampleBlankRows = allAppendixPoints.slice(0, 4).map((label) => makeAppendixRow(label));
  while (sampleBlankRows.length < 4) {
    sampleBlankRows.push(makeAppendixRow(''));
  }
  drawStandardTable(doc, appendixHeaders, sampleBlankRows, fonts);

  doc
    .font(fonts.regular)
    .fontSize(10)
    .text(
      '3.  Đánh giá độ không đảm bảo đo:   U = ......................  (với hệ số phủ k = 2, P ≈ 95%)',
      MARGIN_LEFT,
      doc.y,
      { width: CONTENT_WIDTH },
    );
  doc.moveDown(0.35);
  doc
    .font(fonts.regular)
    .fontSize(10)
    .text(
      '4.  Kết luận: .....................................................................................................................',
      MARGIN_LEFT,
      doc.y,
      { width: CONTENT_WIDTH },
    );

  // Phần chữ ký Người soát lại / Người thực hiện cuối Phụ lục 1
  const footerSigY = doc.y + 22;
  if (footerSigY + 45 < PAGE_HEIGHT - MARGIN_BOTTOM) {
    doc
      .font(fonts.bold)
      .fontSize(10.2)
      .text('Người soát lại', MARGIN_LEFT + 35, footerSigY, { width: 160, align: 'center' });
    doc
      .font(fonts.bold)
      .fontSize(10.2)
      .text('Người thực hiện', PAGE_WIDTH - MARGIN_RIGHT - 195, footerSigY, {
        width: 160,
        align: 'center',
      });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // HẬU KỲ TRÊN TẤT CẢ CÁC TRANG: HEADER MÃ ĐLVN + SỐ TRANG + DẤU GIÁP LAI ĐỎ
  // ═══════════════════════════════════════════════════════════════════════
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const pageNum = i + 1;
    const isOddPage = pageNum % 2 === 1;
    const prevBottom = doc.page.margins.bottom;
    const prevTop = doc.page.margins.top;
    doc.page.margins.bottom = 0;
    doc.page.margins.top = 0;

    // Đóng dấu giáp lai đỏ ở mép phải các trang lẻ (trang 1, 3, 5, ...) y hệt bản scan ĐLVN thật!
    if (isOddPage) {
      const stampY = pageNum === 1 ? 495 : pageNum === 3 ? 520 : 540;
      drawEdgeGiapLaiStamp(doc, stampY, fonts.bold);
    }

    // Header mã ĐLVN từ trang 4 trở đi (trang chẵn căn trái, trang lẻ căn phải — chuẩn bản gốc!)
    if (pageNum >= 4) {
      doc
        .font(fonts.bold)
        .fontSize(10.5)
        .fillColor('#374151')
        .text(spacedCode, MARGIN_LEFT, 36, {
          width: CONTENT_WIDTH,
          align: isOddPage ? 'right' : 'left',
          lineBreak: false,
        });
    }

    // Số trang từ trang 2 trở đi (trang chẵn góc dưới trái, trang lẻ góc dưới phải — chuẩn bản gốc!)
    if (pageNum >= 2) {
      doc
        .font(fonts.italic)
        .fontSize(10)
        .fillColor('#374151')
        .text(String(pageNum), MARGIN_LEFT, PAGE_HEIGHT - 34, {
          width: CONTENT_WIDTH,
          align: isOddPage ? 'right' : 'left',
          lineBreak: false,
        });
    }

    doc.page.margins.bottom = prevBottom;
    doc.page.margins.top = prevTop;
  }

  const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });

  await fs.promises.writeFile(outputPath, pdfBuffer);
  const sha256 = crypto.createHash('sha256').update(pdfBuffer).digest('hex');

  return {
    filePath: outputPath,
    sha256,
    bytes: pdfBuffer.byteLength,
  };
};

/**
 * Sinh Giấy Chứng Nhận Hiệu Chuẩn Chuẩn Đối Chứng (Viện Đo lường Việt Nam – VMI)
 * có dấu tròn đỏ xác nhận liên kết chuẩn quốc gia cho bảng master_standards.
 */
export const generateOfficialMasterStandardCertPdf = async (
  std: OfficialMasterStandardCertInput,
  outputPath: string,
): Promise<{ filePath: string; sha256: string; bytes: number }> => {
  await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });

  const doc = new PDFDocument({
    size: 'A4',
    margin: 44,
    bufferPages: true,
    info: {
      Title: `GCN Chuẩn đối chứng - ${std.name} (${std.serial_number})`,
      Author: 'Viện Đo lường Việt Nam (VMI) - Ủy ban TCĐLCL Quốc gia',
    },
  });

  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));

  const fonts = registerFonts(doc);
  const margin = 44;
  const cw = PAGE_WIDTH - margin * 2;
  const certNo = `VMI-${new Date().getFullYear()}-${String(std.id).padStart(4, '0')}`;
  const expiryStr = formatDateVi(std.calibration_expiry);
  const expiryDate = new Date(std.calibration_expiry);
  const calDate = new Date(expiryDate);
  calDate.setFullYear(calDate.getFullYear() - 1);
  const calDateStr = formatDateVi(calDate);
  const traceCode = crypto
    .createHash('sha256')
    .update(`${std.id}|${std.serial_number}|${std.calibration_expiry}`)
    .digest('hex')
    .slice(0, 14)
    .toUpperCase();

  // Viền trang
  doc
    .save()
    .lineWidth(1.0)
    .strokeColor('#1E3A8A')
    .rect(24, 24, PAGE_WIDTH - 48, PAGE_HEIGHT - 48)
    .stroke()
    .lineWidth(0.4)
    .rect(28, 28, PAGE_WIDTH - 56, PAGE_HEIGHT - 56)
    .stroke()
    .restore();

  const topY = margin;
  const leftW = 245;
  const rightX = margin + leftW + 12;
  const rightW = cw - leftW - 12;

  doc
    .font(fonts.regular)
    .fontSize(9.2)
    .fillColor('#0F172A')
    .text('ỦY BAN TIÊU CHUẨN ĐO LƯỜNG CHẤT LƯỢNG QUỐC GIA', margin, topY, {
      width: leftW,
      align: 'center',
    });
  doc
    .font(fonts.bold)
    .fontSize(10)
    .fillColor('#B91C1C')
    .text('VIỆN ĐO LƯỜNG VIỆT NAM (VMI)', margin, topY + 24, {
      width: leftW,
      align: 'center',
    });
  doc
    .moveTo(margin + 58, topY + 38)
    .lineTo(margin + leftW - 58, topY + 38)
    .lineWidth(0.9)
    .strokeColor('#0F172A')
    .stroke();
  doc
    .font(fonts.regular)
    .fontSize(8.6)
    .fillColor('#334155')
    .text(`Số GCN: ${certNo}`, margin, topY + 43, { width: leftW, align: 'center' });

  doc
    .font(fonts.bold)
    .fontSize(9.5)
    .fillColor('#0F172A')
    .text('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', rightX, topY, { width: rightW, align: 'center' });
  doc
    .font(fonts.bold)
    .fontSize(9.8)
    .text('Độc lập – Tự do – Hạnh phúc', rightX, topY + 14, { width: rightW, align: 'center' });
  doc
    .moveTo(rightX + 55, topY + 28)
    .lineTo(rightX + rightW - 55, topY + 28)
    .lineWidth(0.9)
    .strokeColor('#0F172A')
    .stroke();
  doc
    .font(fonts.italic)
    .fontSize(8.6)
    .fillColor('#334155')
    .text(`Hà Nội, ngày ${calDateStr}`, rightX, topY + 34, { width: rightW, align: 'center' });

  doc
    .font(fonts.bold)
    .fontSize(16)
    .fillColor('#1E3A8A')
    .text('GIẤY CHỨNG NHẬN HIỆU CHUẨN CHUẨN ĐO LƯỜNG', margin, topY + 76, {
      width: cw,
      align: 'center',
    });
  doc
    .font(fonts.italic)
    .fontSize(10.5)
    .fillColor('#475569')
    .text('CERTIFICATE OF CALIBRATION — REFERENCE MASTER STANDARD (ISO/IEC 17025)', margin, topY + 97, {
      width: cw,
      align: 'center',
    });

  const boxY = topY + 124;
  doc
    .save()
    .fillColor('#F8FAFC')
    .strokeColor('#CBD5E1')
    .lineWidth(0.9)
    .roundedRect(margin, boxY, cw, 185, 6)
    .fillAndStroke()
    .restore();

  const rows: Array<[string, string]> = [
    ['Tên phương tiện chuẩn (Master Standard):', std.name],
    ['Số chế tạo / Serial Number (S/N):', std.serial_number],
    ['Cấp chính xác / Độ KĐBĐ công bố:', std.accuracy_class || 'Đạt chuẩn tham chiếu phòng Lab'],
    ['Đơn vị sở hữu & sử dụng:', 'Công ty Cổ phần Hiệu chuẩn ISOCAL Việt Nam'],
    ['Ngày hiệu chuẩn liên kết chuẩn:', calDateStr],
    ['Hiệu lực giấy chứng nhận đến ngày:', expiryStr],
    ['Chuẩn liên kết quốc gia (Traceability):', `Chuẩn Quốc gia Việt Nam – VMI · Mã truy xuất ${traceCode}`],
  ];

  let ry = boxY + 14;
  rows.forEach(([label, val]) => {
    doc
      .font(fonts.bold)
      .fontSize(9.4)
      .fillColor('#334155')
      .text(label, margin + 16, ry, { width: 205 });
    doc
      .font(fonts.regular)
      .fontSize(9.6)
      .fillColor('#0F172A')
      .text(val, margin + 225, ry, { width: cw - 240 });
    ry += 23;
  });

  const noteY = boxY + 205;
  doc
    .font(fonts.bold)
    .fontSize(10.5)
    .fillColor('#0F172A')
    .text('KẾT LUẬN ĐÁNH GIÁ KỸ THUẬT & HƯỚNG DẪN SỬ DỤNG CHUẨN', margin, noteY);
  doc
    .font(fonts.regular)
    .fontSize(9.6)
    .fillColor('#1E293B')
    .text(
      `1. Chuẩn đối chứng "${std.name}" (SN: ${std.serial_number}) đã được hiệu chuẩn so sánh trực tiếp với Chuẩn đo lường Quốc gia tại Viện Đo lường Việt Nam (VMI) và đạt đầy đủ đặc trưng kỹ thuật công bố (${std.accuracy_class || 'cấp chuẩn phòng Lab'}).\n2. Đủ điều kiện làm chuẩn đối chứng phục vụ hiệu chuẩn/kiểm định phương tiện đo cho khách hàng trong thời hạn hiệu lực đến hết ngày ${expiryStr}.\n3. Kiểm tra độ trôi chuẩn định kỳ (Intermediate Check) mỗi 06 tháng theo quy định ISO/IEC 17025:2017 Điều 6.4.10.`,
      margin,
      noteY + 20,
      { width: cw, align: 'justify', lineGap: 4 },
    );

  const sigY = noteY + 145;
  drawRedBoxStamp(
    doc,
    margin + 10,
    sigY + 34,
    'LIÊN KẾT CHUẨN QUỐC GIA',
    'VMI – ISO/IEC 17025:2017',
    `Hiệu lực đến: ${expiryStr}`,
    fonts.bold,
    fonts.regular,
  );

  const rightSigX = margin + 255;
  const rightSigW = cw - 260;
  doc
    .font(fonts.bold)
    .fontSize(9.4)
    .fillColor('#0F172A')
    .text('TL. VIỆN TRƯỞNG VIỆN ĐO LƯỜNG VIỆT NAM', rightSigX, sigY, {
      width: rightSigW,
      align: 'center',
    });
  doc
    .font(fonts.bold)
    .fontSize(9.2)
    .fillColor('#B91C1C')
    .text('TRƯỞNG PHÒNG CHUẨN ĐO LƯỜNG', rightSigX, sigY + 14, {
      width: rightSigW,
      align: 'center',
    });

  drawHandwrittenSignature(doc, rightSigX + rightSigW / 2 + 12, sigY + 66);
  drawOfficialRedCircularStamp(
    doc,
    rightSigX + rightSigW / 2 - 22,
    sigY + 68,
    43,
    'ỦY BAN TCĐLCL QUỐC GIA',
    'VIỆN ĐO LƯỜNG (VMI)',
    'CHỨNG NHẬN',
    certNo,
    fonts.bold,
  );

  doc
    .font(fonts.bold)
    .fontSize(9.5)
    .fillColor('#0F172A')
    .text('PGS.TS. NGUYỄN MINH ĐỨC', rightSigX, sigY + 118, {
      width: rightSigW,
      align: 'center',
    });

  const prevBottom = doc.page.margins.bottom;
  doc.page.margins.bottom = 0;
  doc
    .font(fonts.italic)
    .fontSize(7.8)
    .fillColor('#64748B')
    .text(
      `Giấy chứng nhận chuẩn đối chứng ${certNo} · Lưu hành nội bộ ISOCAL LAB · Mã truy xuất: ${traceCode}`,
      margin,
      PAGE_HEIGHT - 22,
      { width: cw, align: 'center', lineBreak: false },
    );
  doc.page.margins.bottom = prevBottom;

  const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });

  await fs.promises.writeFile(outputPath, pdfBuffer);
  const sha256 = crypto.createHash('sha256').update(pdfBuffer).digest('hex');

  return {
    filePath: outputPath,
    sha256,
    bytes: pdfBuffer.byteLength,
  };
};
