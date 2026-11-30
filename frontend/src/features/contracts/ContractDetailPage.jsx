import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  approveContractApi,
  cancelContractApi,
  customerSignContractApi,
  downloadSignedContractApi,
  extractApiErrorMessage,
  getContractDetailApi,
  liquidateContractApi,
  rejectContractApi,
  submitContractApi,
} from '../../services/contract-service.js';
import { formatCurrency, formatDate } from '../../utils/formatters.js';
import { getStatusClass, getStatusLabel } from './contractConstants.js';
import DigitalSignatureStamp from '../../components/DigitalSignatureStamp.jsx';
import ConfirmModal from '../../components/ui/ConfirmModal.jsx';
import './contracts.css';

const formatLongDate = (value) => {
  if (!value) return '...';
  const [year, month, day] = String(value).slice(0, 10).split('-');
  if (!year || !month || !day) return formatDate(value);
  return `ngày ${day} tháng ${month} năm ${year}`;
};

const formatSignatureTime = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
};

const PartyBlock = ({ title, party, showBudgetCode = false }) => (
  <div className="ct-party-block">
    <h4>{title}</h4>
    <dl>
      <dt>Tên đơn vị:</dt>
      <dd>{party.name || '—'}</dd>
      {party.representative ? (
        <>
          <dt>Đại diện:</dt>
          <dd>
            {party.representative}
            {party.position ? ` — ${party.position}` : ''}
          </dd>
        </>
      ) : null}
      <dt>Địa chỉ:</dt>
      <dd>{party.address || '—'}</dd>
      {party.tax_code ? (
        <>
          <dt>Mã số thuế:</dt>
          <dd>{party.tax_code}</dd>
        </>
      ) : null}
      {party.phone || party.fax ? (
        <>
          <dt>Điện thoại:</dt>
          <dd>{[party.phone, party.fax ? `Fax: ${party.fax}` : null].filter(Boolean).join(' · ')}</dd>
        </>
      ) : null}
      {party.bank_account || party.bank_name ? (
        <>
          <dt>Tài khoản:</dt>
          <dd>{[party.bank_account, party.bank_name].filter(Boolean).join(' — ')}</dd>
        </>
      ) : null}
      {showBudgetCode && party.budget_code ? (
        <>
          <dt>Mã QHNS:</dt>
          <dd>{party.budget_code}</dd>
        </>
      ) : null}
    </dl>
  </div>
);

