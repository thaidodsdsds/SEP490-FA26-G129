import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  deleteWorkOrderAssignmentApi,
  getAssignmentResourcesApi,
  getWorkOrderAssignmentsListApi,
  saveWorkOrderAssignmentApi,
} from '../../services/work-order-service.js';
import ConfirmModal from '../../components/ui/ConfirmModal.jsx';
import DocumentViewerModal from '../../components/ui/DocumentViewerModal.jsx';
import { scrollPageToTop } from '../../utils/scrollToTop.js';
import './operations.css';

const toInputDateTime = (dateVal) => {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  const year = d.getFullYear();
  const month = pad(d.getMonth() + 1);
  const day = pad(d.getDate());
  const hours = pad(d.getHours());
  const minutes = pad(d.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
};

const getMonday = (d) => {
  const date = new Date(d);
  const day = date.getDay();
  const diff = date.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(date);
  monday.setDate(diff);
  monday.setHours(0, 0, 0, 0);
  return monday;
};

const formatTimeRange = (startVal, endVal) => {
  if (!startVal) return '';
  const start = new Date(startVal);
  if (Number.isNaN(start.getTime())) return '';
  const startTime = start.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  if (!endVal) return startTime;
  const end = new Date(endVal);
  const endTime = end.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  return `${startTime} - ${endTime}`;
};

const formatSchedule = (startVal, endVal) => {
  if (!startVal) return 'Chưa xếp lịch';
  const start = new Date(startVal);
  if (Number.isNaN(start.getTime())) return 'Chưa xếp lịch';
  const dayNames = ['CN', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
  const dayName = dayNames[start.getDay()];
  const startStr = new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(start);
  if (!endVal) return `${dayName}, ${startStr}`;
  const end = new Date(endVal);
  const endStr = new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(end);
  return `${dayName}, ${startStr} – ${endStr}`;
};

const isAssignmentOnDay = (sc, dayDate) => {
  if (!sc?.scheduled_start) return false;
  const start = new Date(sc.scheduled_start);
  const end = sc.scheduled_end ? new Date(sc.scheduled_end) : new Date(start);

  const startOfDay = new Date(dayDate);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(dayDate);
  endOfDay.setHours(23, 59, 59, 999);

  return start <= endOfDay && end >= startOfDay;
};

const hasOverlapWithOthers = (targetSc, daySchedules) => {
  if (daySchedules.length <= 1) return false;
  const tStart = new Date(targetSc.scheduled_start).getTime();
  const tEnd = new Date(targetSc.scheduled_end).getTime();
  if (Number.isNaN(tStart) || Number.isNaN(tEnd)) return false;

  return daySchedules.some((other) => {
    if (other.assignment_id === targetSc.assignment_id) return false;
    const oStart = new Date(other.scheduled_start).getTime();
    const oEnd = new Date(other.scheduled_end).getTime();
    if (Number.isNaN(oStart) || Number.isNaN(oEnd)) return false;
    return tStart < oEnd && tEnd > oStart;
  });
};

const formatDate = (val) => {
  if (!val) return '—';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('vi-VN');
};

const getWorkloadBadgeClass = (level) => {
  switch (level) {
    case 'Low':
      return 'workload-badge-low';
    case 'Normal':
      return 'workload-badge-normal';
    case 'High':
      return 'workload-badge-high';
    case 'Overloaded':
      return 'workload-badge-overloaded';
    default:
      return 'workload-badge-low';
  }
};

const STANDARD_FIELDS = [
  { id: 'Điện - Điện từ', label: 'Điện - Điện từ', icon: '⚡' },
  { id: 'Nhiệt độ - Độ ẩm', label: 'Nhiệt độ - Độ ẩm', icon: '🌡️' },
  { id: 'Độ dài - Hình học', label: 'Độ dài - Hình học', icon: '📏' },
  { id: 'Khối lượng - Lực', label: 'Khối lượng - Lực', icon: '⚖️' },
  { id: 'Áp suất - Cơ học', label: 'Áp suất - Cơ học', icon: '🎛️' },
  { id: 'Lĩnh vực khác', label: 'Lĩnh vực khác', icon: '🔬' },
];

const getStandardField = (s) => {
  const text = `${s.name || ''} ${s.accuracy_class || ''}`.toLowerCase();
  if (
    text.includes('điện') ||
    text.includes('dòng') ||
    text.includes('trở') ||
    text.includes('fluke 55') ||
    text.includes('5322a') ||
    text.includes('calibrator') ||
    text.includes('tần số') ||
    text.includes('công tơ')
  ) {
    return 'Điện - Điện từ';
  }
  if (
    text.includes('nhiệt') ||
    text.includes('ẩm') ||
    text.includes('pt100') ||
    text.includes('blackbody') ||
    text.includes('°c') ||
    text.includes('bể ổn nhiệt') ||
    text.includes('hygro')
  ) {
    return 'Nhiệt độ - Độ ẩm';
  }
  if (
    text.includes('thước') ||
    text.includes('độ dài') ||
    text.includes('căn mẫu') ||
    text.includes('mitutoyo') ||
    text.includes('chiều dài') ||
    text.includes('độ phẳng') ||
    text.includes('height master') ||
    text.includes('comparator') ||
    text.includes('quang học')
  ) {
    return 'Độ dài - Hình học';
  }
  if (
    text.includes('cân') ||
    text.includes('quả cân') ||
    text.includes('khối lượng') ||
    text.includes('lực') ||
    text.includes('mettler')
  ) {
    return 'Khối lượng - Lực';
  }
  if (
    text.includes('áp suất') ||
    text.includes('áp kế') ||
    text.includes('bar') ||
    text.includes('torque') ||
    text.includes('mô-men') ||
    text.includes('van') ||
    text.includes('venturi') ||
    text.includes('prosim')
  ) {
    return 'Áp suất - Cơ học';
  }
  return 'Lĩnh vực khác';
};

const mapServiceFieldCode = (serviceField = '') => {
  const raw = String(serviceField || '').trim();
  if (!raw) return null;
  const code = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '');

  if (code === 'DIEN' || code.includes('DIEN') || code.includes('ELECTRIC')) {
    return 'Điện - Điện từ';
  }
  if (
    code === 'NHIET' ||
    code.includes('NHIET') ||
    code.includes('DOAM') ||
    code.includes('TEMP') ||
    code.includes('THERM')
  ) {
    return 'Nhiệt độ - Độ ẩm';
  }
  if (
    code === 'DODAI' ||
    code.includes('DODAI') ||
    code.includes('HINHHOC') ||
    code.includes('LENGTH') ||
    code.includes('DIMENS')
  ) {
    return 'Độ dài - Hình học';
  }
  if (
    code === 'KHOILUONG' ||
    code.includes('KHOILUONG') ||
    code.includes('MASS') ||
    code.includes('FORCE') ||
    code.includes('LUC')
  ) {
    return 'Khối lượng - Lực';
  }
  if (
    code === 'APSUAT' ||
    code.includes('APSUAT') ||
    code.includes('PRESSURE') ||
    code.includes('COHOC')
  ) {
    return 'Áp suất - Cơ học';
  }
  return null;
};

const detectFieldForDevice = (deviceName = '', model = '', serviceField = '') => {
  const exactMapped = mapServiceFieldCode(serviceField);
  if (exactMapped) return exactMapped;

  const text = `${deviceName || ''} ${model || ''}`.toLowerCase();
  if (
    text.includes('vạn năng') ||
    text.includes('multimeter') ||
    text.includes('dmm') ||
    text.includes('ampe') ||
    text.includes('điện trở') ||
    text.includes('dao động ký') ||
    text.includes('oscilloscope') ||
    text.includes('công suất') ||
    text.includes('nguồn') ||
    text.includes('điện áp') ||
    text.includes('tần số')
  ) {
    return 'Điện - Điện từ';
  }
  if (
    text.includes('nhiệt') ||
    text.includes('ẩm') ||
    text.includes('thermometer') ||
    text.includes('pt100') ||
    text.includes('can nhiệt') ||
    text.includes('lò nung') ||
    text.includes('tủ sấy')
  ) {
    return 'Nhiệt độ - Độ ẩm';
  }
  if (
    text.includes('thước') ||
    text.includes('panme') ||
    text.includes('caliper') ||
    text.includes('micrometer') ||
    text.includes('đồng hồ so') ||
    text.includes('căn mẫu') ||
    text.includes('độ dày')
  ) {
    return 'Độ dài - Hình học';
  }
  if (
    text.includes('cân') ||
    text.includes('quả cân') ||
    text.includes('balance') ||
    text.includes('scale') ||
    text.includes('lực') ||
    text.includes('loadcell')
  ) {
    return 'Khối lượng - Lực';
  }
  if (
    text.includes('áp suất') ||
    text.includes('áp kế') ||
    text.includes('huyết áp') ||
    text.includes('sphygmomanometer') ||
    text.includes('manometer') ||
    text.includes('bar') ||
    text.includes('psi') ||
    text.includes('torque') ||
    text.includes('siết lực')
  ) {
    return 'Áp suất - Cơ học';
  }
  return 'Điện - Điện từ';
};

function HeadOfTechPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const [orders, setOrders] = useState([]);
  const [summary, setSummary] = useState({
    total_devices: 0,
    assigned_devices: 0,
    unassigned_devices: 0,
  });
  const [resources, setResources] = useState({
    technicians: [],
    master_standards: [],
  });

  const [viewMode, setViewMode] = useState('orders'); // 'orders' | 'technicians'
  const [techScheduleView, setTechScheduleView] = useState('weekly'); // 'weekly' | 'cards'
  const [currentWeekStart, setCurrentWeekStart] = useState(() => getMonday(new Date()));
  const [techFilter, setTechFilter] = useState('all');
  const [techSearch, setTechSearch] = useState('');

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [assignment, setAssignment] = useState(null);
  const [formError, setFormError] = useState('');
  const [standardDocViewerOpen, setStandardDocViewerOpen] = useState(false);

  // Load assignments and resources from Backend API
  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [assignmentsRes, resourcesRes] = await Promise.all([
        getWorkOrderAssignmentsListApi(),
        getAssignmentResourcesApi(),
      ]);
      setOrders(assignmentsRes.orders || []);
      setSummary(
        assignmentsRes.summary || {
          total_devices: 0,
          assigned_devices: 0,
          unassigned_devices: 0,
        },
      );
      setResources(resourcesRes || { technicians: [], master_standards: [] });
    } catch (err) {
      setError(err?.response?.data?.error?.message || 'Không thể tải dữ liệu phân công công việc.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Auto-dismiss feedback toast after 5s
  useEffect(() => {
    if (!feedback) return undefined;
    const timer = setTimeout(() => {
      setFeedback(null);
    }, 5000);
    return () => clearTimeout(timer);
  }, [feedback]);

  // Cascading Field -> Master Standard state (kế thừa tự động từ bước Thẩm định kỹ thuật)
  const [selectedField, setSelectedField] = useState('Điện - Điện từ');
  const [showFieldOverride, setShowFieldOverride] = useState(false);

  // Filter & Search logic
  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders
      .map((order) => {
        const matchingItems = order.items.filter((item) => {
          const matchQuery =
            !q ||
            `${order.work_order_code} ${order.customer_name} ${item.device_name} ${item.model || ''} ${item.serial_number || ''} ${item.assignment?.technician?.name || ''}`
              .toLowerCase()
              .includes(q);

          const isAssigned = Boolean(item.assignment);
          const matchFilter =
            filter === 'all' ||
            (filter === 'unassigned' && !isAssigned) ||
            (filter === 'assigned' && isAssigned);

          return matchQuery && matchFilter;
        });

        return { ...order, items: matchingItems };
      })
      .filter((order) => order.items.length > 0);
  }, [orders, search, filter]);

  // Phân nhóm Chuẩn đối chứng theo từng lĩnh vực đo lường (ISO/IEC 17025)
  const standardsByField = useMemo(() => {
    const map = {
      'Điện - Điện từ': [],
      'Nhiệt độ - Độ ẩm': [],
      'Độ dài - Hình học': [],
      'Khối lượng - Lực': [],
      'Áp suất - Cơ học': [],
      'Lĩnh vực khác': [],
    };
    for (const s of resources.master_standards) {
      const field = getStandardField(s);
      if (map[field]) {
        map[field].push(s);
      } else {
        map['Lĩnh vực khác'].push(s);
      }
    }
    return map;
  }, [resources.master_standards]);

  // Danh sách các chuẩn đối chứng thuộc lĩnh vực đang chọn
  const currentFieldStandards = useMemo(() => {
    return standardsByField[selectedField] || [];
  }, [standardsByField, selectedField]);

  // Open assignment dedicated screen for a specific device item
  const openAssignment = (order, item) => {
    setFormError('');

    // Default start/end: tomorrow at 08:30 to 11:30 if not already set
    const defaultStart = new Date();
    defaultStart.setDate(defaultStart.getDate() + 1);
    defaultStart.setHours(8, 30, 0, 0);

    const defaultEnd = new Date(defaultStart);
    defaultEnd.setHours(11, 30, 0, 0);

    // Tự động kế thừa Lĩnh vực & Chuẩn đối chứng từ bước Thẩm định kỹ thuật (Technical Appraisal)
    const inheritedField = mapServiceFieldCode(item.field);
    let initialField = inheritedField || detectFieldForDevice(item.device_name, item.model, item.field);
    let initialMasterStandardId = '';

    if (item.assignment?.master_standard?.id) {
      initialMasterStandardId = String(item.assignment.master_standard.id);
      const existingStd = resources.master_standards.find(
        (s) => String(s.id) === initialMasterStandardId,
      );
      if (existingStd) {
        initialField = getStandardField(existingStd);
      }
    } else if (item.appraised_master_standard_id) {
      const appraisedStd = resources.master_standards.find(
        (s) => String(s.id) === String(item.appraised_master_standard_id),
      );
      if (appraisedStd) {
        initialField = inheritedField || getStandardField(appraisedStd);
        if (appraisedStd.is_valid) {
          initialMasterStandardId = String(appraisedStd.id);
        }
      }
    }
    setSelectedField(initialField);
    setShowFieldOverride(false);

    setAssignment({
      orderId: order.work_order_id,
      orderCode: order.work_order_code,
      serviceRequestItemId: item.service_request_item_id,
      device: item.device_name,
      model: item.model,
      serial: item.serial_number,
      serviceField: item.field || '',
      serviceName: item.service_name || '',
      standardCode: item.standard_code || '',
      inheritedField: inheritedField || '',
      customer: order.customer_name,
      technicianId: item.assignment?.technician?.id ? String(item.assignment.technician.id) : '',
      masterStandardId: initialMasterStandardId,
      appraisedMasterStandardId: item.appraised_master_standard_id
        ? String(item.appraised_master_standard_id)
        : '',
      scheduledStart: item.assignment?.scheduled_start
        ? toInputDateTime(item.assignment.scheduled_start)
        : toInputDateTime(defaultStart),
      scheduledEnd: item.assignment?.scheduled_end
        ? toInputDateTime(item.assignment.scheduled_end)
        : toInputDateTime(defaultEnd),
      assignmentId: item.assignment?.id || null,
      assignmentStatus: item.assignment?.status || null,
    });
  };

  const handleSelectField = (fieldId) => {
    setSelectedField(fieldId);
    // Nếu chuẩn đối chứng đã chọn không thuộc lĩnh vực mới thì reset
    if (assignment?.masterStandardId) {
      const currentStd = resources.master_standards.find(
        (s) => String(s.id) === String(assignment.masterStandardId),
      );
      if (currentStd && getStandardField(currentStd) !== fieldId) {
        setAssignment((prev) => ({ ...prev, masterStandardId: '' }));
      }
    }
  };

  const updateAssignmentField = (event) => {
    const { name, value } = event.target;
    setAssignment((current) => ({ ...current, [name]: value }));
  };

  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    title: '',
    message: '',
    confirmText: 'Xác nhận',
    confirmVariant: 'danger',
    onConfirm: null,
  });

  const closeConfirmModal = () =>
    setConfirmModal((prev) => ({ ...prev, isOpen: false }));

  // Điều hướng tuần trong bảng thời khóa biểu của modal
  const [modalWeekStart, setModalWeekStart] = useState(() => getMonday(new Date()));

  const modalWeekDays = useMemo(() => {
    const days = [];
    const dayNames = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ Nhật'];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let i = 0; i < 7; i++) {
      const d = new Date(modalWeekStart);
      d.setDate(d.getDate() + i);
      d.setHours(0, 0, 0, 0);
      const isToday = d.getTime() === today.getTime();
      const dateStr = d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
      days.push({
        index: i,
        dayName: dayNames[i],
        shortName: i === 6 ? 'CN' : `T${i + 2}`,
        date: d,
        dateStr,
        isToday,
      });
    }
    return days;
  }, [modalWeekStart]);

  const handleQuickPickDay = (dayDate) => {
    const start = new Date(dayDate);
    start.setHours(8, 30, 0, 0);
    const end = new Date(dayDate);
    end.setHours(11, 30, 0, 0);
    setAssignment((current) => ({
      ...current,
      scheduledStart: toInputDateTime(start),
      scheduledEnd: toInputDateTime(end),
    }));
  };

  // Find currently selected master standard for instant validation feedback
  const selectedStandard = useMemo(() => {
    if (!assignment?.masterStandardId) return null;
    return (
      resources.master_standards.find((s) => String(s.id) === String(assignment.masterStandardId)) ||
      null
    );
  }, [assignment?.masterStandardId, resources.master_standards]);

  // Find currently selected technician for workload and schedule inspection
  const selectedTechnician = useMemo(() => {
    if (!assignment?.technicianId) return null;
    return (
      resources.technicians.find((t) => String(t.id) === String(assignment.technicianId)) || null
    );
  }, [assignment?.technicianId, resources.technicians]);

  // Realtime Conflict Detection: Phát hiện trùng lịch KỸ THUẬT VIÊN khi xếp
  const scheduleConflict = useMemo(() => {
    if (!selectedTechnician || !assignment?.scheduledStart || !assignment?.scheduledEnd) return null;
    const newStart = new Date(assignment.scheduledStart).getTime();
    const newEnd = new Date(assignment.scheduledEnd).getTime();
    if (Number.isNaN(newStart) || Number.isNaN(newEnd) || newEnd <= newStart) return null;

    const schedules = Array.isArray(selectedTechnician.schedules) ? selectedTechnician.schedules : [];
    return (
      schedules.find((s) => {
        // Nếu là chính assignment đang được sửa thì không coi là trùng
        if (assignment.assignmentId && s.assignment_id === assignment.assignmentId) return false;
        if (s.status === 'Cancelled' || s.status === 'Completed' || s.status === 'Done') return false;
        const sStart = new Date(s.scheduled_start).getTime();
        const sEnd = new Date(s.scheduled_end).getTime();
        return newStart < sEnd && newEnd > sStart;
      }) || null
    );
  }, [
    selectedTechnician,
    assignment?.scheduledStart,
    assignment?.scheduledEnd,
    assignment?.assignmentId,
  ]);

  // Realtime Conflict Detection: Phát hiện trùng lịch THIẾT BỊ CHUẨN ĐỐI CHỨNG (Master Standard)
  const standardConflict = useMemo(() => {
    if (!selectedStandard || !assignment?.scheduledStart || !assignment?.scheduledEnd) return null;
    const newStart = new Date(assignment.scheduledStart).getTime();
    const newEnd = new Date(assignment.scheduledEnd).getTime();
    if (Number.isNaN(newStart) || Number.isNaN(newEnd) || newEnd <= newStart) return null;

    const schedules = Array.isArray(selectedStandard.schedules) ? selectedStandard.schedules : [];
    return (
      schedules.find((s) => {
        if (assignment.assignmentId && s.assignment_id === assignment.assignmentId) return false;
        if (s.status === 'Cancelled' || s.status === 'Completed' || s.status === 'Done') return false;
        const sStart = new Date(s.scheduled_start).getTime();
        const sEnd = new Date(s.scheduled_end).getTime();
        return newStart < sEnd && newEnd > sStart;
      }) || null
    );
  }, [
    selectedStandard,
    assignment?.scheduledStart,
    assignment?.scheduledEnd,
    assignment?.assignmentId,
  ]);

  const isCompletedAssignment =
    assignment?.assignmentStatus === 'Completed' || assignment?.assignmentStatus === 'Done';
  const isInProgressAssignment = assignment?.assignmentStatus === 'InProgress';

  // Technicians filtering and stats for the Technician Schedule Board
  const filteredTechnicians = useMemo(() => {
    return resources.technicians.filter((t) => {
      const matchSearch =
        !techSearch.trim() ||
        t.full_name.toLowerCase().includes(techSearch.toLowerCase()) ||
        t.email.toLowerCase().includes(techSearch.toLowerCase()) ||
        (t.phone && t.phone.includes(techSearch));
      const matchFilter =
        techFilter === 'all' || t.workload?.workload_level === techFilter;
      return matchSearch && matchFilter;
    });
  }, [resources.technicians, techSearch, techFilter]);

  const techniciansStats = useMemo(() => {
    const total = resources.technicians.length;
    let low = 0;
    let normal = 0;
    let high = 0;
    let overloaded = 0;
    for (const t of resources.technicians) {
      const lvl = t.workload?.workload_level;
      if (lvl === 'Low') low++;
      else if (lvl === 'Normal') normal++;
      else if (lvl === 'High') high++;
      else if (lvl === 'Overloaded') overloaded++;
    }
    return { total, low, normal, high, overloaded };
  }, [resources.technicians]);

  // 7 days of the selected week (Thứ Hai -> Chủ Nhật)
  const weekDays = useMemo(() => {
    const days = [];
    const dayNames = [
      'Thứ Hai',
      'Thứ Ba',
      'Thứ Tư',
      'Thứ Năm',
      'Thứ Sáu',
      'Thứ Bảy',
      'Chủ Nhật',
    ];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let i = 0; i < 7; i++) {
      const d = new Date(currentWeekStart);
      d.setDate(d.getDate() + i);
      d.setHours(0, 0, 0, 0);
      const isToday = d.getTime() === today.getTime();
      const dateStr = d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
      const fullDateStr = d.toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
      days.push({
        index: i,
        dayName: dayNames[i],
        shortName: i === 6 ? 'CN' : `T${i + 2}`,
        date: d,
        dateStr,
        fullDateStr,
        isToday,
        isWeekend: i === 5 || i === 6,
      });
    }
    return days;
  }, [currentWeekStart]);

  // Week navigation actions
  const goToPreviousWeek = () => {
    setCurrentWeekStart((prev) => {
      const d = new Date(prev);
      d.setDate(d.getDate() - 7);
      return getMonday(d);
    });
  };

  const goToNextWeek = () => {
    setCurrentWeekStart((prev) => {
      const d = new Date(prev);
      d.setDate(d.getDate() + 7);
      return getMonday(d);
    });
  };

  const goToCurrentWeek = () => {
    setCurrentWeekStart(getMonday(new Date()));
  };

  const handleDateChange = (e) => {
    if (e.target.value) {
      setCurrentWeekStart(getMonday(new Date(e.target.value)));
    }
  };

  // Total tasks across all technicians in the selected week
  const totalWeekTasks = useMemo(() => {
    let count = 0;
    for (const tech of filteredTechnicians) {
      const schedules = Array.isArray(tech.schedules) ? tech.schedules : [];
      for (const sc of schedules) {
        if (weekDays.some((w) => isAssignmentOnDay(sc, w.date))) {
          count++;
        }
      }
    }
    return count;
  }, [filteredTechnicians, weekDays]);

  // Calculate schedule duration in hours & minutes
  const scheduleDurationText = useMemo(() => {
    if (!assignment?.scheduledStart || !assignment?.scheduledEnd) return null;
    const start = new Date(assignment.scheduledStart);
    const end = new Date(assignment.scheduledEnd);
    const diffMs = end.getTime() - start.getTime();
    if (diffMs <= 0) return null;
    const diffMins = Math.floor(diffMs / 60000);
    const hours = Math.floor(diffMins / 60);
    const mins = diffMins % 60;
    return `${hours > 0 ? `${hours} giờ ` : ''}${mins > 0 ? `${mins} phút` : ''}`.trim();
  }, [assignment?.scheduledStart, assignment?.scheduledEnd]);

  // Save Assignment
  const handleSaveAssignment = async (event) => {
    event.preventDefault();
    setFormError('');

    const start = new Date(assignment.scheduledStart);
    const end = new Date(assignment.scheduledEnd);

    if (end <= start) {
      setFormError('Thời gian kết thúc phải sau thời gian bắt đầu.');
      return;
    }

    if (!selectedStandard) {
      setFormError('Vui lòng chọn chuẩn đối chứng.');
      return;
    }

    // CHECK CHUẨN CÒN HẠN
    const expiry = new Date(selectedStandard.calibration_expiry);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (!selectedStandard.is_valid || expiry < today) {
      setFormError(
        `Chuẩn "${selectedStandard.name}" đã hết hạn vào ngày ${formatDate(
          selectedStandard.calibration_expiry,
        )}. Không thể sử dụng để phân công hiệu chuẩn!`,
      );
      return;
    }

    const scheduleEndDate = new Date(end);
    scheduleEndDate.setHours(0, 0, 0, 0);
    if (expiry < scheduleEndDate) {
      setFormError(
        `Chuẩn "${selectedStandard.name}" sẽ hết hạn vào ngày ${formatDate(
          selectedStandard.calibration_expiry,
        )}, trước khi kết thúc lịch hẹn. Vui lòng chọn chuẩn có hạn dài hơn!`,
      );
      return;
    }

    if (isCompletedAssignment) {
      setFormError('Thiết bị này đã hoàn thành hiệu chuẩn, không thể chỉnh sửa phân công.');
      return;
    }

    if (scheduleConflict) {
      setFormError(
        `Không thể lưu phân công! Kỹ thuật viên "${selectedTechnician?.full_name}" đã có lịch thực hiện "${scheduleConflict.device_name}" từ ${formatSchedule(scheduleConflict.scheduled_start, scheduleConflict.scheduled_end)}. Vui lòng đổi khung giờ hoặc chọn kỹ thuật viên khác.`,
      );
      return;
    }

    if (standardConflict) {
      setFormError(
        `Không thể lưu phân công! Chuẩn đối chứng "${selectedStandard?.name}" đang được KTV "${standardConflict.technician_name}" sử dụng cho "${standardConflict.device_name}" (${standardConflict.work_order_code}) từ ${formatSchedule(standardConflict.scheduled_start, standardConflict.scheduled_end)}. Vui lòng chọn chuẩn khác hoặc đổi khung giờ!`,
      );
      return;
    }

    setSaving(true);
    try {
      await saveWorkOrderAssignmentApi({
        work_order_id: assignment.orderId,
        service_request_item_id: assignment.serviceRequestItemId,
        technician_id: Number(assignment.technicianId),
        master_standard_id: Number(assignment.masterStandardId),
        scheduled_start: start.toISOString(),
        scheduled_end: end.toISOString(),
      });

      setFeedback({
        message: `Đã phân công thành công thiết bị "${assignment.device}" trong lệnh ${assignment.orderCode}.`,
        tone: 'success',
      });
      setAssignment(null);
      scrollPageToTop('smooth');
      await loadData();
    } catch (err) {
      setFormError(err?.response?.data?.error?.message || 'Không thể lưu phân công thiết bị.');
      scrollPageToTop('smooth');
    } finally {
      setSaving(false);
    }
  };

  // Delete Assignment (Hủy phân công)
  const handleDeleteAssignment = () => {
    if (!assignment?.assignmentId) return;
    setConfirmModal({
      isOpen: true,
      title: 'Hủy phân công thiết bị',
      message: `Bạn có chắc chắn muốn hủy phân công cho thiết bị "${assignment.device}"? Thiết bị sẽ chuyển về trạng thái Chờ phân công.`,
      confirmText: 'Hủy phân công ngay',
      confirmVariant: 'danger',
      onConfirm: async () => {
        setSaving(true);
        try {
          await deleteWorkOrderAssignmentApi(assignment.assignmentId);
          setFeedback({
            message: `Đã hủy phân công cho thiết bị "${assignment.device}".`,
            tone: 'success',
          });
          setAssignment(null);
          closeConfirmModal();
          scrollPageToTop('smooth');
          await loadData();
        } catch (err) {
          setFormError(err?.response?.data?.error?.message || 'Không thể hủy phân công.');
        } finally {
          setSaving(false);
        }
      },
    });
  };

  // ═════════════════════════════════════════════════════════════════════════
  // MÀN HÌNH RIÊNG BIỆT: ĐIỀU PHỐI & PHÂN CÔNG THIẾT BỊ (FULL SCREEN VIEW)
  // ═════════════════════════════════════════════════════════════════════════
  if (assignment) {
    return (
      <div className="operations-page reviewer-page assignment-fullscreen-page" style={{ paddingBottom: '60px' }}>
        {/* Top Back Navigation & Status Bar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '8px 0 20px' }}>
          <button
            className="button button-secondary"
            onClick={() => setAssignment(null)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              fontWeight: 600,
              fontSize: '0.88rem',
              padding: '9px 16px',
            }}
            type="button"
          >
            ← Quay lại danh sách điều phối
          </button>

          <div style={{ display: 'flex', gap: '10px' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 14px',
                borderRadius: '20px',
                background: assignment.assignmentId ? '#e0f2fe' : '#fef3c7',
                color: assignment.assignmentId ? '#0369a1' : '#b45309',
                fontSize: '0.82rem',
                fontWeight: 700,
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: assignment.assignmentId ? '#0284c7' : '#f59e0b',
                }}
              />
              {assignment.assignmentId ? 'Thiết bị đã có phân công' : 'Thiết bị chờ phân công'}
            </span>
          </div>
        </div>

        {/* Header Card: Thông tin Work Order & Thiết bị */}
        <div
          style={{
            background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
            color: '#fff',
            borderRadius: '16px',
            padding: '24px 28px',
            marginBottom: '26px',
            boxShadow: '0 4px 16px rgba(15, 23, 42, 0.12)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '20px',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
              <span
                style={{
                  background: 'rgba(56, 189, 248, 0.2)',
                  color: '#38bdf8',
                  padding: '4px 10px',
                  borderRadius: '6px',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  letterSpacing: '0.05em',
                }}
              >
                WORK ORDER #{assignment.orderCode}
              </span>
              <span style={{ color: '#94a3b8', fontSize: '0.85rem' }}>Khách hàng:</span>
              <strong style={{ color: '#f1f5f9', fontSize: '0.92rem' }}>{assignment.customer}</strong>
            </div>

            <h1
              style={{
                fontSize: '1.65rem',
                fontWeight: 800,
                margin: '6px 0 10px',
                color: '#ffffff',
                letterSpacing: '-0.02em',
              }}
            >
              {assignment.device}
            </h1>

            <div style={{ display: 'flex', gap: '20px', color: '#cbd5e1', fontSize: '0.85rem', flexWrap: 'wrap' }}>
              <span>
                Model: <strong style={{ color: '#fff' }}>{assignment.model || '—'}</strong>
              </span>
              <span>•</span>
              <span>
                Số Serial: <strong style={{ color: '#fff' }}>{assignment.serial || '—'}</strong>
              </span>
              <span>•</span>
              <span>
                {assignment.inheritedField ? 'Lĩnh vực (kế thừa từ Thẩm định): ' : 'Lĩnh vực đo đề xuất: '}
                <strong style={{ color: '#38bdf8' }}>
                  {assignment.inheritedField ||
                    detectFieldForDevice(assignment.device, assignment.model, assignment.serviceField)}
                </strong>
              </span>
              {assignment.standardCode && (
                <>
                  <span>•</span>
                  <span>
                    Quy trình:{' '}
                    <strong style={{ color: '#fff' }}>
                      {assignment.standardCode}
                      {assignment.serviceName ? ` (${assignment.serviceName})` : ''}
                    </strong>
                  </span>
                </>
              )}
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginBottom: '4px' }}>
              Trạng thái điều phối:
            </div>
            <div
              style={{
                fontSize: '1.1rem',
                fontWeight: 700,
                color: assignment.assignmentId ? '#4ade80' : '#fbbf24',
              }}
            >
              {assignment.assignmentId ? 'ĐÃ ĐƯỢC ĐIỀU PHỐI' : 'CHỜ PHÂN CÔNG'}
            </div>
          </div>
        </div>

        {/* 2-Column Responsive Layout */}
        <form className="assignment-form" onSubmit={handleSaveAssignment}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(480px, 1.1fr) minmax(440px, 0.9fr)',
              gap: '28px',
              alignItems: 'start',
            }}
          >
            {/* ── CỘT TRÁI: FORM ĐIỀU PHỐI (KTV, LĨNH VỰC -> CHUẨN, LỊCH HẸN) ── */}
            <div
              style={{
                background: '#ffffff',
                border: '1.5px solid #e2e8f0',
                borderRadius: '16px',
                padding: '26px 28px',
                boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
              }}
            >
              <h2
                style={{
                  fontSize: '1.15rem',
                  fontWeight: 700,
                  color: '#0f172a',
                  marginBottom: '20px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <span>📋</span> Thiết lập điều phối đo kiểm
              </h2>

              {/* 1. KỸ THUẬT VIÊN PHỤ TRÁCH */}
              <div style={{ marginBottom: '24px' }}>
                <label
                  htmlFor="assignee"
                  style={{
                    fontWeight: 700,
                    fontSize: '0.9rem',
                    display: 'block',
                    marginBottom: '8px',
                    color: '#1e293b',
                  }}
                >
                  1. Kỹ thuật viên phụ trách <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <select
                  disabled={isCompletedAssignment || isInProgressAssignment}
                  id="assignee"
                  name="technicianId"
                  onChange={updateAssignmentField}
                  required
                  style={{
                    width: '100%',
                    padding: '11px 14px',
                    borderRadius: '10px',
                    border: '1.5px solid #cbd5e1',
                    fontSize: '0.92rem',
                    background: isCompletedAssignment || isInProgressAssignment ? '#f1f5f9' : '#f8fafc',
                    color: '#0f172a',
                    fontWeight: 500,
                    cursor: isCompletedAssignment || isInProgressAssignment ? 'not-allowed' : 'pointer',
                  }}
                  value={assignment.technicianId}
                >
                  <option value="">-- Chọn kỹ thuật viên phụ trách --</option>
                  {resources.technicians.map((t) => (
                    <option key={t.id} value={String(t.id)}>
                      {t.full_name} ({t.role_name}){' '}
                      {t.workload?.workload_text ? `[${t.workload.workload_text}]` : ''}
                    </option>
                  ))}
                </select>

                {selectedTechnician && (
                  <div
                    style={{
                      marginTop: '10px',
                      padding: '10px 14px',
                      borderRadius: '8px',
                      background: '#f0f9ff',
                      border: '1px solid #bae6fd',
                      fontSize: '0.82rem',
                      color: '#0369a1',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      Email: <strong>{selectedTechnician.email}</strong> · SĐT:{' '}
                      <strong>{selectedTechnician.phone || 'Chưa cập nhật'}</strong>
                    </div>
                    {selectedTechnician.workload?.active_count !== undefined && (
                      <span style={{ fontWeight: 600 }}>
                        Đang phụ trách:{' '}
                        <strong>{selectedTechnician.workload.active_count}</strong> thiết bị
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* 2. CHUẨN ĐỐI CHỨNG (TỰ ĐỘNG KẾ THỪA LĨNH VỰC TỪ BƯỚC THẨM ĐỊNH KỸ THUẬT) */}
              <div
                style={{
                  marginBottom: '24px',
                  padding: '18px 20px',
                  background: '#f8fafc',
                  border: '1.5px solid #e2e8f0',
                  borderRadius: '12px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '8px',
                    flexWrap: 'wrap',
                    marginBottom: '10px',
                  }}
                >
                  <label
                    style={{
                      fontWeight: 700,
                      fontSize: '0.9rem',
                      margin: 0,
                      color: '#1e293b',
                    }}
                  >
                    2. Chuẩn đối chứng (Master Standard – ISO/IEC 17025){' '}
                    <span style={{ color: '#dc2626' }}>*</span>
                  </label>

                  {assignment.inheritedField && !isCompletedAssignment && !isInProgressAssignment && (
                    <button
                      onClick={() => setShowFieldOverride((prev) => !prev)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#0284c7',
                        fontSize: '0.76rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        textDecoration: 'underline',
                        padding: 0,
                      }}
                      type="button"
                    >
                      {showFieldOverride ? 'Ẩn bộ chọn lĩnh vực' : 'Đổi lĩnh vực khác'}
                    </button>
                  )}
                </div>

                {/* Banner hiển thị lĩnh vực đã tự động kế thừa từ bước Thẩm định */}
                {assignment.inheritedField && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '8px',
                      padding: '10px 12px',
                      marginBottom: '14px',
                      borderRadius: '8px',
                      background: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      fontSize: '0.8rem',
                      color: '#1e3a8a',
                    }}
                  >
                    <div>
                    
                      <strong>
                        {STANDARD_FIELDS.find((f) => f.id === selectedField)?.icon || '🔬'}{' '}
                        {selectedField}
                      </strong>
                      {assignment.standardCode && (
                        <span style={{ color: '#475569', marginLeft: '6px' }}>
                          ({assignment.standardCode})
                        </span>
                      )}
                    </div>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        color: '#0284c7',
                        background: '#ffffff',
                        padding: '2px 8px',
                        borderRadius: '999px',
                        border: '1px solid #bae6fd',
                      }}
                    >
                      {currentFieldStandards.length} chuẩn phù hợp
                    </span>
                  </div>
                )}

                {/* Chỉ hiện lưới 6 nút chọn lĩnh vực khi thiết bị chưa có lĩnh vực thẩm định hoặc người dùng chủ động bấm "Đổi lĩnh vực khác" */}
                {(!assignment.inheritedField || showFieldOverride) && (
                  <>
                    <p style={{ fontSize: '0.78rem', color: '#64748b', margin: '0 0 10px' }}>
                      {assignment.inheritedField
                        ? 'Chọn lĩnh vực khác nếu cần dùng chuẩn đối chứng chéo lĩnh vực:'
                        : 'Chọn lĩnh vực đo lường để lọc danh sách Chuẩn đối chứng:'}
                    </p>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, 1fr)',
                        gap: '8px',
                        marginBottom: '16px',
                      }}
                    >
                      {STANDARD_FIELDS.map((f) => {
                        const count = (standardsByField[f.id] || []).length;
                        const isSelected = selectedField === f.id;
                        return (
                          <button
                            disabled={isCompletedAssignment || isInProgressAssignment}
                            key={f.id}
                            onClick={() => handleSelectField(f.id)}
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              padding: '10px 8px',
                              borderRadius: '8px',
                              border: isSelected ? '2px solid #0284c7' : '1px solid #cbd5e1',
                              background: isSelected ? '#e0f2fe' : '#ffffff',
                              color: isSelected ? '#0369a1' : '#334155',
                              cursor:
                                isCompletedAssignment || isInProgressAssignment
                                  ? 'not-allowed'
                                  : 'pointer',
                              opacity: isCompletedAssignment || isInProgressAssignment ? 0.65 : 1,
                              transition: 'all 0.15s ease',
                              textAlign: 'center',
                            }}
                            type="button"
                          >
                            <span style={{ fontSize: '1.3rem', marginBottom: '2px' }}>{f.icon}</span>
                            <span
                              style={{
                                fontSize: '0.78rem',
                                fontWeight: isSelected ? 700 : 600,
                                lineHeight: 1.2,
                              }}
                            >
                              {f.label}
                            </span>
                            <span
                              style={{
                                fontSize: '0.68rem',
                                color: isSelected ? '#0284c7' : '#94a3b8',
                                marginTop: '3px',
                              }}
                            >
                              {count} chuẩn
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}

                {/* Dropdown Chuẩn đối chứng (CHỈ HIỂN THỊ CHUẨN THUỘC LĨNH VỰC ĐÃ CHỌN) */}
                <div>
                  <label
                    htmlFor="standard"
                    style={{
                      fontWeight: 700,
                      fontSize: '0.86rem',
                      display: 'block',
                      marginBottom: '6px',
                      color: '#1e293b',
                    }}
                  >
                    Chuẩn đối chứng thuộc lĩnh vực "{selectedField}":{' '}
                    <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <select
                    disabled={isCompletedAssignment || isInProgressAssignment}
                    id="standard"
                    name="masterStandardId"
                    onChange={updateAssignmentField}
                    required
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1.5px solid #cbd5e1',
                      fontSize: '0.88rem',
                      background: isCompletedAssignment || isInProgressAssignment ? '#f1f5f9' : '#ffffff',
                      color: '#0f172a',
                      cursor: isCompletedAssignment || isInProgressAssignment ? 'not-allowed' : 'pointer',
                    }}
                    value={assignment.masterStandardId}
                  >
                    <option value="">
                      --{' '}
                      {currentFieldStandards.length > 0
                        ? `Chọn chuẩn đối chứng (${currentFieldStandards.length} chuẩn có sẵn)`
                        : 'Không có chuẩn nào trong lĩnh vực này'}{' '}
                      --
                    </option>
                    {currentFieldStandards.map((s) => (
                      <option
                        disabled={!s.is_valid}
                        key={s.id}
                        style={{ color: s.is_valid ? '#0f172a' : '#94a3b8' }}
                        value={String(s.id)}
                      >
                        {s.name} (SN: {s.serial_number}) · Cấp {s.accuracy_class} —{' '}
                        {s.is_valid
                          ? `[Còn hạn đến ${formatDate(s.calibration_expiry)}]`
                          : `[HẾT HẠN từ ${formatDate(s.calibration_expiry)}]`}
                      </option>
                    ))}
                  </select>

                  {/* Standard Expiry Banner */}
                  {selectedStandard && (
                    <div
                      style={{
                        marginTop: '10px',
                        padding: '12px 14px',
                        borderRadius: '8px',
                        background: selectedStandard.is_valid ? '#f0fdf4' : '#fef2f2',
                        border: `1px solid ${selectedStandard.is_valid ? '#bbf7d0' : '#fecaca'}`,
                        fontSize: '0.82rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div>
                        <strong>{selectedStandard.name}</strong> (SN: {selectedStandard.serial_number})
                        <div style={{ color: '#475569', marginTop: '2px', fontSize: '0.78rem' }}>
                          Cấp chính xác: <strong>{selectedStandard.accuracy_class}</strong>
                        </div>
                      </div>
                      <span
                        style={{
                          fontWeight: 700,
                          color: selectedStandard.is_valid ? '#166534' : '#991b1b',
                          background: selectedStandard.is_valid ? '#dcfce7' : '#fee2e2',
                          padding: '4px 10px',
                          borderRadius: '6px',
                          fontSize: '0.78rem',
                        }}
                      >
                        {selectedStandard.is_valid
                          ? `✓ Còn ${selectedStandard.days_remaining} ngày (Hết hạn: ${formatDate(
                              selectedStandard.calibration_expiry,
                            )})`
                          : `✕ ĐÃ HẾT HẠN từ ${formatDate(selectedStandard.calibration_expiry)}`}
                      </span>
                    </div>
                  )}

                  {selectedStandard &&
                    Array.isArray(selectedStandard.reference_documents) &&
                    selectedStandard.reference_documents.length > 0 && (
                      <div style={{ marginTop: '8px' }}>
                        <button
                          onClick={() => setStandardDocViewerOpen(true)}
                          style={{
                            background: '#eff6ff',
                            color: '#1d4ed8',
                            border: '1px solid #bfdbfe',
                            borderRadius: '7px',
                            padding: '5px 11px',
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                          type="button"
                        >
                          📄 Xem trực tiếp tài liệu &amp; chứng nhận chuẩn ({selectedStandard.reference_documents.length})
                        </button>
                      </div>
                    )}

                  {assignment.appraisedMasterStandardId &&
                    String(assignment.masterStandardId) === String(assignment.appraisedMasterStandardId) && (
                      <div
                        style={{
                          marginTop: '8px',
                          fontSize: '0.76rem',
                          color: '#0369a1',
                          fontWeight: 600,
                        }}
                      >
                        ✓ Đã tự động kế thừa Chuẩn đối chứng được chỉ định từ bước Thẩm định kỹ thuật.
                      </div>
                    )}

                  {/* Master Standard Schedule Conflict Alert */}
                  {standardConflict && (
                    <div className="conflict-alert" role="alert" style={{ marginTop: '12px' }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                        <span style={{ fontSize: '1.3rem', lineHeight: 1 }}>⚠️</span>
                        <div>
                          <strong style={{ color: '#991b1b', fontSize: '0.86rem' }}>
                            CẢNH BÁO TRÙNG LỊCH THIẾT BỊ CHUẨN ĐỐI CHỨNG!
                          </strong>
                          <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: '#7f1d1d', lineHeight: 1.45 }}>
                            Chuẩn <strong>"{selectedStandard?.name}"</strong> (SN: {selectedStandard?.serial_number}) đã được gán cho KTV{' '}
                            <strong>{standardConflict.technician_name}</strong> đo thiết bị{' '}
                            <strong>"{standardConflict.device_name}"</strong> ({standardConflict.work_order_code}) vào khoảng:
                          </p>
                          <div
                            style={{
                              marginTop: '5px',
                              fontWeight: 700,
                              color: '#991b1b',
                              fontSize: '0.84rem',
                            }}
                          >
                            🕒 {formatSchedule(standardConflict.scheduled_start, standardConflict.scheduled_end)}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* 3. LỊCH HẸN ĐO KIỂM */}
              <div style={{ marginBottom: '24px' }}>
                <label
                  style={{
                    fontWeight: 700,
                    fontSize: '0.9rem',
                    display: 'block',
                    marginBottom: '8px',
                    color: '#1e293b',
                  }}
                >
                  3. Lịch hẹn thực hiện đo kiểm <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <div className="form-grid-two">
                  <div>
                    <span
                      style={{
                        fontSize: '0.78rem',
                        color: '#64748b',
                        display: 'block',
                        marginBottom: '4px',
                      }}
                    >
                      Thời gian bắt đầu:
                    </span>
                    <input
                      disabled={isCompletedAssignment}
                      id="scheduled-start"
                      name="scheduledStart"
                      onChange={updateAssignmentField}
                      required
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        borderRadius: '8px',
                        border: '1.5px solid #cbd5e1',
                        fontSize: '0.88rem',
                        background: isCompletedAssignment ? '#f1f5f9' : '#ffffff',
                      }}
                      type="datetime-local"
                      value={assignment.scheduledStart}
                    />
                  </div>
                  <div>
                    <span
                      style={{
                        fontSize: '0.78rem',
                        color: '#64748b',
                        display: 'block',
                        marginBottom: '4px',
                      }}
                    >
                      Thời gian kết thúc:
                    </span>
                    <input
                      disabled={isCompletedAssignment}
                      id="scheduled-end"
                      name="scheduledEnd"
                      onChange={updateAssignmentField}
                      required
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        borderRadius: '8px',
                        border: '1.5px solid #cbd5e1',
                        fontSize: '0.88rem',
                        background: isCompletedAssignment ? '#f1f5f9' : '#ffffff',
                      }}
                      type="datetime-local"
                      value={assignment.scheduledEnd}
                    />
                  </div>
                </div>

                {scheduleDurationText && (
                  <div
                    style={{
                      marginTop: '10px',
                      fontSize: '0.8rem',
                      color: '#0369a1',
                      background: '#f0f9ff',
                      padding: '6px 12px',
                      borderRadius: '6px',
                      display: 'inline-block',
                      border: '1px solid #bae6fd',
                    }}
                  >
                    ⏱ Thời lượng đo kiểm dự kiến: <strong>{scheduleDurationText}</strong>
                  </div>
                )}

                {/* Conflict Alert */}
                {scheduleConflict && (
                  <div className="conflict-alert" role="alert" style={{ marginTop: '14px' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                      <span style={{ fontSize: '1.3rem', lineHeight: 1 }}>⚠️</span>
                      <div>
                        <strong style={{ color: '#991b1b', fontSize: '0.86rem' }}>
                          CẢNH BÁO TRÙNG LỊCH KỸ THUẬT VIÊN!
                        </strong>
                        <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: '#7f1d1d', lineHeight: 1.45 }}>
                          KTV <strong>{selectedTechnician.full_name}</strong> đã có lịch thực hiện thiết bị{' '}
                          <strong>"{scheduleConflict.device_name}"</strong> (
                          {scheduleConflict.work_order_code}) vào khoảng:
                        </p>
                        <div
                          style={{
                            marginTop: '5px',
                            fontWeight: 700,
                            color: '#991b1b',
                            fontSize: '0.84rem',
                          }}
                        >
                          🕒 {formatSchedule(scheduleConflict.scheduled_start, scheduleConflict.scheduled_end)}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {formError && (
                <p
                  className="inline-error"
                  role="alert"
                  style={{ marginTop: '14px', padding: '10px 14px', borderRadius: '8px' }}
                >
                  {formError}
                </p>
              )}

              {(isCompletedAssignment || isInProgressAssignment) && (
                <div
                  style={{
                    marginTop: '14px',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    background: isCompletedAssignment ? '#f0fdf4' : '#fffbeb',
                    border: `1px solid ${isCompletedAssignment ? '#bbf7d0' : '#fde68a'}`,
                    color: isCompletedAssignment ? '#166534' : '#92400e',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                  }}
                >
                  {isCompletedAssignment
                    ? '🔒 Thiết bị này đã hoàn thành hiệu chuẩn — hồ sơ phân công đã được khóa, không thể chỉnh sửa hoặc hủy.'
                    : '🔒 Kỹ thuật viên đang thực hiện đo kiểm — không thể đổi KTV, đổi Chuẩn đối chứng hoặc hủy phân công này.'}
                </div>
              )}

              {/* Actions Footer */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginTop: '28px',
                  paddingTop: '20px',
                  borderTop: '1px solid #e2e8f0',
                }}
              >
                <div>
                  {assignment.assignmentId && !isCompletedAssignment && !isInProgressAssignment && (
                    <button
                      className="button"
                      disabled={saving}
                      onClick={handleDeleteAssignment}
                      style={{
                        background: '#fff1f2',
                        borderColor: '#fecdd3',
                        color: '#e11d48',
                        fontSize: '0.85rem',
                        fontWeight: 600,
                        padding: '9px 16px',
                      }}
                      type="button"
                    >
                      Hủy phân công này
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '12px' }}>
                  <button
                    className="button button-secondary"
                    disabled={saving}
                    onClick={() => setAssignment(null)}
                    style={{ padding: '9px 18px', fontSize: '0.88rem' }}
                    type="button"
                  >
                    {isCompletedAssignment ? 'Quay lại' : 'Hủy bỏ'}
                  </button>
                  {!isCompletedAssignment && (
                    <button
                      className="button button-primary"
                      disabled={saving || Boolean(scheduleConflict) || Boolean(standardConflict)}
                      style={{ fontWeight: 700, padding: '9px 24px', fontSize: '0.88rem' }}
                      title={
                        scheduleConflict
                          ? 'Không thể lưu do trùng lịch Kỹ thuật viên'
                          : standardConflict
                            ? 'Không thể lưu do trùng lịch Thiết bị chuẩn đối chứng'
                            : 'Lưu phân công'
                      }
                      type="submit"
                    >
                      {saving ? 'Đang lưu...' : 'Lưu phân công'}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* ── CỘT PHẢI: THỜI KHÓA BIỂU CỦA KỸ THUẬT VIÊN (ĐẦY ĐỦ, THOÁNG ĐÃNG) ── */}
            <div
              style={{
                background: '#ffffff',
                border: '1.5px solid #e2e8f0',
                borderRadius: '16px',
                padding: '24px',
                boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
                position: 'sticky',
                top: '20px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '16px',
                  borderBottom: '1px solid #e2e8f0',
                  paddingBottom: '12px',
                }}
              >
                <div>
                  <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>
                    🗓️ Thời khóa biểu của KTV {selectedTechnician ? selectedTechnician.full_name : ''}
                  </h3>
                  <p style={{ margin: '3px 0 0', fontSize: '0.78rem', color: '#64748b' }}>
                    Bấm "+ Chọn ngày này" để thiết lập ca làm việc nhanh vào ngày mong muốn
                  </p>
                </div>

                {selectedTechnician && (
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      onClick={() => {
                        const d = new Date(modalWeekStart);
                        d.setDate(d.getDate() - 7);
                        setModalWeekStart(getMonday(d));
                      }}
                      style={{
                        padding: '5px 10px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        background: '#fff',
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                        fontWeight: 600,
                      }}
                      type="button"
                    >
                      ← Tuần trước
                    </button>
                    <button
                      onClick={() => setModalWeekStart(getMonday(new Date()))}
                      style={{
                        padding: '5px 10px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        background: '#fff',
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                        fontWeight: 600,
                      }}
                      type="button"
                    >
                      Tuần này
                    </button>
                    <button
                      onClick={() => {
                        const d = new Date(modalWeekStart);
                        d.setDate(d.getDate() + 7);
                        setModalWeekStart(getMonday(d));
                      }}
                      style={{
                        padding: '5px 10px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        background: '#fff',
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                        fontWeight: 600,
                      }}
                      type="button"
                    >
                      Tuần sau →
                    </button>
                  </div>
                )}
              </div>

              {selectedTechnician ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {modalWeekDays.map((day) => {
                    const schedulesOnDay = (selectedTechnician.schedules || []).filter((sc) =>
                      isAssignmentOnDay(sc, day.date),
                    );

                    return (
                      <div
                        key={day.index}
                        style={{
                          background: day.isToday ? '#f0f9ff' : '#f8fafc',
                          border: `1.5px solid ${day.isToday ? '#7dd3fc' : '#e2e8f0'}`,
                          borderRadius: '10px',
                          padding: '10px 14px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <strong style={{ fontSize: '0.88rem', color: day.isToday ? '#0369a1' : '#1e293b' }}>
                              {day.dayName} ({day.dateStr})
                            </strong>
                            {day.isToday && (
                              <span
                                style={{
                                  marginLeft: '8px',
                                  fontSize: '0.72rem',
                                  background: '#0284c7',
                                  color: '#fff',
                                  padding: '2px 7px',
                                  borderRadius: '4px',
                                  fontWeight: 700,
                                }}
                              >
                                Hôm nay
                              </span>
                            )}
                          </div>

                          <button
                            onClick={() => handleQuickPickDay(day.date)}
                            style={{
                              border: 'none',
                              background: '#e0f2fe',
                              color: '#0369a1',
                              fontSize: '0.76rem',
                              padding: '4px 10px',
                              borderRadius: '6px',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                            title="Đặt khung giờ phân công vào ngày này (08:30 - 11:30)"
                            type="button"
                          >
                            + Chọn ngày này (08:30 - 11:30)
                          </button>
                        </div>

                        {schedulesOnDay.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            {schedulesOnDay.map((sc) => (
                              <div
                                key={sc.assignment_id}
                                style={{
                                  padding: '6px 10px',
                                  borderRadius: '6px',
                                  background:
                                    sc.status === 'Completed'
                                      ? '#f0fdf4'
                                      : sc.status === 'InProgress'
                                        ? '#fefce8'
                                        : '#ffffff',
                                  border: '1px solid #cbd5e1',
                                  fontSize: '0.78rem',
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                }}
                              >
                                <div>
                                  <span style={{ fontWeight: 700, color: '#0284c7' }}>
                                    {formatTimeRange(sc.scheduled_start, sc.scheduled_end)}
                                  </span>
                                  <span style={{ margin: '0 6px', color: '#94a3b8' }}>·</span>
                                  <strong>{sc.device_name}</strong>
                                  <span style={{ color: '#64748b', marginLeft: '4px' }}>
                                    ({sc.work_order_code})
                                  </span>
                                </div>
                                <span
                                  style={{
                                    fontSize: '0.7rem',
                                    fontWeight: 700,
                                    padding: '2px 7px',
                                    borderRadius: '4px',
                                    background:
                                      sc.status === 'Completed'
                                        ? '#dcfce7'
                                        : sc.status === 'InProgress'
                                          ? '#fef08a'
                                          : '#e0f2fe',
                                    color:
                                      sc.status === 'Completed'
                                        ? '#166534'
                                        : sc.status === 'InProgress'
                                          ? '#854d0e'
                                          : '#0369a1',
                                  }}
                                >
                                  {sc.status === 'Completed'
                                    ? 'Hoàn thành'
                                    : sc.status === 'InProgress'
                                      ? 'Đang đo'
                                      : 'Đã gán'}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div
                            style={{
                              fontSize: '0.78rem',
                              color: '#16a34a',
                              fontStyle: 'italic',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '5px',
                            }}
                          >
                            <span>✓</span> Trống lịch cả ngày — Sẵn sàng nhận việc
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#64748b',
                    textAlign: 'center',
                    padding: '50px 20px',
                    fontSize: '0.9rem',
                    background: '#f8fafc',
                    borderRadius: '12px',
                    border: '1px dashed #cbd5e1',
                  }}
                >
                  <span style={{ fontSize: '2.5rem', marginBottom: '12px' }}>👈</span>
                  <p style={{ margin: 0, fontWeight: 700, color: '#1e293b' }}>
                    Vui lòng chọn Kỹ thuật viên ở cột bên trái
                  </p>
                  <p style={{ margin: '6px 0 0', fontSize: '0.8rem', color: '#94a3b8', maxWidth: '280px' }}>
                    Thời khóa biểu tuần và các ca làm việc của KTV sẽ hiển thị trực tiếp tại đây để tránh
                    xếp trùng lịch.
                  </p>
                </div>
              )}
            </div>
          </div>
        </form>

        {/* Modal confirm hủy phân công */}
        <ConfirmModal
          busy={saving}
          confirmText={confirmModal.confirmText}
          confirmVariant={confirmModal.confirmVariant}
          isOpen={confirmModal.isOpen}
          message={confirmModal.message}
          onCancel={closeConfirmModal}
          onConfirm={confirmModal.onConfirm}
          title={confirmModal.title}
        />

        {/* Modal xem trực tiếp tài liệu của Chuẩn đối chứng */}
        <DocumentViewerModal
          documents={selectedStandard?.reference_documents || []}
          isOpen={standardDocViewerOpen}
          onClose={() => setStandardDocViewerOpen(false)}
          subtitle={
            selectedStandard
              ? `SN: ${selectedStandard.serial_number} · Cấp chính xác: ${selectedStandard.accuracy_class || '—'}`
              : ''
          }
          title={
            selectedStandard
              ? `Tài liệu chuẩn đối chứng: ${selectedStandard.name}`
              : 'Tài liệu chuẩn đối chứng'
          }
        />
      </div>
    );
  }

  return (
    <div className="operations-page reviewer-page">
      {/* ─── Heading ────────────────────────────────────────────── */}
      <div className="operations-heading">
        <div>
          <p className="eyebrow">ĐIỀU PHỐI KỸ THUẬT</p>
          <h1>Phân công theo từng thiết bị</h1>
          <p className="operations-subtitle">
            Chỉ định kỹ thuật viên phụ trách, kiểm tra chuẩn đối chứng còn hạn và ấn định lịch hẹn đo kiểm cho từng thiết bị trong Work Order.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <button
            className="filter-chip"
            onClick={loadData}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
            title="Tải lại dữ liệu"
            type="button"
          >
            <span>↻</span> Làm mới
          </button>
        </div>
      </div>

      {/* ─── Feedback Toast / Alert ─────────────────────────────── */}
      <AnimatePresence>
        {feedback && (
          <motion.div
            animate={{ opacity: 1, y: 0 }}
            className={`reviewer-feedback ${feedback.tone}`}
            exit={{ opacity: 0, y: -4 }}
            initial={{ opacity: 0, y: -6 }}
            style={{
              padding: '12px 18px',
              borderRadius: '8px',
              background: feedback.tone === 'success' ? '#f0fdf4' : '#fef2f2',
              color: feedback.tone === 'success' ? '#15803d' : '#b91c1c',
              border: `1px solid ${feedback.tone === 'success' ? '#bbf7d0' : '#fecaca'}`,
              marginBottom: '18px',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              fontSize: '0.82rem',
              fontWeight: 600,
            }}
          >
            <span aria-hidden="true" className="reviewer-feedback-icon">
              {feedback.tone === 'error' ? '!' : '✓'}
            </span>
            <div className="reviewer-feedback-text" style={{ flex: 1, minWidth: 0 }}>
              {feedback.message}
            </div>
            <button
              aria-label="Đóng"
              onClick={() => setFeedback(null)}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                fontSize: '1.1rem',
                color: 'inherit',
                marginLeft: 'auto',
                lineHeight: 1,
              }}
              type="button"
            >
              ×
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── View Mode Switcher ─────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px', flexWrap: 'wrap', gap: '10px' }}>
        <div className="view-mode-tabs">
          <button
            className={`view-mode-tab ${viewMode === 'orders' ? 'active' : ''}`}
            onClick={() => setViewMode('orders')}
            type="button"
          >
            📋 Phân công theo Lệnh ({summary.total_devices} thiết bị)
          </button>
          <button
            className={`view-mode-tab ${viewMode === 'technicians' ? 'active' : ''}`}
            onClick={() => setViewMode('technicians')}
            type="button"
          >
            🗓️ Lịch trình &amp; Tải Kỹ thuật viên ({resources.technicians.length} KTV)
          </button>
        </div>
      </div>

      {viewMode === 'orders' ? (
        <>
          {/* ─── Stats Cards for Work Orders ────────────────────────── */}
          <div className="operations-stats">
            <article className="stat-card" onClick={() => setFilter('all')} style={{ cursor: 'pointer' }}>
              <span aria-hidden="true" className="stat-icon blue">
                ▤
              </span>
              <div>
                <span>Tổng thiết bị</span>
                <strong>{summary.total_devices}</strong>
              </div>
              <small>Trong các lệnh cần xử lý</small>
            </article>

            <article className="stat-card" onClick={() => setFilter('unassigned')} style={{ cursor: 'pointer' }}>
              <span aria-hidden="true" className="stat-icon amber">
                ◷
              </span>
              <div>
                <span>Chờ phân công</span>
                <strong style={{ color: '#d97706' }}>{summary.unassigned_devices}</strong>
              </div>
              <small>Chưa chỉ định KTV / Chuẩn</small>
            </article>

            <article className="stat-card" onClick={() => setFilter('assigned')} style={{ cursor: 'pointer' }}>
              <span aria-hidden="true" className="stat-icon green">
                ✓
              </span>
              <div>
                <span>Đã phân công</span>
                <strong style={{ color: '#16a34a' }}>{summary.assigned_devices}</strong>
              </div>
              <small>Đã có KTV & Lịch hẹn</small>
            </article>
          </div>

          {/* ─── Main Work Panel ────────────────────────────────────── */}
          <section className="work-panel">
        <div className="panel-toolbar">
          <div>
            <h2>Work Order & Hạng mục thiết bị</h2>
            <p>
              {filteredOrders.length} Work Order · {filteredOrders.reduce((sum, o) => sum + o.items.length, 0)} thiết bị phù hợp
            </p>
          </div>
          <label className="search-field">
            <span aria-hidden="true">⌕</span>
            <input
              aria-label="Tìm Work Order, khách hàng hoặc thiết bị"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Tìm mã lệnh, khách hàng, thiết bị, serial, KTV..."
              value={search}
            />
          </label>
        </div>

        {/* Filter Chips */}
        <div aria-label="Lọc thiết bị" className="filter-row">
          {[
            ['all', 'Tất cả thiết bị'],
            ['unassigned', 'Chờ phân công'],
            ['assigned', 'Đã phân công'],
          ].map(([value, label]) => (
            <button
              aria-pressed={filter === value}
              className={`filter-chip${filter === value ? ' selected' : ''}`}
              key={value}
              onClick={() => setFilter(value)}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>

        {/* Work Orders List */}
        {loading ? (
          <div style={{ padding: '48px', textAlign: 'center', color: '#64748b' }}>
            Đang tải danh sách thiết bị và tiến độ phân công...
          </div>
        ) : error ? (
          <div style={{ padding: '36px', textAlign: 'center', color: '#dc2626' }}>
            {error}
            <div style={{ marginTop: '12px' }}>
              <button className="button button-secondary" onClick={loadData} type="button">
                Thử lại
              </button>
            </div>
          </div>
        ) : filteredOrders.length ? (
          <div className="work-order-list">
            {filteredOrders.map((order) => (
              <article className="work-order-card" key={order.work_order_id}>
                {/* Work Order Header */}
                <div className="work-order-heading">
                  <div className="work-order-id">
                    <span aria-hidden="true" className="order-mark">
                      WO
                    </span>
                    <div>
                      <strong style={{ fontSize: '0.92rem' }}>{order.work_order_code}</strong>
                      <span style={{ fontSize: '0.76rem', color: '#64748b' }}>{order.customer_name}</span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span
                      style={{
                        padding: '3px 8px',
                        borderRadius: '12px',
                        fontSize: '0.67rem',
                        fontWeight: 700,
                        background: order.location_type === 'In-lab' ? '#eef7ee' : '#fdf3e7',
                        color: order.location_type === 'In-lab' ? '#2e7d32' : '#b25e09',
                      }}
                    >
                      {order.location_type === 'In-lab' ? 'Lab ISOCAL' : 'Tại hiện trường'}
                    </span>
                    <span
                      className={`priority-tag ${
                        order.priority === 'Ưu tiên' ? 'priority-high' : ''
                      }`}
                    >
                      {order.priority}
                    </span>
                  </div>
                </div>

                {/* Table of Devices */}
                <div className="assignment-table">
                  <div className="assignment-table-head">
                    <span>Thiết bị & Dịch vụ</span>
                    <span>Kỹ thuật viên</span>
                    <span>Chuẩn đối chứng</span>
                    <span>Lịch hẹn đo kiểm</span>
                    <span aria-label="Thao tác" />
                  </div>

                  {order.items.map((item) => {
                    const asg = item.assignment;
                    return (
                      <div className="assignment-row" key={item.service_request_item_id}>
                        {/* Device Info */}
                        <div className="device-cell">
                          <strong>{item.device_name}</strong>
                          <span>
                            {item.model ? `Model: ${item.model} · ` : ''}
                            {item.serial_number ? `SN: ${item.serial_number}` : 'Chưa có SN'}
                          </span>
                          <small style={{ color: '#2563eb' }}>{item.service_name}</small>
                        </div>

                        {/* Technician */}
                        <div className="assignment-person">
                          {asg?.technician ? (
                            <>
                              <span className="mini-avatar">
                                {asg.technician.name
                                  .trim()
                                  .split(/\s+/)
                                  .slice(-2)
                                  .map((p) => p[0])
                                  .join('')
                                  .toUpperCase()}
                              </span>
                              <div>
                                <span style={{ fontWeight: 600, color: '#0f172a' }}>
                                  {asg.technician.name}
                                </span>
                                {asg.technician.phone && (
                                  <div style={{ fontSize: '0.65rem', color: '#64748b' }}>
                                    {asg.technician.phone}
                                  </div>
                                )}
                                {(() => {
                                  const tInfo = resources.technicians.find(
                                    (t) => t.id === asg.technician.id,
                                  );
                                  if (!tInfo?.workload) return null;
                                  return (
                                    <span
                                      className={`workload-badge ${getWorkloadBadgeClass(
                                        tInfo.workload.workload_level,
                                      )}`}
                                      style={{ marginTop: '2px', display: 'inline-block' }}
                                      title={`Tải công việc: ${tInfo.workload.workload_text}`}
                                    >
                                      ● {tInfo.workload.workload_text}
                                    </span>
                                  );
                                })()}
                              </div>
                            </>
                          ) : (
                            <span
                              style={{
                                color: '#d97706',
                                background: '#fffbeb',
                                border: '1px solid #fef3c7',
                                padding: '3px 8px',
                                borderRadius: '6px',
                                fontSize: '0.7rem',
                                fontWeight: 700,
                              }}
                            >
                              Chờ phân công
                            </span>
                          )}
                        </div>

                        {/* Master Standard */}
                        <div className="assignment-standard">
                          {asg?.master_standard ? (
                            <div>
                              <strong style={{ fontSize: '0.78rem', color: '#1e293b' }}>
                                {asg.master_standard.name}
                              </strong>
                              <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: '2px' }}>
                                SN: {asg.master_standard.serial_number} · Cấp {asg.master_standard.accuracy_class}
                              </div>
                              <div style={{ marginTop: '3px' }}>
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px',
                                    padding: '2px 6px',
                                    borderRadius: '10px',
                                    fontSize: '0.64rem',
                                    fontWeight: 700,
                                    background: asg.master_standard.is_valid ? '#ecfdf5' : '#fef2f2',
                                    color: asg.master_standard.is_valid ? '#065f46' : '#991b1b',
                                    border: `1px solid ${
                                      asg.master_standard.is_valid ? '#a7f3d0' : '#fecaca'
                                    }`,
                                  }}
                                >
                                  {asg.master_standard.is_valid ? '✓ Còn hạn' : '✕ Hết hạn'}:{' '}
                                  {formatDate(asg.master_standard.calibration_expiry)}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <span className="muted-value">Chưa chọn chuẩn</span>
                          )}
                        </div>

                        {/* Scheduled Appointment */}
                        <div className="assignment-date">
                          {asg?.scheduled_start ? (
                            <div>
                              <strong style={{ fontSize: '0.76rem', color: '#0f172a' }}>
                                {formatSchedule(asg.scheduled_start, asg.scheduled_end)}
                              </strong>
                              <div style={{ fontSize: '0.67rem', color: '#64748b', marginTop: '2px' }}>
                                Hạn trả SLA: {formatDate(item.due_date)}
                              </div>
                            </div>
                          ) : (
                            <div>
                              <span className="muted-value">Chưa xếp lịch</span>
                              <div style={{ fontSize: '0.67rem', color: '#64748b', marginTop: '2px' }}>
                                Hạn trả SLA: {formatDate(item.due_date)}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Action Button */}
                        <button
                          className={`button ${asg ? 'button-secondary' : 'button-primary'} assign-button`}
                          onClick={() => openAssignment(order, item)}
                          type="button"
                        >
                          {asg?.status === 'Completed' || asg?.status === 'Done'
                            ? 'Xem lịch'
                            : asg
                              ? 'Điều chỉnh'
                              : 'Phân công'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-panel">
            <span aria-hidden="true">⌕</span>
            <strong>Không tìm thấy thiết bị phù hợp</strong>
            <p>Thử thay đổi từ khóa hoặc bộ lọc trạng thái.</p>
          </div>
        )}
      </section>
    </>
  ) : (
    <>
      {/* ─── Stats Cards for Technicians ────────────────────────── */}
      <div className="operations-stats">
        <article className="stat-card" onClick={() => setTechFilter('all')} style={{ cursor: 'pointer' }}>
          <span aria-hidden="true" className="stat-icon blue">
            👥
          </span>
          <div>
            <span>Tổng số KTV</span>
            <strong>{techniciansStats.total}</strong>
          </div>
          <small>Nhân sự phòng kỹ thuật</small>
        </article>

        <article className="stat-card" onClick={() => setTechFilter('Low')} style={{ cursor: 'pointer' }}>
          <span aria-hidden="true" className="stat-icon green">
            🟢
          </span>
          <div>
            <span>KTV Rảnh rỗi</span>
            <strong style={{ color: '#16a34a' }}>{techniciansStats.low}</strong>
          </div>
          <small>0 việc đang xử lý (Sẵn sàng)</small>
        </article>

        <article className="stat-card" onClick={() => setTechFilter('Normal')} style={{ cursor: 'pointer' }}>
          <span aria-hidden="true" className="stat-icon amber">
            🟡
          </span>
          <div>
            <span>Tải vừa / Bận</span>
            <strong style={{ color: '#d97706' }}>{techniciansStats.normal + techniciansStats.high}</strong>
          </div>
          <small>1 - 4 thiết bị đang phụ trách</small>
        </article>

        <article className="stat-card" onClick={() => setTechFilter('Overloaded')} style={{ cursor: 'pointer' }}>
          <span aria-hidden="true" className="stat-icon red">
            🔴
          </span>
          <div>
            <span>KTV Quá tải</span>
            <strong style={{ color: '#dc2626' }}>{techniciansStats.overloaded}</strong>
          </div>
          <small>&gt;= 5 thiết bị đang phụ trách</small>
        </article>
      </div>

      {/* ─── Technician Workload & Schedule Board Panel ────────── */}
      <section className="work-panel">
        <div className="panel-toolbar">
          <div>
            <h2>Lịch trình &amp; Tải công việc Kỹ thuật viên</h2>
            <p>
              Theo dõi lịch làm việc theo từng thứ trong tuần (Thứ Hai – Chủ Nhật), kiểm tra xung đột trùng giờ và tải phân công.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <label className="search-field">
              <span aria-hidden="true">⌕</span>
              <input
                aria-label="Tìm kiếm kỹ thuật viên"
                onChange={(event) => setTechSearch(event.target.value)}
                placeholder="Tìm tên KTV, email, số điện thoại..."
                value={techSearch}
              />
            </label>
          </div>
        </div>

        {/* View Switcher: Lịch theo tuần vs Thẻ KTV */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', padding: '0 0 14px', borderBottom: '1px solid #eef2f6' }}>
          <div className="view-mode-tabs sub-tabs">
            <button
              className={`view-mode-tab ${techScheduleView === 'weekly' ? 'active' : ''}`}
              onClick={() => setTechScheduleView('weekly')}
              type="button"
            >
              📅 Lịch theo thứ trong tuần (Thứ Hai – Chủ Nhật)
            </button>
            <button
              className={`view-mode-tab ${techScheduleView === 'cards' ? 'active' : ''}`}
              onClick={() => setTechScheduleView('cards')}
              type="button"
            >
              🗂️ Danh sách thẻ KTV
            </button>
          </div>

          {/* Filter Chips for Technicians */}
          <div aria-label="Lọc theo mức độ tải" className="filter-row" style={{ margin: 0, padding: 0 }}>
            {[
              ['all', `Tất cả (${techniciansStats.total})`],
              ['Low', `🟢 Rảnh (${techniciansStats.low})`],
              ['Normal', `🟡 Vừa (${techniciansStats.normal})`],
              ['High', `🟠 Bận (${techniciansStats.high})`],
              ['Overloaded', `🔴 Quá tải (${techniciansStats.overloaded})`],
            ].map(([value, label]) => (
              <button
                className={`filter-chip ${techFilter === value ? 'active' : ''}`}
                key={value}
                onClick={() => setTechFilter(value)}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredTechnicians.length > 0 ? (
          techScheduleView === 'weekly' ? (
            <div className="tech-weekly-view-wrapper">
              {/* Week Navigation Bar */}
              <div className="tech-week-nav-bar">
                <div className="week-nav-controls">
                  <button
                    className="button button-secondary week-nav-btn"
                    onClick={goToPreviousWeek}
                    title="Xem tuần trước"
                    type="button"
                  >
                    ◀ Tuần trước
                  </button>
                  <button
                    className="button button-secondary week-nav-btn today-btn"
                    onClick={goToCurrentWeek}
                    title="Về tuần hiện tại"
                    type="button"
                  >
                    📍 Tuần này (Hôm nay)
                  </button>
                  <button
                    className="button button-secondary week-nav-btn"
                    onClick={goToNextWeek}
                    title="Xem tuần tiếp theo"
                    type="button"
                  >
                    Tuần sau ▶
                  </button>
                </div>

                <div className="week-range-display">
                  <span className="week-range-label">Tuần:</span>
                  <strong>
                    {weekDays[0].dayName} ({weekDays[0].dateStr}) — {weekDays[6].dayName} ({weekDays[6].dateStr})
                  </strong>
                </div>

                <div className="week-extra-controls">
                  <label className="week-jump-picker" title="Chọn ngày để nhảy tới tuần tương ứng">
                    <span>Nhảy tới ngày:</span>
                    <input
                      className="week-date-input"
                      onChange={handleDateChange}
                      type="date"
                    />
                  </label>
                  <div className="week-total-badge">
                    <span>📊 {totalWeekTasks} ca đo kiểm trong tuần</span>
                  </div>
                </div>
              </div>

              {/* Status Legend Bar */}
              <div className="tech-week-legend">
                <span className="legend-title">Chú thích trạng thái:</span>
                <span className="legend-item"><span className="legend-dot dot-assigned" /> Đã gán lịch</span>
                <span className="legend-item"><span className="legend-dot dot-in-progress" /> Đang đo</span>
                <span className="legend-item"><span className="legend-dot dot-completed" /> Hoàn thành</span>
                <span className="legend-item"><span className="legend-dot dot-conflict" /> ⚠️ Trùng lịch</span>
              </div>

              {/* Weekly Matrix Table (Thứ 2 đến Chủ Nhật) */}
              <div className="tech-weekly-matrix-container">
                <table className="tech-weekly-matrix-table">
                  <thead>
                    <tr>
                      <th className="tech-matrix-th-tech">
                        Kỹ thuật viên &amp; Mức tải
                      </th>
                      {weekDays.map((day) => (
                        <th
                          className={`tech-matrix-th-day ${day.isToday ? 'today' : ''} ${day.isWeekend ? 'weekend' : ''}`}
                          key={day.index}
                        >
                          <div className="matrix-day-name">{day.dayName}</div>
                          <div className="matrix-day-date">
                            <span>{day.dateStr}</span>
                            {day.isToday && <span className="matrix-today-badge">Hôm nay</span>}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTechnicians.map((tech) => {
                      const initials = tech.full_name
                        .trim()
                        .split(/\s+/)
                        .slice(-2)
                        .map((p) => p[0])
                        .join('')
                        .toUpperCase();
                      const workload = tech.workload || {
                        assigned_count: 0,
                        in_progress_count: 0,
                        completed_count: 0,
                        active_count: 0,
                        workload_level: 'Low',
                        workload_text: 'Rảnh rỗi (0 việc)',
                      };
                      const schedules = Array.isArray(tech.schedules) ? tech.schedules : [];
                      const techWeekCount = schedules.filter((s) =>
                        weekDays.some((w) => isAssignmentOnDay(s, w.date)),
                      ).length;

                      return (
                        <tr key={tech.id}>
                          {/* Sticky Tech Column */}
                          <td className="tech-matrix-td-tech">
                            <div className="tech-cell-profile">
                              <div className="tech-card-avatar">{initials}</div>
                              <div className="tech-cell-info">
                                <strong className="tech-cell-name">{tech.full_name}</strong>
                                <span className="tech-cell-role">{tech.role_name}</span>
                                {tech.phone && (
                                  <span className="tech-cell-contact">📞 {tech.phone}</span>
                                )}
                              </div>
                            </div>
                            <div className="tech-cell-footer">
                              <span
                                className={`workload-badge ${getWorkloadBadgeClass(workload.workload_level)}`}
                              >
                                ● {workload.workload_text}
                              </span>
                              <span className="tech-cell-week-count">
                                📅 {techWeekCount} ca tuần này
                              </span>
                            </div>
                          </td>

                          {/* 7 Days Columns: Thứ Hai -> Chủ Nhật */}
                          {weekDays.map((day) => {
                            const daySchedules = schedules
                              .filter((sc) => isAssignmentOnDay(sc, day.date))
                              .sort((a, b) => new Date(a.scheduled_start) - new Date(b.scheduled_start));

                            return (
                              <td
                                className={`tech-matrix-td-day ${day.isToday ? 'today' : ''} ${day.isWeekend ? 'weekend' : ''}`}
                                key={day.index}
                              >
                                {daySchedules.length > 0 ? (
                                  <div className="tech-matrix-pills-list">
                                    {daySchedules.map((sc) => {
                                      const isConflict = hasOverlapWithOthers(sc, daySchedules);
                                      return (
                                        <div
                                          className={`tech-matrix-pill ${
                                            sc.status === 'InProgress'
                                              ? 'in-progress'
                                              : sc.status === 'Completed'
                                              ? 'completed'
                                              : 'assigned'
                                          } ${isConflict ? 'has-conflict' : ''}`}
                                          key={sc.assignment_id}
                                          title={`Thiết bị: ${sc.device_name}\nLệnh: ${sc.work_order_code}\nKhách hàng: ${sc.customer_name || '—'}\nThời gian: ${formatSchedule(sc.scheduled_start, sc.scheduled_end)}`}
                                        >
                                          <div className="matrix-pill-header">
                                            <span className="matrix-pill-time">
                                              🕒 {formatTimeRange(sc.scheduled_start, sc.scheduled_end)}
                                            </span>
                                            <span
                                              className={`matrix-status-chip ${
                                                sc.status === 'InProgress'
                                                  ? 'status-in-progress'
                                                  : sc.status === 'Completed'
                                                  ? 'status-completed'
                                                  : 'status-assigned'
                                              }`}
                                            >
                                              {sc.status === 'InProgress'
                                                ? 'Đang đo'
                                                : sc.status === 'Completed'
                                                ? 'Xong'
                                                : 'Đã gán'}
                                            </span>
                                          </div>

                                          {isConflict && (
                                            <div className="matrix-conflict-badge">
                                              ⚠️ Trùng giờ đo!
                                            </div>
                                          )}

                                          <div className="matrix-pill-device">
                                            {sc.device_name}
                                          </div>

                                          <div className="matrix-pill-meta">
                                            <span>{sc.work_order_code}</span>
                                            {sc.customer_name && (
                                              <>
                                                <span style={{ margin: '0 2px' }}>·</span>
                                                <span className="matrix-pill-customer">
                                                  {sc.customer_name}
                                                </span>
                                              </>
                                            )}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <div className="tech-matrix-cell-empty">
                                    <span className="empty-dash">—</span>
                                    <span className="empty-hint">Trống lịch</span>
                                  </div>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="tech-board-grid">
              {filteredTechnicians.map((tech) => {
                const initials = tech.full_name
                  .trim()
                  .split(/\s+/)
                  .slice(-2)
                  .map((p) => p[0])
                  .join('')
                  .toUpperCase();
                const workload = tech.workload || {
                  assigned_count: 0,
                  in_progress_count: 0,
                  completed_count: 0,
                  active_count: 0,
                  workload_level: 'Low',
                  workload_text: 'Rảnh rỗi (0 việc)',
                };
                const schedules = Array.isArray(tech.schedules) ? tech.schedules : [];

                return (
                  <article className="tech-card" key={tech.id}>
                    <div className="tech-card-header">
                      <div className="tech-card-user">
                        <div className="tech-card-avatar">{initials}</div>
                        <div className="tech-card-meta">
                          <h3>{tech.full_name}</h3>
                          <p>{tech.role_name} · {tech.email}</p>
                          {tech.phone && (
                            <p style={{ fontSize: '0.7rem', color: '#64748b' }}>📞 {tech.phone}</p>
                          )}
                        </div>
                      </div>
                      <span className={`workload-badge ${getWorkloadBadgeClass(workload.workload_level)}`}>
                        ● {workload.workload_text}
                      </span>
                    </div>

                    <div className="tech-metrics">
                      <div className="tech-metric-col">
                        <span>Chờ làm</span>
                        <strong style={{ color: '#0284c7' }}>{workload.assigned_count}</strong>
                      </div>
                      <div className="tech-metric-col">
                        <span>Đang đo</span>
                        <strong style={{ color: '#d97706' }}>{workload.in_progress_count}</strong>
                      </div>
                      <div className="tech-metric-col">
                        <span>Đã xong</span>
                        <strong style={{ color: '#16a34a' }}>{workload.completed_count}</strong>
                      </div>
                    </div>

                    <div className="tech-schedule-section">
                      <div className="tech-schedule-title">
                        <span>Lịch trình đo kiểm</span>
                        <span style={{ fontSize: '0.68rem', color: '#64748b' }}>
                          {schedules.length} ca
                        </span>
                      </div>

                      {schedules.length > 0 ? (
                        <div className="tech-schedule-list">
                          {schedules.map((sc) => (
                            <div
                              className={`tech-schedule-item ${
                                sc.status === 'InProgress'
                                  ? 'in-progress'
                                  : sc.status === 'Completed'
                                  ? 'completed'
                                  : ''
                              }`}
                              key={sc.assignment_id}
                            >
                              <div className="tech-schedule-time">
                                <span>🕒 {formatSchedule(sc.scheduled_start, sc.scheduled_end)}</span>
                                <span
                                  style={{
                                    fontSize: '0.65rem',
                                    fontWeight: 700,
                                    color:
                                      sc.status === 'InProgress'
                                        ? '#b45309'
                                        : sc.status === 'Completed'
                                        ? '#15803d'
                                        : '#0369a1',
                                  }}
                                >
                                  {sc.status === 'InProgress'
                                    ? 'Đang đo'
                                    : sc.status === 'Completed'
                                    ? 'Hoàn thành'
                                    : 'Đã gán'}
                                </span>
                              </div>
                              <div className="tech-schedule-desc" title={sc.device_name}>
                                <strong>{sc.device_name}</strong>
                              </div>
                              <div className="tech-schedule-sub">
                                <span>{sc.work_order_code}</span>
                                {sc.customer_name && (
                                  <>
                                    <span style={{ margin: '0 4px', color: '#cbd5e1' }}>·</span>
                                    <span>{sc.customer_name}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="tech-schedule-empty">
                          ✓ Hiện chưa có ca làm việc nào — Kỹ thuật viên sẵn sàng nhận phân công.
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : (
          <div className="empty-panel">
            <span aria-hidden="true">⌕</span>
            <strong>Không tìm thấy kỹ thuật viên phù hợp</strong>
            <p>Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc mức độ tải.</p>
          </div>
        )}
      </section>
    </>
  )}



      <ConfirmModal
        busy={saving}
        confirmText={confirmModal.confirmText}
        confirmVariant={confirmModal.confirmVariant}
        isOpen={confirmModal.isOpen}
        message={confirmModal.message}
        onCancel={closeConfirmModal}
        onConfirm={confirmModal.onConfirm}
        title={confirmModal.title}
      />
    </div>
  );
}

export default HeadOfTechPage;
