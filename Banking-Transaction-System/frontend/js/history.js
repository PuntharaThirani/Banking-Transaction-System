/**
 * Banking Transaction Error Management System
 * Module: Transaction History (history.js)
 * Responsible: Member 4
 */

const TransactionHistory = (() => {

  
    // 1. STATE MANAGEMENT

    const state = {
        customer: null,
        allTransactions: [],
        filteredTransactions: [],
        filters: {
            search: '',
            type: 'ALL',
            status: 'ALL',
            fromDate: '',
            toDate: '',
            sort: 'desc'
        }
    };

    let elements = {};

    // 2. INITIALIZATION

    function init() {
        cacheElements();
        bindEvents();
        loadTransactionHistory();
    }

    function cacheElements() {

        elements = {
            tableBody: document.getElementById('historyTableBody'),
            emptyState: document.getElementById('historyEmptyState'),
            loadingIndicator: document.getElementById('historyLoadingIndicator'),

            searchInput: document.getElementById('historySearchInput'),
            typeFilter: document.getElementById('historyTypeFilter'),
            statusFilter: document.getElementById('historyStatusFilter'),
            fromDateInput: document.getElementById('historyFromDate'),
            toDateInput: document.getElementById('historyToDate'),
            sortSelect: document.getElementById('historySortSelect'),

            resetBtn: document.getElementById('historyResetBtn'),
            refreshBtn: document.getElementById('historyRefreshBtn'),
            exportCsvBtn: document.getElementById('historyExportCsvBtn'),

            // Summary
            totalCountEl: document.getElementById('summaryTotalCount'),
            totalInflowEl: document.getElementById('summaryTotalInflow'),
            totalOutflowEl: document.getElementById('summaryTotalOutflow'),
            netFlowEl: document.getElementById('summaryNetFlow'),
            filteredCountText: document.getElementById('filteredCountText'),

            // Customer information
            customerNameTop: document.getElementById('customerNameTop'),
            accountBadge: document.getElementById('customerAccountBadge'),
            accountNumberDisplay: document.getElementById('accountNumberDisplay'),
            accountBalanceDisplay: document.getElementById('accountBalanceDisplay'),
            accountTypeDisplay: document.getElementById('accountTypeDisplay'),

            // Transaction detail modal
            detailModalEl: document.getElementById('txnDetailModal'),
            modalCloseBtns: document.querySelectorAll('.close-detail-modal'),

            modalPrintBtn: document.getElementById('modalPrintReceiptBtn'),
            modalTxnId: document.getElementById('modalTxnId'),
            modalStatusBadge: document.getElementById('modalStatusBadge'),
            modalType: document.getElementById('modalType'),
            modalDateTime: document.getElementById('modalDateTime'),
            modalFromAcc: document.getElementById('modalFromAcc'),
            modalToAcc: document.getElementById('modalToAcc'),
            modalAmount: document.getElementById('modalAmount'),
            modalBalanceAfter: document.getElementById('modalBalanceAfter'),

            modalFailureReasonRow: document.getElementById('modalFailureReasonRow'),
            modalFailureReason: document.getElementById('modalFailureReason'),

            modalReversalRow: document.getElementById('modalReversalRow'),
            modalReversalInfo: document.getElementById('modalReversalInfo'),

            modalReverseTxnBtn: document.getElementById('modalReverseTxnBtn')
        };
    }

 
    // 3. EVENT HANDLERS

    function bindEvents() {

        if (elements.searchInput) {
            elements.searchInput.addEventListener('input', (e) => {
                state.filters.search = e.target.value.trim().toLowerCase();
                applyFilters();
            });
        }

        if (elements.typeFilter) {
            elements.typeFilter.addEventListener('change', (e) => {
                state.filters.type = e.target.value;
                applyFilters();
            });
        }

        if (elements.statusFilter) {
            elements.statusFilter.addEventListener('change', (e) => {
                state.filters.status = e.target.value;
                applyFilters();
            });
        }

        if (elements.fromDateInput) {
            elements.fromDateInput.addEventListener('change', (e) => {
                state.filters.fromDate = e.target.value;
                applyFilters();
            });
        }

        if (elements.toDateInput) {
            elements.toDateInput.addEventListener('change', (e) => {
                state.filters.toDate = e.target.value;
                applyFilters();
            });
        }

        if (elements.sortSelect) {
            elements.sortSelect.addEventListener('change', (e) => {
                state.filters.sort = e.target.value;
                applyFilters();
            });
        }

        if (elements.resetBtn) {
            elements.resetBtn.addEventListener('click', resetFilters);
        }

        if (elements.refreshBtn) {
            elements.refreshBtn.addEventListener('click', loadTransactionHistory);
        }

        if (elements.exportCsvBtn) {
            elements.exportCsvBtn.addEventListener('click', exportTransactionsToCSV);
        }

        // Close modal buttons
        if (elements.modalCloseBtns) {
            elements.modalCloseBtns.forEach(btn => {
                btn.addEventListener('click', closeDetailModal);
            });
        }

        // Close modal when clicking outside
        if (elements.detailModalEl) {
            elements.detailModalEl.addEventListener('click', (e) => {
                if (e.target === elements.detailModalEl) {
                    closeDetailModal();
                }
            });
        }

        // Print receipt
        if (elements.modalPrintBtn) {
            elements.modalPrintBtn.addEventListener('click', () => {
                window.print();
            });
        }

        // Open reversal manager
        if (elements.modalReverseTxnBtn) {
            elements.modalReverseTxnBtn.addEventListener('click', () => {

                const txnId = elements.modalTxnId
                    ? elements.modalTxnId.textContent.trim()
                    : '';

                if (txnId && typeof ReversalManager !== 'undefined') {
                    ReversalManager.open(txnId);
                } else {
                    showToast('Reversal feature is not available.', 'warning');
                }
            });
        }
    }

   
    // 4. LOAD TRANSACTION HISTORY

    async function loadTransactionHistory() {

        showLoading(true);

        if (elements.refreshBtn) {
            elements.refreshBtn.disabled = true;
        }

        try {

            const res = await fetch(
                '../backend/customer/customer_transactions.php',
                {
                    method: 'GET',
                    credentials: 'same-origin',
                    headers: {
                        'Accept': 'application/json'
                    }
                }
            );

            if (res.status === 401) {
                window.location.replace('customer-login.html');
                return;
            }

            const data = await res.json().catch(() => ({}));

            if (!res.ok || data.success === false) {
                throw new Error(
                    data.message || 'Unable to load transaction history.'
                );
            }

            state.customer = data.customer || null;

            state.allTransactions = Array.isArray(data.transactions)
                ? data.transactions
                : [];

            updateCustomerHeader();
            applyFilters();

            showToast('Transaction history loaded successfully.', 'success');

        } catch (error) {

            console.error('Transaction History Error:', error);

            renderErrorState(
                error.message || 'Failed to load transaction history.'
            );

            showToast('Unable to load transaction history.', 'error');

        } finally {

            showLoading(false);

            if (elements.refreshBtn) {
                elements.refreshBtn.disabled = false;
            }
        }
    }

  
    // 5. CUSTOMER HEADER

    function updateCustomerHeader() {

        if (!state.customer) return;

        const customer = state.customer;

        const name = customer.customer_name || 'Customer';
        const accountNumber = customer.account_number || 'N/A';
        const accountType = customer.account_type || 'Savings';
        const balance = formatCurrency(customer.balance ?? 0);

        setText(elements.customerNameTop, name);

        setText(
            elements.accountBadge,
            `${accountType} • ${accountNumber}`
        );

        setText(elements.accountNumberDisplay, accountNumber);
        setText(elements.accountBalanceDisplay, balance);
        setText(elements.accountTypeDisplay, accountType);
    }

   
    // 6. FILTER TRANSACTIONS

    function applyFilters() {

        let list = [...state.allTransactions];

        const filters = state.filters;

        // Type filter
        if (filters.type !== 'ALL') {

            list = list.filter(txn =>
                String(txn.transaction_type || '').toUpperCase() ===
                filters.type.toUpperCase()
            );
        }

        // Status filter
        if (filters.status !== 'ALL') {

            list = list.filter(txn =>
                String(txn.status || '').toUpperCase() ===
                filters.status.toUpperCase()
            );
        }

        // From date
        if (filters.fromDate) {

            list = list.filter(txn => {

                const txnDate = getDatePart(txn.created_at);

                return txnDate && txnDate >= filters.fromDate;
            });
        }

        // To date
        if (filters.toDate) {

            list = list.filter(txn => {

                const txnDate = getDatePart(txn.created_at);

                return txnDate && txnDate <= filters.toDate;
            });
        }

        // Search filter
        if (filters.search) {

            const keyword = filters.search;

            list = list.filter(txn => {

                const searchableValues = [
                    txn.transaction_id,
                    txn.transaction_type,
                    txn.status,
                    txn.from_account,
                    txn.to_account,
                    txn.failure_reason,
                    txn.reverses_transaction_id
                ];

                return searchableValues.some(value =>
                    String(value || '').toLowerCase().includes(keyword)
                );
            });
        }

        // Sorting
        list.sort((a, b) => {

            const timeA = getTimestamp(a.created_at);
            const timeB = getTimestamp(b.created_at);

            return filters.sort === 'asc'
                ? timeA - timeB
                : timeB - timeA;
        });

        state.filteredTransactions = list;

        updateSummaryMetrics(list);
        renderTable(list);
    }

 
    // 7. SUMMARY METRICS

    function updateSummaryMetrics(transactions) {

        let totalInflow = 0;
        let totalOutflow = 0;

        const customerAccount = state.customer
            ? String(state.customer.account_number || '')
            : '';

        transactions.forEach(txn => {

            const status = String(txn.status || '').toUpperCase();

            // Failed and reversed original transactions are not counted.
            if (status !== 'SUCCESS') return;

            const amount = Number(txn.amount) || 0;
            const type = String(txn.transaction_type || '').toUpperCase();

            let isCredit = false;
            let isDebit = false;

            if (type === 'DEPOSIT') {

                isCredit = true;

            } else if (type === 'WITHDRAWAL') {

                isDebit = true;

            } else {

                const fromAccount = String(txn.from_account || '');
                const toAccount = String(txn.to_account || '');

                if (txn.entry_type) {

                    const entryType = String(txn.entry_type).toUpperCase();

                    isCredit = entryType === 'CREDIT';
                    isDebit = entryType === 'DEBIT';

                } else {

                    isCredit =
                        toAccount === customerAccount &&
                        fromAccount !== customerAccount;

                    isDebit =
                        fromAccount === customerAccount;
                }

                if (type === 'REVERSAL') {
                    // Reversal direction depends on the actual account entries.
                    // Do not infer a direction if the API does not provide it.
                }
            }

            if (isCredit) {
                totalInflow += amount;
            }

            if (isDebit) {
                totalOutflow += amount;
            }
        });

        const netFlow = totalInflow - totalOutflow;

        setText(
            elements.totalCountEl,
            transactions.length
        );

        setText(
            elements.totalInflowEl,
            formatCurrency(totalInflow)
        );

        setText(
            elements.totalOutflowEl,
            formatCurrency(totalOutflow)
        );

        if (elements.netFlowEl) {

            elements.netFlowEl.textContent =
                (netFlow >= 0 ? '+' : '') + formatCurrency(netFlow);

            elements.netFlowEl.style.color =
                netFlow >= 0 ? '#07845a' : '#c0392b';
        }

        setText(
            elements.filteredCountText,
            `Showing ${transactions.length} of ${state.allTransactions.length} transactions`
        );
    }

   
    // 8. RENDER TRANSACTION TABLE

    function renderTable(transactions) {

        if (!elements.tableBody) return;

        if (transactions.length === 0) {

            elements.tableBody.innerHTML = '';

            if (elements.emptyState) {
                elements.emptyState.style.display = 'block';
            }

            return;
        }

        if (elements.emptyState) {
            elements.emptyState.style.display = 'none';
        }

        const customerAccount = state.customer
            ? String(state.customer.account_number || '')
            : '';

        const rowsHTML = transactions.map(txn => {

            const txnId = String(txn.transaction_id || 'N/A');
            const safeTxnId = escapeHTML(txnId);

            const type = String(
                txn.transaction_type || 'UNKNOWN'
            ).toUpperCase();

            const status = String(
                txn.status || 'UNKNOWN'
            ).toUpperCase();

            const amount = Number(txn.amount) || 0;

            const amountFormatted = formatCurrency(amount);
            const dateFormatted = formatDateTime(txn.created_at);

            const fromAccount = String(txn.from_account || '');
            const toAccount = String(txn.to_account || '');

            const isCredit =
                type === 'DEPOSIT' ||
                String(txn.entry_type || '').toUpperCase() === 'CREDIT' ||
                (toAccount === customerAccount &&
                    fromAccount !== customerAccount);

            let directionLabel = '—';
            let amountSign = '';
            let amountClass = 'text-muted';

            // Deposit
            if (type === 'DEPOSIT') {

                directionLabel = `
                    <span class="text-secondary">
                        <i class="bi bi-box-arrow-in-down me-1"></i>
                        Deposit to self
                    </span>
                `;

                amountSign = '+ ';
                amountClass = 'text-success fw-bold';

            }

            // Withdrawal
            else if (type === 'WITHDRAWAL') {

                directionLabel = `
                    <span class="text-secondary">
                        <i class="bi bi-box-arrow-up-right me-1"></i>
                        Cash Withdrawal
                    </span>
                `;

                amountSign = '- ';
                amountClass = 'text-danger fw-bold';

            }

            // Transfer
            else if (type === 'TRANSFER') {

                if (isCredit) {

                    directionLabel = `
                        <span class="text-secondary">
                            <i class="bi bi-arrow-down-left text-success me-1"></i>
                            From ${escapeHTML(fromAccount || 'Unknown')}
                        </span>
                    `;

                    amountSign = '+ ';
                    amountClass = 'text-success fw-bold';

                } else {

                    directionLabel = `
                        <span class="text-secondary">
                            <i class="bi bi-arrow-up-right text-danger me-1"></i>
                            To ${escapeHTML(toAccount || 'Unknown')}
                        </span>
                    `;

                    amountSign = '- ';
                    amountClass = 'text-danger fw-bold';
                }
            }

            // Reversal
            else if (type === 'REVERSAL') {

                directionLabel = `
                    <span class="text-warning-emphasis">
                        <i class="bi bi-arrow-counterclockwise me-1"></i>
                        Reversal:
                        ${escapeHTML(txn.reverses_transaction_id || '')}
                    </span>
                `;

                if (isCredit) {
                    amountSign = '+ ';
                    amountClass = 'text-success fw-bold';
                } else {
                    amountSign = '- ';
                    amountClass = 'text-danger fw-bold';
                }
            }

            // Failed transactions
            if (status === 'FAILED' || status === 'ROLLED_BACK') {

                amountSign = '';
                amountClass = 'text-muted text-decoration-line-through';
            }

            const balanceAfter =
                txn.balance_after !== null &&
                txn.balance_after !== undefined &&
                txn.balance_after !== ''
                    ? formatCurrency(txn.balance_after)
                    : '—';

            return `
                <tr class="history-row" data-id="${safeTxnId}">

                    <td>
                        <div class="d-flex align-items-center gap-2">

                            <code class="fw-semibold text-primary"
                                  style="font-size:11px;">
                                ${safeTxnId}
                            </code>

                            <button
                                type="button"
                                class="btn btn-sm btn-link p-0 text-muted copy-id-btn"
                                data-id="${safeTxnId}"
                                title="Copy Transaction ID">

                                <i class="bi bi-clipboard"></i>

                            </button>

                        </div>
                    </td>

                    <td>${getTypeBadgeHtml(type)}</td>

                    <td>${directionLabel}</td>

                    <td class="text-nowrap text-secondary"
                        style="font-size:11px;">
                        ${escapeHTML(dateFormatted)}
                    </td>

                    <td class="text-nowrap ${amountClass}">
                        ${amountSign}${escapeHTML(amountFormatted)}
                    </td>

                    <td class="text-nowrap text-secondary fw-semibold">
                        ${escapeHTML(balanceAfter)}
                    </td>

                    <td>${getStatusBadgeHtml(status)}</td>

                    <td class="text-end">

                        <button
                            type="button"
                            class="btn btn-sm btn-outline-secondary view-detail-btn"
                            data-id="${safeTxnId}">

                            <i class="bi bi-receipt me-1"></i>
                            Receipt

                        </button>

                    </td>

                </tr>
            `;

        }).join('');

        elements.tableBody.innerHTML = rowsHTML;

        // Copy buttons
        elements.tableBody.querySelectorAll('.copy-id-btn')
            .forEach(btn => {

                btn.addEventListener('click', (e) => {

                    e.stopPropagation();

                    copyToClipboard(btn.dataset.id);
                });
            });

        // Receipt buttons
        elements.tableBody.querySelectorAll('.view-detail-btn')
            .forEach(btn => {

                btn.addEventListener('click', (e) => {

                    e.stopPropagation();

                    openDetailModal(btn.dataset.id);
                });
            });

        // Row click
        elements.tableBody.querySelectorAll('.history-row')
            .forEach(row => {

                row.addEventListener('click', () => {

                    openDetailModal(row.dataset.id);
                });
            });
    }

   
    // 9. TRANSACTION TYPE BADGES

    function getTypeBadgeHtml(type) {

        switch (type) {

            case 'DEPOSIT':
                return `
                    <span class="badge bg-success-subtle text-success border border-success-subtle">
                        <i class="bi bi-plus-circle me-1"></i>Deposit
                    </span>
                `;

            case 'WITHDRAWAL':
                return `
                    <span class="badge bg-danger-subtle text-danger border border-danger-subtle">
                        <i class="bi bi-dash-circle me-1"></i>Withdrawal
                    </span>
                `;

            case 'TRANSFER':
                return `
                    <span class="badge bg-primary-subtle text-primary border border-primary-subtle">
                        <i class="bi bi-arrow-left-right me-1"></i>Transfer
                    </span>
                `;

            case 'REVERSAL':
                return `
                    <span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle">
                        <i class="bi bi-arrow-counterclockwise me-1"></i>Reversal
                    </span>
                `;

            default:
                return `
                    <span class="badge bg-secondary-subtle text-secondary">
                        ${escapeHTML(type)}
                    </span>
                `;
        }
    }

   
    // 10. TRANSACTION STATUS BADGES

    function getStatusBadgeHtml(status) {

        switch (status) {

            case 'SUCCESS':
                return `
                    <span class="badge bg-success text-white">
                        <i class="bi bi-check2-circle me-1"></i>Success
                    </span>
                `;

            case 'REVERSED':
                return `
                    <span class="badge bg-warning text-dark">
                        <i class="bi bi-arrow-counterclockwise me-1"></i>Reversed
                    </span>
                `;

            case 'FAILED':
                return `
                    <span class="badge bg-danger text-white">
                        <i class="bi bi-x-circle me-1"></i>Failed
                    </span>
                `;

            case 'ROLLED_BACK':
                return `
                    <span class="badge bg-secondary text-white">
                        <i class="bi bi-arrow-repeat me-1"></i>Rolled Back
                    </span>
                `;

            default:
                return `
                    <span class="badge bg-light text-dark">
                        ${escapeHTML(status)}
                    </span>
                `;
        }
    }

  
    // 11. TRANSACTION DETAIL MODAL

    function openDetailModal(txnId) {

        const txn = state.allTransactions.find(t =>
            String(t.transaction_id) === String(txnId)
        );

        if (!txn || !elements.detailModalEl) return;

        const type = String(
            txn.transaction_type || 'UNKNOWN'
        ).toUpperCase();

        const status = String(
            txn.status || 'UNKNOWN'
        ).toUpperCase();

        const amount = Number(txn.amount) || 0;

        setText(elements.modalTxnId, txn.transaction_id || 'N/A');

        if (elements.modalStatusBadge) {
            elements.modalStatusBadge.innerHTML =
                getStatusBadgeHtml(status);
        }

        if (elements.modalType) {
            elements.modalType.innerHTML =
                getTypeBadgeHtml(type);
        }

        setText(
            elements.modalDateTime,
            formatDateTime(txn.created_at)
        );

        setText(
            elements.modalFromAcc,
            txn.from_account || '— (Direct Deposit)'
        );

        setText(
            elements.modalToAcc,
            txn.to_account || '— (Direct Withdrawal)'
        );

        setText(
            elements.modalAmount,
            formatCurrency(amount)
        );

        setText(
            elements.modalBalanceAfter,
            txn.balance_after !== null &&
            txn.balance_after !== undefined &&
            txn.balance_after !== ''
                ? formatCurrency(txn.balance_after)
                : '—'
        );

        // Failure reason (optional API field)
        if (elements.modalFailureReasonRow) {

            if (txn.failure_reason) {

                elements.modalFailureReasonRow.style.display = 'table-row';

                setText(
                    elements.modalFailureReason,
                    txn.failure_reason
                );

            } else {

                elements.modalFailureReasonRow.style.display = 'none';
            }
        }

        // Reversal information
        if (elements.modalReversalRow) {

            if (txn.reverses_transaction_id || status === 'REVERSED') {

                elements.modalReversalRow.style.display = 'table-row';

                setText(
                    elements.modalReversalInfo,
                    txn.reverses_transaction_id
                        ? `Reverses original transaction: ${txn.reverses_transaction_id}`
                        : 'This transaction was reversed.'
                );

            } else {

                elements.modalReversalRow.style.display = 'none';
            }
        }

        // Reverse button
        if (elements.modalReverseTxnBtn) {

            const canReverse =
                status === 'SUCCESS' &&
                type !== 'REVERSAL';

            elements.modalReverseTxnBtn.style.display =
                canReverse ? 'inline-block' : 'none';
        }

        elements.detailModalEl.style.display = 'flex';
    }

    function closeDetailModal() {

        if (elements.detailModalEl) {
            elements.detailModalEl.style.display = 'none';
        }
    }


    // 12. RESET FILTERS

    function resetFilters() {

        state.filters = {
            search: '',
            type: 'ALL',
            status: 'ALL',
            fromDate: '',
            toDate: '',
            sort: 'desc'
        };

        if (elements.searchInput) {
            elements.searchInput.value = '';
        }

        if (elements.typeFilter) {
            elements.typeFilter.value = 'ALL';
        }

        if (elements.statusFilter) {
            elements.statusFilter.value = 'ALL';
        }

        if (elements.fromDateInput) {
            elements.fromDateInput.value = '';
        }

        if (elements.toDateInput) {
            elements.toDateInput.value = '';
        }

        if (elements.sortSelect) {
            elements.sortSelect.value = 'desc';
        }

        applyFilters();
    }

    // 13. EXPORT CSV

    function exportTransactionsToCSV() {

        const transactions = state.filteredTransactions;

        if (!transactions || transactions.length === 0) {

            showToast('No transactions to export.', 'warning');

            return;
        }

        const headers = [
            'Transaction ID',
            'Type',
            'From Account',
            'To Account',
            'Amount (LKR)',
            'Balance After (LKR)',
            'Status',
            'Date',
            'Failure Reason',
            'Reverses Transaction ID'
        ];

        const csvRows = [
            headers.map(csvEscape).join(',')
        ];

        transactions.forEach(txn => {

            const row = [

                txn.transaction_id || '',
                txn.transaction_type || '',
                txn.from_account || '',
                txn.to_account || '',

                Number(txn.amount || 0).toFixed(2),

                txn.balance_after !== null &&
                txn.balance_after !== undefined
                    ? Number(txn.balance_after).toFixed(2)
                    : '',

                txn.status || '',
                txn.created_at || '',
                txn.failure_reason || '',
                txn.reverses_transaction_id || ''

            ];

            csvRows.push(row.map(csvEscape).join(','));
        });

        const csvContent =
            '\uFEFF' + csvRows.join('\r\n');

        const blob = new Blob(
            [csvContent],
            { type: 'text/csv;charset=utf-8;' }
        );

        const url = URL.createObjectURL(blob);

        const link = document.createElement('a');

        link.href = url;

        link.download =
            `Transaction_History_${getLocalDateString()}.csv`;

        document.body.appendChild(link);

        link.click();

        document.body.removeChild(link);

        URL.revokeObjectURL(url);

        showToast(
            'Transactions exported successfully.',
            'success'
        );
    }

    function csvEscape(value) {

        let text = String(value ?? '');

        // Protect spreadsheet users from formula injection.
        if (/^[\s]*[=+\-@]/.test(text)) {
            text = "'" + text;
        }

        return '"' + text.replace(/"/g, '""') + '"';
    }


    // 14. COPY TRANSACTION ID

    async function copyToClipboard(text) {

        if (!text) return;

        try {

            if (navigator.clipboard && window.isSecureContext) {

                await navigator.clipboard.writeText(text);

            } else {

                const textarea = document.createElement('textarea');

                textarea.value = text;
                textarea.style.position = 'fixed';
                textarea.style.opacity = '0';

                document.body.appendChild(textarea);

                textarea.select();

                const copied = document.execCommand('copy');

                document.body.removeChild(textarea);

                if (!copied) {
                    throw new Error('Copy command failed.');
                }
            }

            showToast('Transaction ID copied.', 'success');

        } catch (error) {

            console.error('Clipboard Error:', error);

            showToast('Unable to copy transaction ID.', 'error');
        }
    }


    // 15. LOADING STATE

    function showLoading(show) {

        if (elements.loadingIndicator) {
            elements.loadingIndicator.style.display =
                show ? 'block' : 'none';
        }

        if (elements.tableBody) {
            elements.tableBody.style.opacity =
                show ? '0.5' : '1';
        }
    }


    // 16. ERROR STATE

    function renderErrorState(message) {

        if (!elements.tableBody) return;

        if (elements.emptyState) {
            elements.emptyState.style.display = 'none';
        }

        elements.tableBody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center text-danger py-4">

                    <i class="bi bi-exclamation-octagon fs-3 d-block mb-2"></i>

                    <strong>${escapeHTML(message)}</strong>

                    <div class="mt-2">

                        <button
                            type="button"
                            class="btn btn-sm btn-outline-primary"
                            id="historyTryAgainBtn">

                            <i class="bi bi-arrow-clockwise me-1"></i>
                            Try Again

                        </button>

                    </div>

                </td>
            </tr>
        `;

        const retryBtn = document.getElementById('historyTryAgainBtn');

        if (retryBtn) {
            retryBtn.addEventListener('click', loadTransactionHistory);
        }
    }


    // 17. HELPER FUNCTIONS

    function formatCurrency(value) {

        if (typeof TxnUtils !== 'undefined' &&
            typeof TxnUtils.formatLKR === 'function') {

            return TxnUtils.formatLKR(value);
        }

        const number = Number(value);

        if (!Number.isFinite(number)) {
            return 'LKR 0.00';
        }

        return 'LKR ' + number.toLocaleString('en-LK', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    function formatDateTime(value) {

        if (!value) return 'N/A';

        const date = parseDate(value);

        if (Number.isNaN(date.getTime())) {
            return String(value);
        }

        return date.toLocaleString('en-LK', {
            year: 'numeric',
            month: 'short',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    function parseDate(value) {

        if (!value) return new Date(NaN);

        // MySQL DATETIME: YYYY-MM-DD HH:mm:ss
        // Interpret as local time rather than UTC.
        const text = String(value);

        const match = text.match(
            /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/
        );

        if (match) {

            return new Date(
                Number(match[1]),
                Number(match[2]) - 1,
                Number(match[3]),
                Number(match[4]),
                Number(match[5]),
                Number(match[6] || 0)
            );
        }

        return new Date(text);
    }

    function getTimestamp(value) {

        const date = parseDate(value);

        const timestamp = date.getTime();

        return Number.isNaN(timestamp) ? 0 : timestamp;
    }

    function getDatePart(value) {

        if (!value) return '';

        return String(value).substring(0, 10);
    }

    function getLocalDateString() {

        const now = new Date();

        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');

        return `${year}-${month}-${day}`;
    }

    function escapeHTML(value) {

        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function setText(element, value) {

        if (element) {
            element.textContent = String(value ?? '');
        }
    }

    function showToast(message, type = 'info') {

        if (typeof TxnUtils !== 'undefined' &&
            typeof TxnUtils.showToast === 'function') {

            TxnUtils.showToast(message, type);

        } else if (type === 'error' || type === 'warning') {

            console.warn(message);
        }
    }


    // 18. PUBLIC METHODS

    return {

        init,

        refresh: loadTransactionHistory,

        exportCSV: exportTransactionsToCSV,

        resetFilters,

        getState: () => state
    };

})();


// 19. PAGE LOAD

document.addEventListener('DOMContentLoaded', () => {

    TransactionHistory.init();

});