function ContractDetailPage({ basePath }) {
  const { id } = useParams();
  const [contract, setContract] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const detail = await getContractDetailApi(id);
      setContract(detail);
    } catch (loadError) {
      setError(extractApiErrorMessage(loadError, 'Không tải được hợp đồng.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    title: '',
    message: '',
    confirmText: 'Xác nhận',
    confirmVariant: 'primary',
    onConfirm: null,
  });

  const closeConfirmModal = () =>
    setConfirmModal((prev) => ({ ...prev, isOpen: false }));

  const executeAction = async (action) => {
    setBusy(true);
    setActionError('');
    try {
      const updated = await action(contract.id);
      setContract(updated);
      closeConfirmModal();
    } catch (actionFailure) {
      setActionError(extractApiErrorMessage(actionFailure, 'Thao tác không thành công.'));
    } finally {
      setBusy(false);
    }
  };

  const runAction = (action, confirmOptions) => {
    if (typeof confirmOptions === 'string') {
      setConfirmModal({
        isOpen: true,
        title: 'Xác nhận thao tác',
        message: confirmOptions,
        confirmText: 'Xác nhận',
        confirmVariant: 'primary',
        onConfirm: () => executeAction(action),
      });
      return;
    }
    if (confirmOptions && typeof confirmOptions === 'object') {
      setConfirmModal({
        isOpen: true,
        title: confirmOptions.title || 'Xác nhận thao tác',
        message: confirmOptions.message,
        confirmText: confirmOptions.confirmText || 'Xác nhận',
        confirmVariant: confirmOptions.confirmVariant || 'primary',
        onConfirm: () => executeAction(action),
      });
      return;
    }
    executeAction(action);
  };

  const submitReject = async () => {
    const reason = rejectReason.trim();
    if (!reason) {
      setRejectError('Vui lòng nhập lý do từ chối.');
      return;
    }

    setBusy(true);
    setRejectError('');
    setActionError('');
    try {
      const updated = await rejectContractApi(contract.id, reason);
      setContract(updated);
      setRejectOpen(false);
      setRejectReason('');
    } catch (rejectFailure) {
      setRejectError(extractApiErrorMessage(rejectFailure, 'Không thể từ chối hợp đồng.'));
    } finally {
      setBusy(false);
    }
  };

  const downloadSignedPdf = async () => {
    setBusy(true);
    setActionError('');
    try {
      const blob = await downloadSignedContractApi(contract.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${contract.contract_code}-signed.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (downloadFailure) {
      setActionError(extractApiErrorMessage(downloadFailure, 'Không tải được PDF đã ký.'));
    } finally {
      setBusy(false);
    }
  };

  const [sharing, setSharing] = useState(false);
  const [shareToast, setShareToast] = useState(null);

  const handleCopyShareLink = async () => {
    setSharing(true);
    try {
      const res = await fetch(`/api/v1/public/staff/contracts/${contract.id}/share-link`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token') || ''}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Không thể lấy link ký.');
      await navigator.clipboard.writeText(data.data.share_url);
      setShareToast('Đã sao chép liên kết ký hợp đồng gửi khách hàng (không cần đăng nhập)!');
      setTimeout(() => setShareToast(null), 4000);
    } catch (err) {
      setActionError(`Lỗi: ${err.message}`);
    } finally {
      setSharing(false);
    }
  };

  const handleSendEmail = () => {
    setConfirmModal({
      isOpen: true,
      title: 'Gửi email mời ký hợp đồng điện tử',
      message: `Hệ thống sẽ gửi email kèm liên kết ký hợp đồng và mã xác thực OTP tới khách hàng ${contract.party_a_name}. Bạn có muốn tiếp tục?`,
      confirmText: 'Gửi email ngay',
      confirmVariant: 'primary',
      onConfirm: async () => {
        setSharing(true);
        try {
          const res = await fetch(`/api/v1/public/staff/contracts/${contract.id}/send-email`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${localStorage.getItem('token') || ''}` },
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.message || 'Không thể gửi email.');
          setShareToast(data.data?.message || 'Đã gửi email mời ký hợp đồng thành công!');
          closeConfirmModal();
          setTimeout(() => setShareToast(null), 4000);
        } catch (err) {
          setActionError(`Lỗi: ${err.message}`);
        } finally {
          setSharing(false);
        }
      },
    });
  };

  if (loading) {
    return <div className="dash-page ct-page ct-empty">Đang tải hợp đồng…</div>;
  }

  if (error || !contract) {
    return (
      <div className="dash-page ct-page">
        <div className="ct-error-banner">{error || 'Hợp đồng không tồn tại.'}</div>
        <Link className="ct-back-link" to={basePath}>
          ← Quay lại danh sách
        </Link>
      </div>
    );
  }

  const signatures = contract.signatures ?? [];
  const companySignature = signatures.find((signature) => signature.purpose === 'CompanyApproval') ?? null;
  const customerSignature = signatures.find((signature) => signature.purpose === 'CustomerApproval') ?? null;

  // show_cancel: hiện nút Huỷ ở dạng xám khi hợp đồng đã ký (không cho bấm)
  const showCancelButton = contract.show_cancel ?? contract.can_cancel;

  const travelFee = Number(contract.travel_fee) || 0;
  const travelTax = Math.round((travelFee * 8) / 100);
  const travelAmount = travelFee + travelTax;

  return (
    <div className="dash-page ct-page">
      <div className="ct-action-bar ct-no-print">
        <div className="ct-action-left">
          <Link className="ct-back-link" to={basePath}>
            ← Quay lại
          </Link>
          <span className={`ct-status ${getStatusClass(contract.status)}`}>
            {getStatusLabel(contract.status)}
          </span>
        </div>

        <div className="ct-action-right">
          <button className="button button-secondary" onClick={() => window.print()} type="button">
            In / Xuất PDF
          </button>

          {contract.signed_file_url ? (
            <button
              className="button button-primary"
              disabled={busy}
              onClick={downloadSignedPdf}
              type="button"
            >
              Tải PDF đã ký
            </button>
          ) : null}

          {contract.can_edit && (
            <Link className="button button-secondary" to={`${basePath}/${contract.id}/edit`}>
              Chỉnh sửa
            </Link>
          )}

          {contract.can_submit && (
            <button
              className="button button-primary"
              disabled={busy}
              onClick={() =>
                runAction(submitContractApi, {
                  title: 'Xác nhận gửi duyệt hợp đồng',
                  message: 'Gửi hợp đồng cho CEO (Lê Đắc Luật) duyệt & ký số? Sau khi gửi, Sales không thể chỉnh sửa.',
                  confirmText: 'Gửi duyệt ngay',
                  confirmVariant: 'primary',
                })
              }
              type="button"
            >
              Gửi duyệt
            </button>
          )}

          {contract.can_approve && (
            <button
              className="button button-success"
              disabled={busy}
              onClick={() =>
                runAction(approveContractApi, {
                  title: 'CEO Phê duyệt & Ký số cho Bên B (ISOCAL)',
                  message: 'Duyệt và ký số đại diện Bên B (Lê Đắc Luật - Tổng Giám đốc)? Hợp đồng sẽ chuyển sang trạng thái Đã duyệt và sẵn sàng gửi khách hàng.',
                  confirmText: 'Duyệt & Ký số ngay',
                  confirmVariant: 'success',
                })
              }
              type="button"
            >
              Duyệt &amp; Ký số (CEO)
            </button>
          )}

          {contract.can_reject && (
            <button
              className="button button-danger"
              disabled={busy}
              onClick={() => {
                setRejectReason('');
                setRejectError('');
                setActionError('');
                setRejectOpen(true);
              }}
              type="button"
            >
              Từ chối
            </button>
          )}

          {(contract.status === 'Approved' || contract.status === 'Signed') && (
            <>
              <button
                className="button button-secondary"
                disabled={sharing}
                onClick={handleCopyShareLink}
                style={{ borderColor: '#059669', color: '#059669', fontWeight: 600 }}
                type="button"
                title="Sao chép link gửi khách hàng ký trực tuyến qua OTP không cần đăng nhập"
              >
                🔗 Sao chép link ký gửi khách
              </button>
              <button
                className="button button-primary"
                disabled={sharing}
                onClick={async () => {
                  try {
                    const res = await fetch(`/api/v1/public/staff/contracts/${contract.id}/share-link`, {
                      headers: { Authorization: `Bearer ${localStorage.getItem('token') || ''}` },
                    });
                    const data = await res.json();
                    if (data.data?.share_url) {
                      window.open(data.data.share_url, '_blank');
                    }
                  } catch (err) {
                    setActionError('Lỗi: ' + err.message);
                  }
                }}
                style={{ background: '#059669', color: '#fff', fontWeight: 600 }}
                type="button"
                title="Mở trực tiếp trang ký số hợp đồng điện tử của khách hàng trong tab mới"
              >
                📝 Mở trang khách ký ↗
              </button>
              <button
                className="button button-secondary"
                disabled={sharing}
                onClick={handleSendEmail}
                style={{ borderColor: '#2563eb', color: '#1d4ed8', fontWeight: 600 }}
                type="button"
                title="Gửi email thông báo mời ký hợp đồng tới hòm thư khách hàng"
              >
                📧 Gửi email mời khách ký
              </button>
            </>
          )}

          {contract.can_sign_customer && (
            <button
              className="button button-success"
              disabled={busy}
              onClick={() =>
                runAction(customerSignContractApi, {
                  title: 'Ký xác nhận hợp đồng (Bên A)',
                  message: 'Ký xác nhận hợp đồng với tư cách Bên A? Sau khi ký, hợp đồng không thể chỉnh sửa.',
                  confirmText: 'Ký xác nhận',
                  confirmVariant: 'success',
                })
              }
              type="button"
            >
              Ký xác nhận (Bên A)
            </button>
          )}

          {contract.can_liquidate && (
            <button
              className="button button-primary"
              disabled={busy}
              onClick={() =>
                runAction(liquidateContractApi, {
                  title: 'Thanh lý hợp đồng',
                  message: 'Xác nhận thanh lý hợp đồng này? Hợp đồng sẽ chuyển sang trạng thái Hoàn tất / Thanh lý.',
                  confirmText: 'Xác nhận thanh lý',
                  confirmVariant: 'primary',
                })
              }
              type="button"
            >
              Thanh lý
            </button>
          )}

          {showCancelButton && (
            <button
              className="button button-danger"
              disabled={busy || !contract.can_cancel}
              title={
                contract.can_cancel
                  ? undefined
                  : 'Không thể huỷ: hợp đồng đã được ký, đã huỷ hoặc đã thanh lý.'
              }
              onClick={() =>
                runAction(cancelContractApi, {
                  title: 'Xác nhận hủy hợp đồng',
                  message: 'Huỷ hợp đồng này? Hợp đồng đã huỷ không thể khôi phục; hãy tạo hợp đồng mới nếu cần.',
                  confirmText: 'Hủy hợp đồng',
                  confirmVariant: 'danger',
                })
              }
              type="button"
            >
              Huỷ hợp đồng
            </button>
          )}
        </div>
      </div>

      <ConfirmModal
        busy={busy || sharing}
        confirmText={confirmModal.confirmText}
        confirmVariant={confirmModal.confirmVariant}
        isOpen={confirmModal.isOpen}
        message={confirmModal.message}
        onCancel={closeConfirmModal}
        onConfirm={confirmModal.onConfirm}
        title={confirmModal.title}
      />

      {rejectOpen && (
        <div className="ct-modal-backdrop ct-no-print">
          <div
            aria-labelledby="ct-reject-title"
            aria-modal="true"
            className="ct-modal"
            role="dialog"
          >
            <h3 id="ct-reject-title">Từ chối hợp đồng</h3>
            <p>
              Hợp đồng {contract.contract_code} sẽ chuyển sang trạng thái Bị từ chối. Vui lòng nêu
              rõ lý do để Bên A biết cần điều chỉnh gì.
            </p>
            <textarea
              aria-label="Lý do từ chối hợp đồng"
              autoFocus
              maxLength={1000}
              onChange={(event) => setRejectReason(event.target.value)}
              placeholder="Ví dụ: Phạm vi công việc chưa khớp với báo giá..."
              value={rejectReason}
            />
            {rejectError ? (
              <p className="ct-error-banner" role="alert">
                {rejectError}
              </p>
            ) : null}
            <div className="ct-modal-actions">
              <button
                className="button button-secondary"
                disabled={busy}
                onClick={() => {
                  setRejectOpen(false);
                  setRejectError('');
                }}
                type="button"
              >
                Huỷ
              </button>
              <button
                className="button button-danger"
                disabled={busy}
                onClick={submitReject}
                type="button"
              >
                {busy ? 'Đang xử lý…' : 'Xác nhận từ chối'}
              </button>
            </div>
          </div>
        </div>
      )}

      {actionError && <div className="ct-error-banner ct-no-print">{actionError}</div>}

      {contract.status === 'Rejected' && contract.rejection_reason ? (
        <div className="ct-error-banner">Lý do từ chối: {contract.rejection_reason}</div>
      ) : null}

      {shareToast && (
        <div style={{ background: '#ecfdf5', color: '#065f46', border: '1.5px solid #6ee7b7', padding: '12px 18px', borderRadius: '8px', margin: '0 0 16px', fontWeight: 600, fontSize: '0.9rem' }}>
          ✔ {shareToast}
        </div>
      )}

      <article className="ct-document">
        <div className="ct-doc-top">
          <div className="ct-doc-org">
            <strong>{contract.party_b.name}</strong>
            {contract.party_b.address && <span>{contract.party_b.address}</span>}
            <span>
              {[
                contract.party_b.phone ? `ĐT: ${contract.party_b.phone}` : null,
                contract.party_b.fax ? `Fax: ${contract.party_b.fax}` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
            <span>
              {[
                contract.party_b.tax_code ? `MST: ${contract.party_b.tax_code}` : null,
                contract.party_b.bank_account ? `TK: ${contract.party_b.bank_account}` : null,
                contract.party_b.bank_name,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </div>

          <div className="ct-doc-national">
            <strong>Cộng hoà xã hội chủ nghĩa Việt Nam</strong>
            <em>Độc lập — Tự do — Hạnh phúc</em>
            <span>———— o0o ————</span>
          </div>
        </div>

        <h1 className="ct-doc-title">Hợp đồng cung cấp dịch vụ</h1>
        <p className="ct-doc-subtitle">{contract.title}</p>
        <div className="ct-doc-number">
          Số: {contract.contract_code}
          {contract.quotation_id ? ` · Báo giá nguồn #${contract.quotation_id}` : ''}
        </div>

        <p className="ct-doc-date-line">
          {contract.location ? `${contract.location}, ` : ''}
          {formatLongDate(contract.sign_date)}
        </p>

        {contract.legal_basis && <p className="ct-doc-legal">Căn cứ: {contract.legal_basis}</p>}

        <div className="ct-party-grid">
          <PartyBlock party={contract.party_a} showBudgetCode title="Bên A — Bên thuê dịch vụ" />
          <PartyBlock party={contract.party_b} title="Bên B — Bên cung cấp dịch vụ" />
        </div>

        <div className="ct-doc-article">
          <h3>Điều 1. Nội dung công việc</h3>
          <p>Bên B thực hiện kiểm định, hiệu chuẩn các thiết bị đo lường theo danh mục sau:</p>
          <table className="ct-doc-table">
            <thead>
              <tr>
                <th style={{ width: 34 }}>STT</th>
                <th>Tên thiết bị / nội dung</th>
                <th style={{ width: 58 }}>ĐVT</th>
                <th style={{ width: 46 }}>SL</th>
                <th style={{ width: 90 }}>Đơn giá</th>
                <th style={{ width: 80 }}>Chiết khấu</th>
                <th style={{ width: 48 }}>VAT</th>
                <th style={{ width: 96 }}>Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              {(contract.items ?? []).map((item) => (
                <tr key={item.id || item.line_no}>
                  <td className="center">{item.line_no}</td>
                  <td>
                    <strong>{item.name}</strong>
                    {item.description ? <div style={{ color: '#4a5568' }}>{item.description}</div> : null}
                    {item.location ? <div style={{ color: '#718096' }}>{item.location}</div> : null}
                  </td>
                  <td className="center">{item.unit || '—'}</td>
                  <td className="center">{item.quantity}</td>
                  <td className="num">{formatCurrency(item.unit_price)}</td>
                  <td className="num">{formatCurrency(item.discount_amount)}</td>
                  <td className="center">{item.tax_rate}%</td>
                  <td className="num">{formatCurrency(item.amount)}</td>
                </tr>
              ))}
              {travelFee > 0 && (
                <tr>
                  <td className="center">{contract.items.length + 1}</td>
                  <td>
                    <strong>Chi phí đi lại</strong>
                  </td>
                  <td className="center">Lần</td>
                  <td className="center">1</td>
                  <td className="num">{formatCurrency(travelFee)}</td>
                  <td className="num">0 ₫</td>
                  <td className="center">8%</td>
                  <td className="num">{formatCurrency(travelAmount)}</td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr>
                <td className="label" colSpan={7}>
                  Tổng trước thuế
                </td>
                <td className="num">{formatCurrency(contract.subtotal)}</td>
              </tr>
              <tr>
                <td className="label" colSpan={7}>
                  Chiết khấu
                </td>
                <td className="num">-{formatCurrency(contract.discount_amount)}</td>
              </tr>
              <tr>
                <td className="label" colSpan={7}>
                  Chi phí đi lại
                </td>
                <td className="num">{formatCurrency(travelFee)}</td>
              </tr>
              <tr>
                <td className="label" colSpan={7}>
                  Thuế GTGT
                </td>
                <td className="num">{formatCurrency(contract.tax_amount)}</td>
              </tr>
              <tr>
                <td className="label" colSpan={7}>
                  <strong>Tổng cộng</strong>
                </td>
                <td className="num">
                  <strong>{formatCurrency(contract.total_amount)}</strong>
                </td>
              </tr>
            </tfoot>
          </table>
          <p className="ct-doc-note">
            Bằng chữ: <strong>{contract.total_in_words}</strong>
          </p>
        </div>

        <div className="ct-doc-article">
          <h3>Điều 2. Thời gian và địa điểm thực hiện</h3>
          <ul>
            <li>
              Thời gian thực hiện:{' '}
              {[contract.start_date ? `từ ${formatDate(contract.start_date)}` : null, contract.end_date ? `đến ${formatDate(contract.end_date)}` : null]
                .filter(Boolean)
                .join(' ') || 'Theo thoả thuận của hai bên'}
              {contract.duration_days ? ` (${contract.duration_days} ngày)` : ''}.
            </li>
            <li>Địa điểm: {contract.location || 'Theo thoả thuận của hai bên'}.</li>
            <li>Kết quả bàn giao: giấy chứng nhận kiểm định/hiệu chuẩn kèm thiết bị sau khi hoàn thành.</li>
          </ul>
        </div>

        <div className="ct-doc-article">
          <h3>Điều 3. Giá trị hợp đồng và phương thức thanh toán</h3>
          <ul>
            <li>
              Tổng giá trị hợp đồng: <strong>{formatCurrency(contract.total_amount)}</strong> (bằng chữ:{' '}
              {contract.total_in_words}).
            </li>
            <li>
              Hình thức thanh toán: chuyển khoản trong vòng {contract.payment_term_days} ngày kể từ ngày nhận đủ
              hồ sơ và hoá đơn.
            </li>
            <li>
              Thông tin thanh toán Bên B: {contract.party_b.bank_account || '—'} —{' '}
              {contract.party_b.bank_name || '—'}.
            </li>
            <li>Đồng tiền thanh toán: Việt Nam đồng (VND).</li>
          </ul>
        </div>

        <div className="ct-doc-article">
          <h3>Điều 4. Quyền và nghĩa vụ của Bên A</h3>
          <ul>
            <li>Cung cấp đầy đủ thiết bị, hồ sơ kỹ thuật và tạo điều kiện để Bên B thực hiện công việc.</li>
            <li>Thanh toán đầy đủ, đúng hạn theo Điều 3 của hợp đồng.</li>
            <li>
              Được quyền yêu cầu kiểm tra chất lượng công việc và nhận kết quả kiểm định, hiệu chuẩn theo quy định.
            </li>
            <li>Chịu trách nhiệm về tính xác thực của thông tin thiết bị do mình cung cấp.</li>
          </ul>
        </div>

        <div className="ct-doc-article">
          <h3>Điều 5. Quyền và nghĩa vụ của Bên B</h3>
          <ul>
            <li>Thực hiện dịch vụ đúng tiêu chuẩn, quy trình và thời gian đã thoả thuận.</li>
            <li>Bảo quản thiết bị trong quá trình thực hiện và bàn giao đầy đủ sau khi hoàn tất.</li>
            <li>Bảo mật thông tin của Bên A và chỉ sử dụng cho mục đích thực hiện hợp đồng.</li>
            <li>Xuất hoá đơn theo quy định hiện hành và phối hợp giải quyết khiếu nại về kết quả dịch vụ.</li>
          </ul>
        </div>

        <div className="ct-doc-article">
          <h3>Điều 6. Điều khoản chung</h3>
          <ul>
            <li>
              Hợp đồng có hiệu lực kể từ ngày ký và được lập thành 02 (hai) bản, mỗi bên giữ 01 (một) bản có giá
              trị pháp lý như nhau.
            </li>
            <li>
              Các tranh chấp phát sinh được giải quyết trước hết bằng thương lượng; nếu không đạt kết quả sẽ được
              giải quyết theo quy định của pháp luật Việt Nam.
            </li>
            <li>Hợp đồng này thay thế các thoả thuận trước đó giữa hai bên về cùng nội dung.</li>
            {contract.notes ? <li>Ghi chú: {contract.notes}</li> : null}
          </ul>
        </div>

        <div className="ct-signature-grid">
          <div className="ct-signature-box">
            <strong>Đại diện Bên A</strong>
            <small>(Ký, ghi rõ họ tên, đóng dấu điện tử)</small>
            <div style={{ display: 'flex', justifyContent: 'center', margin: '8px 0' }}>
              <DigitalSignatureStamp
                signature={customerSignature}
                organization={contract.party_a.name}
                type="customer"
              />
            </div>
            <div className="ct-signature-name">
              {customerSignature?.signer_name || contract.party_a.representative || '........................................'}
            </div>
            {contract.party_a.position ? <small>{contract.party_a.position}</small> : null}
          </div>
          <div className="ct-signature-box">
            <strong>Đại diện Bên B</strong>
            <small>(Ký, ghi rõ họ tên, đóng dấu điện tử)</small>
            <div style={{ display: 'flex', justifyContent: 'center', margin: '8px 0' }}>
              <DigitalSignatureStamp
                signature={companySignature}
                organization={contract.party_b.name}
                type="company"
              />
            </div>
            <div className="ct-signature-name">
              {companySignature?.signer_name || contract.party_b.representative || '........................................'}
            </div>
            {contract.party_b.position ? <small>{contract.party_b.position}</small> : null}
          </div>
        </div>
      </article>
    </div>
  );
}

export default ContractDetailPage;
