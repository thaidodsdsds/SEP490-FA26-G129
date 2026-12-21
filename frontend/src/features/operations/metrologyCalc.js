/**
 * Bộ tính toán đo lường chuẩn ISO/IEC 17025 & ĐLVN (Mục 8 – GUM: JCGM 100:2008)
 * Đồng bộ 1:1 với backend/src/modules/work-orders/metrology-calc.ts.
 */

export const normalizeCalculationMethod = (raw) => {
  const m = String(raw || 'mean').trim().toLowerCase();
  if (m === 'stdev' || m === 'std_dev' || m === 'repeatability') return 'stdev';
  if (m === 'max') return 'max';
  if (m === 'abs') return 'abs';
  return 'mean';
};

export const CALCULATION_METHOD_LABEL = {
  mean: 'Trung bình (X̄ − Xc)',
  stdev: 'Độ lặp lại (s ≤ MPE)',
  max: 'Cực đại (max |Xi − Xc|)',
  abs: 'Tuyệt đối (|Xi − Xc|)',
};

export const roundMetro = (val, decimals = 6) => {
  if (!Number.isFinite(val)) return 0;
  const factor = 10 ** decimals;
  return Math.round((val + Number.EPSILON) * factor) / factor;
};

export const formatMetroNumber = (val, maxDecimals = 4) => {
  if (val === null || val === undefined || val === '' || !Number.isFinite(Number(val))) {
    return '—';
  }
  const n = Number(val);
  if (Math.abs(n) < 1e-12) return '0';
  return Number(n.toFixed(maxDecimals)).toString();
};

export const parseToleranceValue = (toleranceValue, toleranceText) => {
  if (toleranceValue !== null && toleranceValue !== undefined && toleranceValue !== '') {
    const n = Number(toleranceValue);
    if (Number.isFinite(n)) return Math.abs(n);
  }
  if (toleranceText) {
    const cleaned = String(toleranceText).replace(/[^\d.-]/g, '');
    if (cleaned !== '') {
      const n = Number(cleaned);
      if (Number.isFinite(n)) return Math.abs(n);
    }
  }
  return null;
};

export const computeBaselineTypeBUncertainty = (maxUncertainty, resolution = null) => {
  const safeMaxU = Number.isFinite(Number(maxUncertainty)) && Number(maxUncertainty) > 0
    ? Number(maxUncertainty)
    : 0;
  const uStandard = (0.45 * safeMaxU) / 2;
  const d =
    resolution !== undefined && resolution !== null && Number.isFinite(Number(resolution)) && Number(resolution) > 0
      ? Number(resolution)
      : 0.1 * safeMaxU;
  const uResolution = d / (2 * Math.sqrt(3));
  const deltaMt = 0.15 * safeMaxU;
  const uEnvironment = deltaMt / Math.sqrt(3);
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

export const computePointMetrology = ({
  referenceValue,
  readings,
  repeatCount,
  tolerance,
  maxUncertainty,
  calculationMethod,
  resolution = null,
}) => {
  const method = normalizeCalculationMethod(calculationMethod);
  const reqCount = Math.max(1, Math.floor(Number(repeatCount) || 1));
  const ref = Number(referenceValue);
  const tol =
    tolerance !== null && tolerance !== undefined && Number.isFinite(Number(tolerance))
      ? Math.abs(Number(tolerance))
      : null;
  const maxU =
    Number.isFinite(Number(maxUncertainty)) && Number(maxUncertainty) > 0
      ? Number(maxUncertainty)
      : 0;

  const validReadings = (Array.isArray(readings) ? readings : [])
    .filter((v) => v !== '' && v !== null && v !== undefined)
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v));

  const n = validReadings.length;
  const typeB = computeBaselineTypeBUncertainty(maxU, resolution);

  if (n === 0 || !Number.isFinite(ref)) {
    return {
      enteredCount: 0,
      repeatCount: reqCount,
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

  let stdDev = 0;
  if (n >= 2) {
    const variance =
      validReadings.reduce((acc, v) => acc + (v - meanVal) ** 2, 0) / (n - 1);
    stdDev = Math.sqrt(Math.max(0, variance));
  }

  const uRep = n >= 2 ? stdDev / Math.sqrt(n) : 0;
  const uCombined = Math.sqrt(
    typeB.uStandard ** 2 + uRep ** 2 + typeB.uResolution ** 2 + typeB.uEnvironment ** 2,
  );
  const expandedU = 2 * uCombined;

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
    errorValue = meanVal - ref;
    evaluatedMetric = stdDev;
  }

  const tolPass = tol === null || evaluatedMetric <= tol + 1e-9;
  const uncPass = maxU <= 0 || expandedU <= maxU + 1e-9;
  const passFail = tolPass && uncPass;

  let failReason = null;
  if (!tolPass && !uncPass) failReason = 'BOTH';
  else if (!tolPass) failReason = 'MPE';
  else if (!uncPass) failReason = 'UNCERTAINTY';

  return {
    enteredCount: n,
    repeatCount: reqCount,
    isComplete: n >= reqCount,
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

/**
 * Gom mảng measurements phẳng (mỗi lần lặp 1 phần tử) thành từng điểm đo (test_point_id)
 * để hiển thị gọn trên 1 hàng giống hệt Phụ lục 1 văn bản ĐLVN.
 */
export const groupMeasurementsByPoint = (measurements = []) => {
  const groups = [];
  const map = new Map();

  for (const m of measurements) {
    const key =
      m.test_point_id !== undefined && m.test_point_id !== null
        ? `tp_${m.test_point_id}`
        : `single_${m.id}`;

    if (!map.has(key)) {
      const cleanPointTitle = String(m.point || '')
        .replace(/\s*-\s*Lần đo\s+\d+\/\d+/i, '')
        .trim();
      const group = {
        key,
        test_point_id: m.test_point_id ?? null,
        parameter_id: m.parameter_id ?? null,
        parameter_name: m.parameter_name || cleanPointTitle,
        point_no: m.point_no ?? null,
        point_label: cleanPointTitle || m.point || '',
        unit: m.unit || '',
        reference: m.reference ?? '',
        tolerance: m.tolerance || '',
        tolerance_value: parseToleranceValue(m.tolerance_value, m.tolerance),
        max_uncertainty: Number(m.max_uncertainty) || 0,
        calculation_method: normalizeCalculationMethod(m.calculation_method),
        repeat_count: Math.max(1, Number(m.repeat_count) || 1),
        items: [],
      };
      map.set(key, group);
      groups.push(group);
    }

    map.get(key).items.push(m);
  }

  return groups.map((g) => {
    g.items.sort((a, b) => (Number(a.repeat_no) || 1) - (Number(b.repeat_no) || 1));
    const effectiveRepeatCount = Math.max(g.repeat_count, g.items.length);
    const readings = g.items
      .map((item) => item.measured)
      .filter((v) => v !== '' && v !== null && v !== undefined);

    const calc = computePointMetrology({
      referenceValue: Number(g.reference),
      readings,
      repeatCount: effectiveRepeatCount,
      tolerance: g.tolerance_value,
      maxUncertainty: g.max_uncertainty,
      calculationMethod: g.calculation_method,
    });

    return {
      ...g,
      repeat_count: effectiveRepeatCount,
      calc,
    };
  });
};
