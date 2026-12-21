/**
 * Bộ tính toán đo lường chuẩn ISO/IEC 17025 & ĐLVN (Mục 8 – GUM: JCGM 100:2008).
 *
 * Công thức đối chiếu 1:1 với Văn bản Kỹ thuật Đo lường Việt Nam (ĐLVN):
 *  - Giá trị trung bình:          X_tb = (1 / n) * Σ X_i
 *  - Sai số cơ bản (mean):        E = X_tb − X_c
 *  - Độ lệch chuẩn mẫu (n ≥ 2):   s = √( Σ(X_i − X_tb)² / (n − 1) )
 *  - ĐKĐBĐ Loại A (độ lặp lại):   u_rep = s / √n
 *  - ĐKĐBĐ Loại B:
 *      + Chuẩn đối chứng:         u_s   = U_s / 2          (Phân bố chuẩn, U_s = 0.45 * U_max)
 *      + Độ phân giải UUT:        u_res = d / (2√3)        (Phân bố chữ nhật, d = 0.1 * U_max)
 *      + Ảnh hưởng môi trường:    u_mt  = Δ_mt / √3        (Phân bố chữ nhật, Δ_mt = 0.15 * U_max)
 *  - ĐKĐBĐ tổng hợp:              u_c = √(u_s² + u_rep² + u_res² + u_mt²)
 *  - ĐKĐBĐ mở rộng (k = 2, 95%):  U = 2 × u_c
 */

export type CalculationMethod = 'mean' | 'stdev' | 'std_dev' | 'max' | 'abs' | string;

export interface PointMetrologyInput {
  referenceValue: number;
  readings: number[];
  repeatCount: number;
  tolerance: number | null;
  maxUncertainty: number;
  calculationMethod?: CalculationMethod | null;
  resolution?: number | null;
}

export interface PointMetrologyResult {
  enteredCount: number;
  repeatCount: number;
  isComplete: boolean;
  method: 'mean' | 'stdev' | 'max' | 'abs';
  meanValue: number | null;
  errorValue: number | null; // E = X_tb - X_c (hoặc sai lệch lớn nhất đối với method 'max')
  evaluatedMetric: number | null; // Giá trị đem so với MPE (|E| hoặc s đối với stdev)
  stdDev: number; // s
  uRep: number; // u_rep = s / √n (Loại A)
  uStandard: number; // u_s = U_s / 2 (Chuẩn đối chứng)
  uResolution: number; // u_res = d / (2√3) (Độ phân giải)
  uEnvironment: number; // u_mt = Δ_mt / √3 (Môi trường)
  uTypeB: number; // u_B = √(u_s² + u_res² + u_mt²)
  uCombined: number; // u_c = √(u_rep² + u_B²)
  expandedUncertainty: number; // U = 2 * u_c (k = 2, P ≈ 95%)
  kFactor: number;
  tolPass: boolean | null;
  uncPass: boolean | null;
  passFail: boolean | null;
  failReason: 'MPE' | 'UNCERTAINTY' | 'BOTH' | null;
}

export const normalizeCalculationMethod = (
  raw?: string | null,
): 'mean' | 'stdev' | 'max' | 'abs' => {
  const m = String(raw || 'mean').trim().toLowerCase();
  if (m === 'stdev' || m === 'std_dev' || m === 'repeatability') return 'stdev';
  if (m === 'max') return 'max';
  if (m === 'abs') return 'abs';
  return 'mean';
};

export const roundMetro = (val: number, decimals = 6): number => {
  if (!Number.isFinite(val)) return 0;
  const factor = 10 ** decimals;
  return Math.round((val + Number.EPSILON) * factor) / factor;
};

/**
 * Tính ĐKĐBĐ mở rộng cơ sở (khi chỉ xét thành phần Loại B, chưa có phân tán Loại A).
 * Dùng để hiển thị giá trị nền trước khi nhập đủ số đo.
 */
export const computeBaselineTypeBUncertainty = (
  maxUncertainty: number,
  resolution?: number | null,
): {
  uStandard: number;
  uResolution: number;
  uEnvironment: number;
  uTypeB: number;
  baselineExpandedU: number;
} => {
  const safeMaxU = Number.isFinite(maxUncertainty) && maxUncertainty > 0 ? maxUncertainty : 0;
  const uStandard = (0.45 * safeMaxU) / 2; // U_s / 2
  const d =
    resolution !== undefined && resolution !== null && Number.isFinite(resolution) && resolution > 0
      ? resolution
      : 0.1 * safeMaxU;
  const uResolution = d / (2 * Math.sqrt(3)); // d / (2√3)
  const deltaMt = 0.15 * safeMaxU;
  const uEnvironment = deltaMt / Math.sqrt(3); // Δ_mt / √3
  const uTypeB = Math.sqrt(uStandard ** 2 + uResolution ** 2 + uEnvironment ** 2);
  const baselineExpandedU = 2 * uTypeB;

  return {
    uStandard: roundMetro(uStandard, 6),
    uResolution: roundMetro(uResolution, 6),
    uEnvironment: roundMetro(uEnvironment, 6),
    uTypeB: roundMetro(uTypeB, 6),
    baselineExpandedU: roundMetro(baselineExpandedU, 6),
  };
};

