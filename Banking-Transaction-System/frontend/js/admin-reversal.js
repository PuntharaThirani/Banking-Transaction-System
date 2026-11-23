/**
 * Banking Transaction Error Management System
 * Module: Admin Reversal Management
 *
 * Admin can:
 * 1. View customer reversal requests
 * 2. Inspect request details
 * 3. Approve requests
 * 4. Reject requests
 */

const AdminReversalManager = (() => {

    // Change this path only if your backend folder is elsewhere.
    const API_URL = '../backend/transactions/reversal.php';

    const state = {
        requests: [],
        selectedRequest: null,
        isProcessing: false,
        modal: null
    };

    const getElement = (id) => document.getElementById(id);


    // API

    async function apiRequest(url, options = {}) {

        const response = await fetch(url, {
            credentials: 'same-origin',
            ...options
        });

        let result;

        try {
            result = await response.json();
        } catch (error) {
            console.error('Invalid API response:', error);
            throw new Error('Server returned an invalid response.');
        }

        if (!response.ok || !result || result.success !== true) {
            throw new Error(
                result?.message || 'Request failed.'
            );
        }

        return result;
    }


    // MESSAGE

    function showPageMessage(message, type = 'info') {

        const element = getElement('reversalPageMessage');

        if (!element) return;

        element.className = `alert alert-${type}`;
        element.textContent = message;
        element.classList.remove('d-none');

        if (type === 'success') {
            setTimeout(() => {
                element.classList.add('d-none');
            }, 4000);
        }
    }

    function showModalMessage(message, type = 'danger') {

        const element = getElement('adminReversalModalMessage');

        if (!element) return;

        element.className = `alert alert-${type}`;
        element.textContent = message;
        element.classList.remove('d-none');
    }

    function clearModalMessage() {

        const element = getElement('adminReversalModalMessage');

        if (!element) return;

        element.textContent = '';
        element.classList.add('d-none');
    }


    // FORMAT HELPERS

    function escapeHTML(value) {

        return String(value ?? '').replace(/[&<>"']/g, (char) => {
            const entities = {
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#039;'
            };

            return entities[char];
        });
    }

    function formatCurrency(amount) {

        const value = Number(amount);

        if (!Number.isFinite(value)) {
            return 'Rs. 0.00';
        }

        return 'Rs. ' + value.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    function formatDate(dateValue) {

        if (!dateValue) return '-';

        const date = new Date(
            String(dateValue).replace(' ', 'T')
        );

        if (Number.isNaN(date.getTime())) {
            return String(dateValue);
        }

        return date.toLocaleString('en-GB');
    }

    function formatType(type) {

        const types = {
            DEPOSIT: 'Deposit',
            WITHDRAWAL: 'Withdrawal',
            TRANSFER: 'Transfer'
        };

        return types[type] || type || '-';
    }

    function statusBadge(status) {

        const statuses = {
            PENDING: 'warning',
            APPROVED: 'success',
            REJECTED: 'danger'
        };

        const color = statuses[status] || 'secondary';

        return `<span class="badge bg-${color}">${escapeHTML(status)}</span>`;
    }

    // LOAD REQUESTS

    async function loadRequests() {

        const tableBody = getElement('adminReversalRequests');

        if (!tableBody) {
            console.error('adminReversalRequests table not found.');
            return;
        }

        tableBody.innerHTML = `
            <tr>
                <td colspan="9" class="text-center py-4">
                    <div class="spinner-border spinner-border-sm text-primary"></div>
                    Loading reversal requests...
                </td>
            </tr>
        `;

        try {

            const result = await apiRequest(
                `${API_URL}?action=list`,
                { method: 'GET' }
            );

            // response.php merges extra data into the root JSON object.
            const requests = Array.isArray(result.requests)
                ? result.requests
                : [];

            state.requests = requests;

            renderRequests();

        } catch (error) {

            console.error('Load reversal requests error:', error);

            tableBody.innerHTML = `
                <tr>
                    <td colspan="9" class="text-center text-danger py-4">
                        ${escapeHTML(error.message)}
                    </td>
                </tr>
            `;

            showPageMessage(error.message, 'danger');
        }
    }


    // RENDER TABLE

    function renderRequests() {

        const tableBody = getElement('adminReversalRequests');

        if (!tableBody) return;

        const pendingCount = state.requests.filter(
            request => request.request_status === 'PENDING'
        ).length;

        const countElement = getElement('pendingReversalCount');

        if (countElement) {
            countElement.textContent = `${pendingCount} Pending`;
        }

        if (state.requests.length === 0) {

            tableBody.innerHTML = `
                <tr>
                    <td colspan="9" class="text-center text-muted py-4">
                        <i class="bi bi-inbox fs-3 d-block mb-2"></i>
                        No reversal requests found.
                    </td>
                </tr>
            `;

            return;
        }

        tableBody.innerHTML = state.requests.map(request => {

            const isPending =
                request.request_status === 'PENDING';

            return `
                <tr>
                    <td>${escapeHTML(request.id)}</td>

                    <td>
                        <span class="fw-semibold">
                            ${escapeHTML(request.transaction_id)}
                        </span>
                    </td>

                    <td>${escapeHTML(request.customer_account_id)}</td>

                    <td>${escapeHTML(formatType(request.transaction_type))}</td>

                    <td>${escapeHTML(formatCurrency(request.amount))}</td>

                    <td>
                        <span title="${escapeHTML(request.reason)}">
                            ${escapeHTML(request.reason)}
                        </span>
                    </td>

                    <td>${escapeHTML(formatDate(request.requested_at))}</td>

                    <td>${statusBadge(request.request_status)}</td>

                    <td>
                        <button
                            class="btn btn-sm btn-outline-primary"
                            data-action="view"
                            data-id="${escapeHTML(request.id)}">
                            <i class="bi bi-eye me-1"></i>
                            ${isPending ? 'Review' : 'View'}
                        </button>
                    </td>
                </tr>
            `;

        }).join('');
    }


    // OPEN REQUEST DETAILS

    function openRequest(requestId) {

        const request = state.requests.find(
            item => String(item.id) === String(requestId)
        );

        if (!request) {
            showPageMessage('Reversal request not found.', 'danger');
            return;
        }

        state.selectedRequest = request;

        clearModalMessage();

        getElement('adminReversalNote').value = '';

        getElement('reviewRequestId').textContent =
            request.id ?? '-';

        getElement('reviewTransactionId').textContent =
            request.transaction_id ?? '-';

        getElement('reviewCustomerAccount').textContent =
            request.customer_account_id ?? '-';

        getElement('reviewTransactionType').textContent =
            formatType(request.transaction_type);

        getElement('reviewAmount').textContent =
            formatCurrency(request.amount);

        getElement('reviewStatus').innerHTML =
            statusBadge(request.request_status);

        getElement('reviewCustomerReason').textContent =
            request.reason || '-';

        const approveButton = getElement('approveReversalBtn');
        const rejectButton = getElement('rejectReversalBtn');

        const isPending = request.request_status === 'PENDING';

        approveButton.classList.toggle('d-none', !isPending);
        rejectButton.classList.toggle('d-none', !isPending);

        if (!state.modal) {
            showPageMessage(
                'Bootstrap modal could not be initialized.',
                'danger'
            );
            return;
        }

        state.modal.show();
    }


    // APPROVE / REJECT

    async function reviewRequest(action) {

        if (state.isProcessing) return;

        if (!state.selectedRequest) {
            showModalMessage('Please select a reversal request.');
            return;
        }

        const request = state.selectedRequest;

        if (request.request_status !== 'PENDING') {
            showModalMessage('This request has already been reviewed.');
            return;
        }

        const actionText = action === 'approve'
            ? 'approve this reversal and update account balances'
            : 'reject this reversal request';

        const confirmed = window.confirm(
            `Are you sure you want to ${actionText}?\n\n` +
            `Request ID: ${request.id}\n` +
            `Transaction ID: ${request.transaction_id}`
        );

        if (!confirmed) return;

        const noteElement = getElement('adminReversalNote');

        const adminNote = noteElement
            ? noteElement.value.trim()
            : '';

        if (adminNote.length > 255) {
            showModalMessage('Admin note cannot exceed 255 characters.');
            return;
        }

        state.isProcessing = true;

        const approveButton = getElement('approveReversalBtn');
        const rejectButton = getElement('rejectReversalBtn');

        approveButton.disabled = true;
        rejectButton.disabled = true;

        try {

            const result = await apiRequest(API_URL, {

                method: 'POST',

                headers: {
                    'Content-Type': 'application/json'
                },

                body: JSON.stringify({
                    action: action,
                    request_id: Number(request.id),
                    admin_note: adminNote
                })
            });

            state.modal.hide();

            showPageMessage(
                result.message ||
                `Reversal request ${action}d successfully.`,
                'success'
            );

            state.selectedRequest = null;

            await loadRequests();

        } catch (error) {

            console.error('Reversal review error:', error);

            showModalMessage(error.message, 'danger');

        } finally {

            state.isProcessing = false;

            approveButton.disabled = false;
            rejectButton.disabled = false;
        }
    }

 
    // EVENT LISTENERS

    function init() {

        const modalElement = getElement('adminReversalModal');

        if (
            modalElement &&
            window.bootstrap &&
            window.bootstrap.Modal
        ) {
            state.modal = new window.bootstrap.Modal(modalElement);
        }

        const tableBody = getElement('adminReversalRequests');

        if (tableBody) {

            tableBody.addEventListener('click', (event) => {

                const button = event.target.closest(
                    '[data-action="view"]'
                );

                if (!button) return;

                openRequest(button.dataset.id);
            });
        }

        const refreshButton = getElement(
            'refreshReversalRequests'
        );

        if (refreshButton) {
            refreshButton.addEventListener('click', loadRequests);
        }

        const approveButton = getElement(
            'approveReversalBtn'
        );

        if (approveButton) {
            approveButton.addEventListener('click', () => {
                reviewRequest('approve');
            });
        }

        const rejectButton = getElement(
            'rejectReversalBtn'
        );

        if (rejectButton) {
            rejectButton.addEventListener('click', () => {
                reviewRequest('reject');
            });
        }

        loadRequests();

        console.log('Admin Reversal Manager initialized.');
    }

    return {
        init,
        loadRequests
    };

})();

// INITIALIZE

document.addEventListener('DOMContentLoaded', () => {
    AdminReversalManager.init();
});
