/**
 * Banking Transaction Error Management System
 * Module: Transaction History (history.js)
 * Responsible: Member 4
 */

const TransactionHistory = (() => {
    // State management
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

    // DOM Elements Cache
    let elements = {};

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
            
            // Summary elements
            totalCountEl: document.getElementById('summaryTotalCount'),
            totalInflowEl: document.getElementById('summaryTotalInflow'),
            totalOutflowEl: document.getElementById('summaryTotalOutflow'),
            netFlowEl: document.getElementById('summaryNetFlow'),
            filteredCountText: document.getElementById('filteredCountText'),

            // Topbar / Account info
            customerNameTop: document.getElementById('customerNameTop'),
            accountBadge: document.getElementById('customerAccountBadge'),
            accountNumberDisplay: document.getElementById('accountNumberDisplay'),
            accountBalanceDisplay: document.getElementById('accountBalanceDisplay'),
            accountTypeDisplay: document.getElementById('accountTypeDisplay'),

            // Detail Modal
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
            elements.resetBtn.addEventListener('click', () => {
                resetFilters();
            });
        }

        if (elements.refreshBtn) {
            elements.refreshBtn.addEventListener('click', () => {
                loadTransactionHistory();
            });
        }

        if (elements.exportCsvBtn) {
            elements.exportCsvBtn.addEventListener('click', () => {
                exportTransactionsToCSV();
            });
        }

        // Modal Close handlers
        if (elements.modalCloseBtns) {
            elements.modalCloseBtns.forEach(btn => {
                btn.addEventListener('click', closeDetailModal);
            });
        }

        if (elements.detailModalEl) {
            elements.detailModalEl.addEventListener('click', (e) => {
                if (e.target === elements.detailModalEl) {
                    closeDetailModal();
                }
            });
        }

        if (elements.modalPrintBtn) {
            elements.modalPrintBtn.addEventListener('click', () => {
                window.print();
            });
        }

        if (elements.modalReverseTxnBtn) {
            elements.modalReverseTxnBtn.addEventListener('click', () => {
                const txnId = elements.modalTxnId ? elements.modalTxnId.textContent : null;
                if (txnId && typeof ReversalManager !== 'undefined') {
                    ReversalManager.open(txnId);
                }
            });
        }
    }

    async function loadTransactionHistory() {
        showLoading(true);

        try {
            const res = await fetch('../backend/customer/customer_transactions.php', {
                credentials: 'same-origin',
                headers: { 'Accept': 'application/json' }
            });

            if (res.status === 401) {
                window.location.replace('customer-login.html');
                return;
            }

            const data = await res.json().catch(() => ({}));

            if (!res.ok || data.success === false) {
                throw new Error(data.message || 'Unable to load transaction history.');
            }

            state.customer = data.customer || null;
            state.allTransactions = Array.isArray(data.transactions) ? data.transactions : [];

            updateCustomerHeader();
            applyFilters();

            if (typeof TxnUtils !== 'undefined' && TxnUtils.showToast) {
                TxnUtils.showToast('Transaction history updated.', 'info');
            }
        } catch (err) {
            console.error('History load error:', err);
            renderErrorState(err.message || 'Failed to load transaction history.');
        } finally {
            showLoading(false);
        }
    }

    function updateCustomerHeader() {
        if (!state.customer) return;

        const cust = state.customer;
        const name = cust.customer_name || 'Customer';
        const accNo = cust.account_number || 'N/A';
        const type = cust.account_type || 'Savings';
        const balance = formatCurrency(cust.balance ?? 0);

        if (elements.customerNameTop) elements.customerNameTop.textContent = name;
        if (elements.accountBadge) elements.accountBadge.textContent = `${type} • ${accNo}`;
        if (elements.accountNumberDisplay) elements.accountNumberDisplay.textContent = accNo;
        if (elements.accountBalanceDisplay) elements.accountBalanceDisplay.textContent = balance;
        if (elements.accountTypeDisplay) elements.accountTypeDisplay.textContent = type;
    }

    function applyFilters() {
        let list = [...state.allTransactions];
        const { search, type, status, fromDate, toDate, sort } = state.filters;

        // Filter: Type
        if (type !== 'ALL') {
            list = list.filter(txn => (txn.transaction_type || '').toUpperCase() === type.toUpperCase());
        }

        // Filter: Status
        if (status !== 'ALL') {
            list = list.filter(txn => (txn.status || '').toUpperCase() === status.toUpperCase());
        }

        // Filter: Date Range
        if (fromDate) {
            const fromTime = new Date(`${fromDate}T00:00:00`).getTime();
            list = list.filter(txn => {
                const txnTime = new Date(String(txn.created_at).replace(' ', 'T')).getTime();
                return txnTime >= fromTime;
            });
        }

        if (toDate) {
            const toTime = new Date(`${toDate}T23:59:59`).getTime();
            list = list.filter(txn => {
                const txnTime = new Date(String(txn.created_at).replace(' ', 'T')).getTime();
                return txnTime <= toTime;
            });
        }

        // Filter: Search Keyword
        if (search) {
            list = list.filter(txn => {
                const id = String(txn.transaction_id || '').toLowerCase();
                const fromAcc = String(txn.from_account || '').toLowerCase();
                const toAcc = String(txn.to_account || '').toLowerCase();
                const reason = String(txn.failure_reason || '').toLowerCase();
                const typeStr = String(txn.transaction_type || '').toLowerCase();

                return id.includes(search) || fromAcc.includes(search) || toAcc.includes(search) || reason.includes(search) || typeStr.includes(search);
            });
        }

        // Sorting
        list.sort((a, b) => {
            const timeA = new Date(String(a.created_at).replace(' ', 'T')).getTime() || 0;
            const timeB = new Date(String(b.created_at).replace(' ', 'T')).getTime() || 0;
            return sort === 'asc' ? timeA - timeB : timeB - timeA;
        });

        state.filteredTransactions = list;

        updateSummaryMetrics(list);
        renderTable(list);
    }

    function updateSummaryMetrics(transactions) {
        let totalCount = transactions.length;
        let totalInflow = 0;
        let totalOutflow = 0;
        const custAcc = state.customer ? state.customer.account_number : null;

        transactions.forEach(txn => {
            const amount = Number(txn.amount) || 0;
            const isSuccess = txn.status === 'SUCCESS' || txn.status === 'REVERSED';

            if (!isSuccess) return;

            const isCredit = txn.entry_type === 'CREDIT' || (txn.to_account && txn.to_account === custAcc && txn.from_account !== custAcc);
            const isDebit = txn.entry_type === 'DEBIT' || (txn.from_account && txn.from_account === custAcc);

            if (isCredit) {
                totalInflow += amount;
            } else if (isDebit) {
                totalOutflow += amount;
            }
        });

        const netFlow = totalInflow - totalOutflow;

        if (elements.totalCountEl) elements.totalCountEl.textContent = totalCount;
        if (elements.totalInflowEl) elements.totalInflowEl.textContent = formatCurrency(totalInflow);
        if (elements.totalOutflowEl) elements.totalOutflowEl.textContent = formatCurrency(totalOutflow);
        if (elements.netFlowEl) {
            elements.netFlowEl.textContent = (netFlow >= 0 ? '+' : '') + formatCurrency(netFlow);
            elements.netFlowEl.style.color = netFlow >= 0 ? '#07845a' : '#c0392b';
        }
        if (elements.filteredCountText) {
            elements.filteredCountText.textContent = `Showing ${totalCount} of ${state.allTransactions.length} transactions`;
        }
    }

    function renderTable(transactions) {
        if (!elements.tableBody) return;

        if (transactions.length === 0) {
            elements.tableBody.innerHTML = '';
            if (elements.emptyState) elements.emptyState.style.display = 'block';
            return;
        }

        if (elements.emptyState) elements.emptyState.style.display = 'none';

        const custAcc = state.customer ? state.customer.account_number : '';

        const rowsHtml = transactions.map(txn => {
            const txnId = escapeHTML(txn.transaction_id || 'N/A');
            const type = (txn.transaction_type || '').toUpperCase();
            const status = (txn.status || 'SUCCESS').toUpperCase();
            const amountNum = Number(txn.amount) || 0;
            const amountFormatted = formatCurrency(amountNum);
            const dateFormatted = formatDateTime(txn.created_at);

            // Flow direction & details
            let directionLabel = '';
            let amountSign = '';
            let amountClass = 'text-muted';

            const isCredit = txn.entry_type === 'CREDIT' || (txn.to_account && txn.to_account === custAcc && txn.from_account !== custAcc);
            const isDebit = txn.entry_type === 'DEBIT' || (txn.from_account && txn.from_account === custAcc);

            if (type === 'DEPOSIT') {
                directionLabel = '<span class="text-secondary"><i class="bi bi-box-arrow-in-down me-1"></i>Deposit to self</span>';
                amountSign = '+ ';
                amountClass = 'text-success fw-bold';
            } else if (type === 'WITHDRAWAL') {
                directionLabel = '<span class="text-secondary"><i class="bi bi-box-arrow-up-right me-1"></i>Cash Withdrawal</span>';
                amountSign = '- ';
                amountClass = 'text-danger fw-bold';
            } else if (type === 'TRANSFER') {
                if (isCredit) {
                    directionLabel = `<span class="text-secondary"><i class="bi bi-arrow-down-left text-success me-1"></i>From ${escapeHTML(txn.from_account || 'Unknown')}</span>`;
                    amountSign = '+ ';
                    amountClass = 'text-success fw-bold';
                } else {
                    directionLabel = `<span class="text-secondary"><i class="bi bi-arrow-up-right text-danger me-1"></i>To ${escapeHTML(txn.to_account || 'Unknown')}</span>`;
                    amountSign = '- ';
                    amountClass = 'text-danger fw-bold';
                }
            } else if (type === 'REVERSAL') {
                directionLabel = `<span class="text-warning-emphasis"><i class="bi bi-arrow-counterclockwise me-1"></i>Reversal: ${escapeHTML(txn.reverses_transaction_id || '')}</span>`;
                if (isCredit) {
                    amountSign = '+ ';
                    amountClass = 'text-success fw-bold';
                } else {
                    amountSign = '- ';
                    amountClass = 'text-danger fw-bold';
                }
            }

            if (status === 'FAILED' || status === 'ROLLED_BACK') {
                amountSign = '';
                amountClass = 'text-muted text-decoration-line-through';
            }

            // Post balance
            const balanceAfter = txn.balance_after !== null && txn.balance_after !== undefined
                ? formatCurrency(txn.balance_after)
                : '—';

            // Type badge
            const typeBadge = getTypeBadgeHtml(type);

            // Status badge
            const statusBadge = getStatusBadgeHtml(status);

            return `
                <tr class="history-row" data-id="${txnId}">
                    <td>
                        <div class="d-flex align-items-center gap-2">
                            <code class="fw-semibold text-primary" style="font-size: 11px;">${txnId}</code>
                            <button class="btn btn-sm btn-link p-0 text-muted copy-id-btn" data-id="${txnId}" title="Copy Transaction ID">
                                <i class="bi bi-clipboard"></i>
                            </button>
                        </div>
                    </td>
                    <td>${typeBadge}</td>
                    <td>${directionLabel}</td>
                    <td class="text-nowrap text-secondary" style="font-size: 11px;">${dateFormatted}</td>
                    <td class="text-nowrap ${amountClass}">${amountSign}${amountFormatted}</td>
                    <td class="text-nowrap text-secondary fw-semibold">${balanceAfter}</td>
                    <td>${statusBadge}</td>
                    <td class="text-end">
                        <button class="btn btn-sm btn-outline-secondary view-detail-btn" data-id="${txnId}">
                            <i class="bi bi-receipt me-1"></i>Receipt
                        </button>
                    </td>
                </tr>
            `;
        }).join('');

        elements.tableBody.innerHTML = rowsHtml;

        // Attach event listeners for copy buttons and receipt buttons
        elements.tableBody.querySelectorAll('.copy-id-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                copyToClipboard(btn.dataset.id);
            });
        });

        elements.tableBody.querySelectorAll('.view-detail-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                openDetailModal(btn.dataset.id);
            });
        });

        elements.tableBody.querySelectorAll('.history-row').forEach(row => {
            row.addEventListener('click', () => {
                openDetailModal(row.dataset.id);
            });
        });
    }

    function getTypeBadgeHtml(type) {
        switch (type) {
            case 'DEPOSIT':
                return '<span class="badge bg-success-subtle text-success border border-success-subtle"><i class="bi bi-plus-circle me-1"></i>Deposit</span>';
            case 'WITHDRAWAL':
                return '<span class="badge bg-danger-subtle text-danger border border-danger-subtle"><i class="bi bi-dash-circle me-1"></i>Withdrawal</span>';
            case 'TRANSFER':
                return '<span class="badge bg-primary-subtle text-primary border border-primary-subtle"><i class="bi bi-arrow-left-right me-1"></i>Transfer</span>';
            case 'REVERSAL':
                return '<span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle"><i class="bi bi-arrow-counterclockwise me-1"></i>Reversal</span>';
            default:
                return `<span class="badge bg-secondary-subtle text-secondary">${escapeHTML(type)}</span>`;
        }
    }

    function getStatusBadgeHtml(status) {
        switch (status) {
            case 'SUCCESS':
                return '<span class="badge bg-success text-white"><i class="bi bi-check2-circle me-1"></i>Success</span>';
            case 'REVERSED':
                return '<span class="badge bg-warning text-dark"><i class="bi bi-arrow-counterclockwise me-1"></i>Reversed</span>';
            case 'FAILED':
                return '<span class="badge bg-danger text-white"><i class="bi bi-x-circle me-1"></i>Failed</span>';
            case 'ROLLED_BACK':
                return '<span class="badge bg-secondary text-white"><i class="bi bi-arrow-repeat me-1"></i>Rolled Back</span>';
            default:
                return `<span class="badge bg-light text-dark">${escapeHTML(status)}</span>`;
        }
    }

    function openDetailModal(txnId) {
        const txn = state.allTransactions.find(t => t.transaction_id === txnId);
        if (!txn || !elements.detailModalEl) return;

        const type = (txn.transaction_type || '').toUpperCase();
        const status = (txn.status || 'SUCCESS').toUpperCase();
        const amountNum = Number(txn.amount) || 0;

        elements.modalTxnId.textContent = txn.transaction_id;
        elements.modalStatusBadge.innerHTML = getStatusBadgeHtml(status);
        elements.modalType.innerHTML = getTypeBadgeHtml(type);
        elements.modalDateTime.textContent = formatDateTime(txn.created_at);
        elements.modalFromAcc.textContent = txn.from_account || '— (Direct Deposit)';
        elements.modalToAcc.textContent = txn.to_account || '— (Direct Withdrawal)';
        elements.modalAmount.textContent = formatCurrency(amountNum);
        elements.modalBalanceAfter.textContent = txn.balance_after !== null && txn.balance_after !== undefined
            ? formatCurrency(txn.balance_after)
            : '—';

        // Failure Reason
        if (txn.failure_reason) {
            elements.modalFailureReasonRow.style.display = 'table-row';
            elements.modalFailureReason.textContent = txn.failure_reason;
        } else {
            elements.modalFailureReasonRow.style.display = 'none';
        }

        // Reversal Info
        if (txn.reverses_transaction_id || status === 'REVERSED') {
            elements.modalReversalRow.style.display = 'table-row';
            elements.modalReversalInfo.textContent = txn.reverses_transaction_id 
                ? `Reverses original transaction: ${txn.reverses_transaction_id}` 
                : 'This transaction was reversed.';
        } else {
            elements.modalReversalRow.style.display = 'none';
        }

        // Show/hide reverse button (only SUCCESS and non-REVERSAL can be reversed)
        if (elements.modalReverseTxnBtn) {
            const canReverse = status === 'SUCCESS' && type !== 'REVERSAL';
            elements.modalReverseTxnBtn.style.display = canReverse ? 'inline-block' : 'none';
        }

        elements.detailModalEl.style.display = 'flex';
    }

    function closeDetailModal() {
        if (elements.detailModalEl) {
            elements.detailModalEl.style.display = 'none';
        }
    }

    function resetFilters() {
        state.filters = {
            search: '',
            type: 'ALL',
            status: 'ALL',
            fromDate: '',
            toDate: '',
            sort: 'desc'
        };

        if (elements.searchInput) elements.searchInput.value = '';
        if (elements.typeFilter) elements.typeFilter.value = 'ALL';
        if (elements.statusFilter) elements.statusFilter.value = 'ALL';
        if (elements.fromDateInput) elements.fromDateInput.value = '';
        if (elements.toDateInput) elements.toDateInput.value = '';
        if (elements.sortSelect) elements.sortSelect.value = 'desc';

        applyFilters();
    }

    function exportTransactionsToCSV() {
        const list = state.filteredTransactions;
        if (!list || list.length === 0) {
            if (typeof TxnUtils !== 'undefined') {
                TxnUtils.showToast('No transactions to export.', 'warning');
            } else {
                alert('No transactions to export.');
            }
            return;
        }

        const headers = ['Transaction ID', 'Type', 'From Account', 'To Account', 'Amount (LKR)', 'Balance After (LKR)', 'Status', 'Date', 'Failure Reason', 'Reverses Txn ID'];
        const csvRows = [headers.join(',')];

        list.forEach(t => {
            const row = [
                `"${t.transaction_id || ''}"`,
                `"${t.transaction_type || ''}"`,
                `"${t.from_account || ''}"`,
                `"${t.to_account || ''}"`,
                Number(t.amount || 0).toFixed(2),
                t.balance_after !== null && t.balance_after !== undefined ? Number(t.balance_after).toFixed(2) : '',
                `"${t.status || ''}"`,
                `"${t.created_at || ''}"`,
                `"${(t.failure_reason || '').replace(/"/g, '""')}"`,
                `"${t.reverses_transaction_id || ''}"`
            ];
            csvRows.push(row.join(','));
        });

        const csvContent = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csvRows.join('\n'));
        const link = document.createElement('a');
        link.setAttribute('href', csvContent);
        link.setAttribute('download', `Transaction_History_${new Date().toISOString().slice(0, 10)}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        if (typeof TxnUtils !== 'undefined') {
            TxnUtils.showToast('Transactions exported to CSV successfully.', 'success');
        }
    }

    function copyToClipboard(text) {
        if (!text) return;
        navigator.clipboard.writeText(text).then(() => {
            if (typeof TxnUtils !== 'undefined') {
                TxnUtils.showToast(`Copied ${text} to clipboard!`, 'info');
            }
        }).catch(() => {
            // Fallback
            const ta = document.createElement('textarea');
            ta.value = text;
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
            if (typeof TxnUtils !== 'undefined') {
                TxnUtils.showToast(`Copied ${text}`, 'info');
            }
        });
    }

    function showLoading(show) {
        if (elements.loadingIndicator) {
            elements.loadingIndicator.style.display = show ? 'block' : 'none';
        }
        if (elements.tableBody && show) {
            elements.tableBody.style.opacity = '0.5';
        } else if (elements.tableBody) {
            elements.tableBody.style.opacity = '1';
        }
    }

    function renderErrorState(message) {
        if (elements.tableBody) {
            elements.tableBody.innerHTML = `
                <tr>
                    <td colspan="8" class="text-center text-danger py-4">
                        <i class="bi bi-exclamation-octagon fs-3 d-block mb-2"></i>
                        <strong>${escapeHTML(message)}</strong>
                        <div class="mt-2">
                            <button class="btn btn-sm btn-outline-primary" onclick="TransactionHistory.refresh()">
                                <i class="bi bi-arrow-clockwise me-1"></i>Try Again
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }
    }

    function formatCurrency(val) {
        if (typeof TxnUtils !== 'undefined' && TxnUtils.formatLKR) {
            return TxnUtils.formatLKR(val);
        }
        const num = Number(val);
        if (!Number.isFinite(num)) return 'LKR 0.00';
        return 'LKR ' + num.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function formatDateTime(val) {
        if (!val) return 'N/A';
        const d = new Date(String(val).replace(' ', 'T'));
        if (Number.isNaN(d.getTime())) return val;
        return d.toLocaleString('en-LK', {
            year: 'numeric',
            month: 'short',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    function escapeHTML(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    return {
        init,
        refresh: loadTransactionHistory,
        exportCSV: exportTransactionsToCSV,
        getState: () => state
    };
})();

document.addEventListener('DOMContentLoaded', () => {
    TransactionHistory.init();
});