export const computePointMetrology = (input: PointMetrologyInput): PointMetrologyResult => {
  const method = normalizeCalculationMethod(input.calculationMethod);
  const repeatCount = Math.max(1, Math.floor(Number(input.repeatCount) || 1));
  const ref = Number(input.referenceValue);
  const tol =
    input.tolerance !== null && input.tolerance !== undefined && Number.isFinite(Number(input.tolerance))
      ? Math.abs(Number(input.tolerance))
      : null;
  const maxU =
    Number.isFinite(Number(input.maxUncertainty)) && Number(input.maxUncertainty) > 0
      ? Number(input.maxUncertainty)
      : 0;

  const validReadings = (Array.isArray(input.readings) ? input.readings : [])
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v));

  const n = validReadings.length;
  const typeB = computeBaselineTypeBUncertainty(maxU, input.resolution);

  if (n === 0 || !Number.isFinite(ref)) {
    return {
      enteredCount: 0,
      repeatCount,
      isComplete: false,
      method,
      meanValue: null,
      errorValue: null,
      evaluatedMetric: null,
      stdDev: 0,
      uRep: 0,
      uStandard: typeB.uStandard,
      uResolution: typeB.uResolution,
      uEnvironment: typeB.uEnvironment,
      uTypeB: typeB.uTypeB,
      uCombined: typeB.uTypeB,
      expandedUncertainty: typeB.baselineExpandedU,
      kFactor: 2,
      tolPass: null,
      uncPass: null,
      passFail: null,
      failReason: null,
    };
  }

  const sum = validReadings.reduce((acc, v) => acc + v, 0);
  const meanVal = sum / n;

  // Độ lệch chuẩn mẫu s (n >= 2)
  let stdDev = 0;
  if (n >= 2) {
    const variance =
      validReadings.reduce((acc, v) => acc + (v - meanVal) ** 2, 0) / (n - 1);
    stdDev = Math.sqrt(Math.max(0, variance));
  }

  // ĐKĐBĐ loại A (độ lặp lại) u_rep = s / √n
  const uRep = n >= 2 ? stdDev / Math.sqrt(n) : 0;

  // ĐKĐBĐ tổng hợp u_c và mở rộng U = k * u_c (k = 2, P ≈ 95%)
  const uCombined = Math.sqrt(
    typeB.uStandard ** 2 + uRep ** 2 + typeB.uResolution ** 2 + typeB.uEnvironment ** 2,
  );
  const expandedU = 2 * uCombined;

  // Sai số cơ bản & đại lượng đánh giá theo calculation_method
  const deviations = validReadings.map((v) => v - ref);
  let errorValue = meanVal - ref;
  let evaluatedMetric = Math.abs(errorValue);

  if (method === 'max') {
    let worst = deviations[0] ?? 0;
    for (const d of deviations) {
      if (Math.abs(d) > Math.abs(worst)) worst = d;
    }
    errorValue = worst;
    evaluatedMetric = Math.abs(worst);
  } else if (method === 'abs') {
    const maxAbs = Math.max(...deviations.map((d) => Math.abs(d)));
    errorValue = meanVal - ref;
    evaluatedMetric = n === 1 ? Math.abs(errorValue) : maxAbs;
  } else if (method === 'stdev') {
    // Kiểm tra độ lặp lại: tiêu chuẩn so sánh độ lệch chuẩn s với dung sai cho phép
    errorValue = meanVal - ref;
    evaluatedMetric = stdDev;
  }

  const tolPass = tol === null || evaluatedMetric <= tol + 1e-9;
  const uncPass = maxU <= 0 || expandedU <= maxU + 1e-9;
  const passFail = tolPass && uncPass;

  let failReason: 'MPE' | 'UNCERTAINTY' | 'BOTH' | null = null;
  if (!tolPass && !uncPass) failReason = 'BOTH';
  else if (!tolPass) failReason = 'MPE';
  else if (!uncPass) failReason = 'UNCERTAINTY';

  return {
    enteredCount: n,
    repeatCount,
    isComplete: n >= repeatCount,
    method,
    meanValue: roundMetro(meanVal, 6),
    errorValue: roundMetro(errorValue, 6),
    evaluatedMetric: roundMetro(evaluatedMetric, 6),
    stdDev: roundMetro(stdDev, 6),
    uRep: roundMetro(uRep, 6),
    uStandard: typeB.uStandard,
    uResolution: typeB.uResolution,
    uEnvironment: typeB.uEnvironment,
    uTypeB: typeB.uTypeB,
    uCombined: roundMetro(uCombined, 6),
    expandedUncertainty: roundMetro(expandedU, 6),
    kFactor: 2,
    tolPass,
    uncPass,
    passFail,
    failReason,
  };
};
