/**
 * Banking Transaction Error Management System
 * Module: Transaction Reversal (reversal.js)
 * Responsible: Member 4
 */

const ReversalManager = (() => {
    const API_ENDPOINT = '../backend/transactions/reversal.php';

    // State
    const state = {
        currentTxnId: null,
        currentTxn: null,
        isSubmitting: false
    };

    // Cached DOM Elements
    let elements = {};

    function init() {
        cacheElements();
        bindEvents();
    }

    function cacheElements() {
        elements = {
            // Modal Elements
            reversalModal: document.getElementById('reversalConfirmModal'),
            closeModalBtns: document.querySelectorAll('.close-reversal-modal'),
            modalTargetTxnId: document.getElementById('revModalTxnId'),
            modalTargetType: document.getElementById('revModalType'),
            modalTargetAmount: document.getElementById('revModalAmount'),
            modalImpactSummary: document.getElementById('revModalImpactSummary'),
            modalReasonInput: document.getElementById('revModalReasonInput'),
            modalConfirmCheckbox: document.getElementById('revModalConfirmCheckbox'),
            modalSubmitBtn: document.getElementById('revModalSubmitBtn'),
            modalErrorBanner: document.getElementById('revModalErrorBanner'),
            modalEligibilityWarning: document.getElementById('revModalEligibilityWarning'),

            // Standalone Lookup Tool (if present on page)
            lookupInput: document.getElementById('reversalLookupInput'),
            lookupBtn: document.getElementById('reversalLookupBtn'),
            lookupResultCard: document.getElementById('reversalLookupResultCard'),
            lookupResultBody: document.getElementById('reversalLookupResultBody')
        };
    }

    function bindEvents() {
        if (elements.closeModalBtns) {
            elements.closeModalBtns.forEach(btn => {
                btn.addEventListener('click', closeReversalModal);
            });
        }

        if (elements.reversalModal) {
            elements.reversalModal.addEventListener('click', (e) => {
                if (e.target === elements.reversalModal) {
                    closeReversalModal();
                }
            });
        }

        if (elements.modalConfirmCheckbox) {
            elements.modalConfirmCheckbox.addEventListener('change', validateForm);
        }

        if (elements.modalReasonInput) {
            elements.modalReasonInput.addEventListener('input', validateForm);
        }

        if (elements.modalSubmitBtn) {
            elements.modalSubmitBtn.addEventListener('click', () => {
                handleSubmit();
            });
        }

        if (elements.lookupBtn && elements.lookupInput) {
            elements.lookupBtn.addEventListener('click', () => {
                handleLookup();
            });
            elements.lookupInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    handleLookup();
                }
            });
        }
    }

    function validateForm() {
        if (!elements.modalSubmitBtn) return false;

        const reason = (elements.modalReasonInput ? elements.modalReasonInput.value.trim() : '');
        const confirmed = elements.modalConfirmCheckbox ? elements.modalConfirmCheckbox.checked : false;
        const isEligible = state.currentTxn && state.currentTxn.eligible !== false;

        const isValid = isEligible && reason.length >= 3 && confirmed && !state.isSubmitting;
        elements.modalSubmitBtn.disabled = !isValid;
        return isValid;
    }

    /**
     * Inspects a transaction for reversal eligibility via GET
     */
    async function inspectTransaction(txnId) {
        if (!txnId) throw new Error('Transaction ID is required.');

        const res = await fetch(`${API_ENDPOINT}?transaction_id=${encodeURIComponent(txnId)}`, {
            credentials: 'same-origin',
            headers: { 'Accept': 'application/json' }
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) {
            throw new Error(data.message || 'Transaction lookup failed.');
        }

        return data;
    }

    /**
     * Opens the Reversal Modal for a specified transaction ID
     */
    async function openModal(txnId) {
        if (!elements.reversalModal) return;

        state.currentTxnId = txnId;
        state.currentTxn = null;

        // Reset inputs
        if (elements.modalReasonInput) elements.modalReasonInput.value = '';
        if (elements.modalConfirmCheckbox) elements.modalConfirmCheckbox.checked = false;
        if (elements.modalErrorBanner) elements.modalErrorBanner.style.display = 'none';
        if (elements.modalEligibilityWarning) elements.modalEligibilityWarning.style.display = 'none';
        if (elements.modalSubmitBtn) elements.modalSubmitBtn.disabled = true;

        if (elements.modalTargetTxnId) elements.modalTargetTxnId.textContent = txnId;
        if (elements.modalTargetType) elements.modalTargetType.textContent = 'Verifying...';
        if (elements.modalTargetAmount) elements.modalTargetAmount.textContent = '...';
        if (elements.modalImpactSummary) elements.modalImpactSummary.textContent = 'Checking eligibility...';

        elements.reversalModal.style.display = 'flex';

        try {
            const result = await inspectTransaction(txnId);
            const txn = result.transaction;
            state.currentTxn = { ...txn, eligible: result.eligible };

            const type = (txn.transaction_type || '').toUpperCase();
            const amountFormatted = formatMoney(txn.amount);

            if (elements.modalTargetType) elements.modalTargetType.textContent = type;
            if (elements.modalTargetAmount) elements.modalTargetAmount.textContent = amountFormatted;

            // Compute financial impact description
            let impact = '';
            if (type === 'DEPOSIT') {
                impact = `Reversal will DEBIT ${amountFormatted} from account ${txn.to_account || 'target'}.`;
            } else if (type === 'WITHDRAWAL') {
                impact = `Reversal will CREDIT ${amountFormatted} refund back to account ${txn.from_account || 'target'}.`;
            } else if (type === 'TRANSFER') {
                impact = `Reversal will DEBIT ${amountFormatted} from recipient (${txn.to_account}) and CREDIT ${amountFormatted} refund to sender (${txn.from_account}).`;
            } else {
                impact = `Reversal of transaction type ${type}.`;
            }

            if (elements.modalImpactSummary) elements.modalImpactSummary.textContent = impact;

            // Ineligible handling
            if (!result.eligible) {
                if (elements.modalEligibilityWarning) {
                    elements.modalEligibilityWarning.style.display = 'block';
                    elements.modalEligibilityWarning.textContent = result.ineligibility_reason || 'This transaction cannot be reversed.';
                }
                if (elements.modalSubmitBtn) elements.modalSubmitBtn.disabled = true;
            } else {
                validateForm();
            }

        } catch (err) {
            console.error('Reversal inspect error:', err);
            if (elements.modalErrorBanner) {
                elements.modalErrorBanner.style.display = 'block';
                elements.modalErrorBanner.textContent = err.message || 'Failed to inspect transaction.';
            }
        }
    }

    function closeReversalModal() {
        if (elements.reversalModal) {
            elements.reversalModal.style.display = 'none';
        }
        state.currentTxnId = null;
        state.currentTxn = null;
    }

    /**
     * Submits the atomic reversal request
     */
    async function handleSubmit() {
        if (!state.currentTxnId || state.isSubmitting) return;

        const reason = elements.modalReasonInput ? elements.modalReasonInput.value.trim() : '';
        if (reason.length < 3) {
            showModalError('Please provide a descriptive reason for this reversal (at least 3 characters).');
            return;
        }

        state.isSubmitting = true;
        setLoadingState(true);

        try {
            const res = await fetch(API_ENDPOINT, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                },
                body: JSON.stringify({
                    transaction_id: state.currentTxnId,
                    reason: reason
                })
            });

            const data = await res.json().catch(() => ({}));

            if (!res.ok || data.success === false) {
                const code = data.code || 'ERR_REVERSAL_FAILED';
                const msg = data.message || 'Reversal failed.';
                throw new Error(msg);
            }

            // Success
            closeReversalModal();

            if (typeof TxnUtils !== 'undefined' && TxnUtils.showToast) {
                TxnUtils.showToast(`Transaction ${state.currentTxnId} reversed successfully! Reversal ID: ${data.reversal_transaction_id}`, 'success');
            } else {
                alert(`Transaction ${state.currentTxnId} reversed successfully!\nReversal ID: ${data.reversal_transaction_id}`);
            }

            // Close transaction detail modal if open
            const detailModal = document.getElementById('txnDetailModal');
            if (detailModal) detailModal.style.display = 'none';

            // Refresh History if history module exists
            if (typeof TransactionHistory !== 'undefined' && TransactionHistory.refresh) {
                TransactionHistory.refresh();
            }

        } catch (err) {
            console.error('Reversal execution error:', err);
            showModalError(err.message || 'Failed to complete reversal.');
        } finally {
            state.isSubmitting = false;
            setLoadingState(false);
            validateForm();
        }
    }

    async function handleLookup() {
        if (!elements.lookupInput) return;
        const query = elements.lookupInput.value.trim();
        if (!query) {
            if (typeof TxnUtils !== 'undefined') TxnUtils.showToast('Please enter a Transaction ID.', 'warning');
            return;
        }

        try {
            const result = await inspectTransaction(query);
            const txn = result.transaction;

            if (elements.lookupResultCard && elements.lookupResultBody) {
                elements.lookupResultCard.style.display = 'block';
                elements.lookupResultBody.innerHTML = `
                    <div class="d-flex justify-content-between align-items-center mb-2">
                        <strong class="text-primary">${escapeHtml(txn.transaction_id)}</strong>
                        <span class="badge ${result.eligible ? 'bg-success' : 'bg-secondary'}">
                            ${result.eligible ? 'Eligible for Reversal' : 'Ineligible'}
                        </span>
                    </div>
                    <div class="small text-muted mb-2">
                        Type: <strong>${escapeHtml(txn.transaction_type)}</strong> • 
                        Amount: <strong>${formatMoney(txn.amount)}</strong> • 
                        Status: <strong>${escapeHtml(txn.status)}</strong>
                    </div>
                    ${!result.eligible ? `<div class="alert alert-warning py-1 px-2 small mb-2">${escapeHtml(result.ineligibility_reason)}</div>` : ''}
                    <div class="mt-3">
                        ${result.eligible ? `
                            <button type="button" class="btn btn-sm btn-warning fw-semibold" onclick="ReversalManager.open('${escapeHtml(txn.transaction_id)}')">
                                <i class="bi bi-arrow-counterclockwise me-1"></i>Proceed to Reverse
                            </button>
                        ` : ''}
                    </div>
                `;
            }
        } catch (err) {
            if (elements.lookupResultCard && elements.lookupResultBody) {
                elements.lookupResultCard.style.display = 'block';
                elements.lookupResultBody.innerHTML = `
                    <div class="alert alert-danger py-2 px-3 small mb-0">
                        <i class="bi bi-exclamation-triangle me-1"></i>${escapeHtml(err.message)}
                    </div>
                `;
            }
        }
    }

    function showModalError(msg) {
        if (elements.modalErrorBanner) {
            elements.modalErrorBanner.style.display = 'block';
            elements.modalErrorBanner.textContent = msg;
        }
    }

    function setLoadingState(loading) {
        if (!elements.modalSubmitBtn) return;
        if (loading) {
            elements.modalSubmitBtn.disabled = true;
            elements.modalSubmitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1" role="status"></span>Processing Reversal...';
        } else {
            elements.modalSubmitBtn.innerHTML = '<i class="bi bi-arrow-counterclockwise me-1"></i>Confirm & Reverse';
        }
    }

    function formatMoney(val) {
        if (typeof TxnUtils !== 'undefined' && TxnUtils.formatLKR) {
            return TxnUtils.formatLKR(val);
        }
        const num = Number(val);
        return 'LKR ' + (Number.isFinite(num) ? num.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00');
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    return {
        init,
        open: openModal,
        inspect: inspectTransaction,
        submit: handleSubmit
    };
})();

document.addEventListener('DOMContentLoaded', () => {
    ReversalManager.init();
});
