/**
 * Banking Transaction Error Management System
 * Module: Account Statements (statement.js)
 * Responsible: Member 4
 */

const AccountStatement = (() => {
    const API_ENDPOINT = '../backend/customer/account_statement.php';

    // State
    const state = {
        data: null,
        fromDate: '',
        toDate: '',
        isLoading: false
    };

    // DOM Elements Cache
    let elements = {};

    function init() {
        cacheElements();
        setDefaultDates();
        bindEvents();
        loadStatement(); // Load initial statement for current month
    }

    function cacheElements() {
        elements = {
            fromDateInput: document.getElementById('stmtFromDate'),
            toDateInput: document.getElementById('stmtToDate'),
            generateBtn: document.getElementById('stmtGenerateBtn'),
            printBtn: document.getElementById('stmtPrintBtn'),
            exportCsvBtn: document.getElementById('stmtExportCsvBtn'),
            presetChips: document.querySelectorAll('.stmt-preset-chip'),

            // Display containers
            loadingSpinner: document.getElementById('stmtLoadingSpinner'),
            statementDocument: document.getElementById('stmtDocumentWrapper'),
            emptyState: document.getElementById('stmtEmptyState'),

            // Header fields
            docCustomerName: document.getElementById('stmtDocCustomerName'),
            docAccountNumber: document.getElementById('stmtDocAccountNumber'),
            docAccountType: document.getElementById('stmtDocAccountType'),
            docPeriod: document.getElementById('stmtDocPeriod'),
            docGeneratedAt: document.getElementById('stmtDocGeneratedAt'),

            // Metric Summary cards
            metricOpeningBal: document.getElementById('stmtMetricOpeningBal'),
            metricTotalCredits: document.getElementById('stmtMetricTotalCredits'),
            metricTotalDebits: document.getElementById('stmtMetricTotalDebits'),
            metricClosingBal: document.getElementById('stmtMetricClosingBal'),
            metricNetChange: document.getElementById('stmtMetricNetChange'),

            // Ledger table body
            tableBody: document.getElementById('stmtTableBody')
        };
    }

    function setDefaultDates() {
        const today = new Date();
        const y = today.getFullYear();
        const m = String(today.getMonth() + 1).padStart(2, '0');
        const d = String(today.getDate()).padStart(2, '0');

        state.fromDate = `${y}-${m}-01`;
        state.toDate = `${y}-${m}-${d}`;

        if (elements.fromDateInput) elements.fromDateInput.value = state.fromDate;
        if (elements.toDateInput) elements.toDateInput.value = state.toDate;
    }

    function bindEvents() {
        if (elements.generateBtn) {
            elements.generateBtn.addEventListener('click', () => {
                if (elements.fromDateInput) state.fromDate = elements.fromDateInput.value;
                if (elements.toDateInput) state.toDate = elements.toDateInput.value;
                loadStatement();
            });
        }

        if (elements.printBtn) {
            elements.printBtn.addEventListener('click', () => {
                window.print();
            });
        }

        if (elements.exportCsvBtn) {
            elements.exportCsvBtn.addEventListener('click', () => {
                exportStatementCSV();
            });
        }

        // Preset Range Chips
        if (elements.presetChips) {
            elements.presetChips.forEach(chip => {
                chip.addEventListener('click', () => {
                    elements.presetChips.forEach(c => c.classList.remove('active'));
                    chip.classList.add('active');
                    applyPreset(chip.dataset.preset);
                });
            });
        }
    }

    function applyPreset(preset) {
        const now = new Date();
        const y = now.getFullYear();
        const m = now.getMonth(); // 0-indexed

        let fromStr = '';
        let toStr = formatDateISO(now);

        if (preset === 'this-month') {
            const firstDay = new Date(y, m, 1);
            fromStr = formatDateISO(firstDay);
        } else if (preset === 'last-30') {
            const past30 = new Date();
            past30.setDate(past30.getDate() - 30);
            fromStr = formatDateISO(past30);
        } else if (preset === 'last-month') {
            const firstDayLastMonth = new Date(y, m - 1, 1);
            const lastDayLastMonth = new Date(y, m, 0);
            fromStr = formatDateISO(firstDayLastMonth);
            toStr = formatDateISO(lastDayLastMonth);
        } else if (preset === 'ytd') {
            const startOfYear = new Date(y, 0, 1);
            fromStr = formatDateISO(startOfYear);
        }

        if (fromStr && toStr) {
            state.fromDate = fromStr;
            state.toDate = toStr;
            if (elements.fromDateInput) elements.fromDateInput.value = fromStr;
            if (elements.toDateInput) elements.toDateInput.value = toStr;
            loadStatement();
        }
    }

    async function loadStatement() {
        if (!state.fromDate || !state.toDate) return;
        state.isLoading = true;
        showLoading(true);

        try {
            const url = `${API_ENDPOINT}?from_date=${encodeURIComponent(state.fromDate)}&to_date=${encodeURIComponent(state.toDate)}`;
            const res = await fetch(url, {
                credentials: 'same-origin',
                headers: { 'Accept': 'application/json' }
            });

            if (res.status === 401) {
                window.location.replace('customer-login.html');
                return;
            }

            const result = await res.json().catch(() => ({}));

            if (!res.ok || result.success === false) {
                throw new Error(result.message || 'Failed to generate statement.');
            }

            state.data = result;
            renderStatement(result);

            if (typeof TxnUtils !== 'undefined' && TxnUtils.showToast) {
                TxnUtils.showToast('Account statement generated.', 'info');
            }
        } catch (err) {
            console.error('Statement error:', err);
            if (typeof TxnUtils !== 'undefined' && TxnUtils.showToast) {
                TxnUtils.showToast(err.message, 'error');
            } else {
                alert(err.message);
            }
        } finally {
            state.isLoading = false;
            showLoading(false);
        }
    }

    function renderStatement(data) {
        if (!data || !data.statement || !data.customer) return;

        const cust = data.customer;
        const stmt = data.statement;

        // Populate Header
        if (elements.docCustomerName) elements.docCustomerName.textContent = cust.customer_name || 'Customer';
        if (elements.docAccountNumber) elements.docAccountNumber.textContent = cust.account_number || '—';
        if (elements.docAccountType) elements.docAccountType.textContent = cust.account_type || 'Savings';
        if (elements.docPeriod) elements.docPeriod.textContent = `${stmt.from_date} to ${stmt.to_date}`;
        if (elements.docGeneratedAt) elements.docGeneratedAt.textContent = formatDateTime(stmt.generated_at);

        // Populate Metrics
        if (elements.metricOpeningBal) elements.metricOpeningBal.textContent = formatMoney(stmt.opening_balance);
        if (elements.metricTotalCredits) elements.metricTotalCredits.textContent = '+' + formatMoney(stmt.total_credits);
        if (elements.metricTotalDebits) elements.metricTotalDebits.textContent = '-' + formatMoney(stmt.total_debits);
        if (elements.metricClosingBal) elements.metricClosingBal.textContent = formatMoney(stmt.closing_balance);
        if (elements.metricNetChange) {
            const net = Number(stmt.net_change) || 0;
            elements.metricNetChange.textContent = (net >= 0 ? '+' : '') + formatMoney(net);
            elements.metricNetChange.style.color = net >= 0 ? '#07845a' : '#c0392b';
        }

        // Populate Ledger Table
        const entries = Array.isArray(stmt.entries) ? stmt.entries : [];

        if (elements.statementDocument) elements.statementDocument.style.display = 'block';

        if (entries.length === 0) {
            if (elements.tableBody) {
                elements.tableBody.innerHTML = `
                    <tr>
                        <td colspan="6" class="text-center text-muted py-5">
                            <i class="bi bi-calendar-x fs-2 d-block mb-2"></i>
                            <strong>No transactions recorded in this period.</strong>
                            <div class="small">Opening Balance equals Closing Balance (${formatMoney(stmt.opening_balance)}).</div>
                        </td>
                    </tr>
                `;
            }
            return;
        }

        let rowsHtml = '';
        entries.forEach((entry, idx) => {
            const isCredit = entry.entry_type === 'CREDIT';
            const isDebit = entry.entry_type === 'DEBIT';
            const amt = Number(entry.amount) || 0;
            const balAfter = Number(entry.balance_after) || 0;

            const debitText = isDebit ? `<span class="text-danger fw-semibold">-${formatMoney(amt)}</span>` : '—';
            const creditText = isCredit ? `<span class="text-success fw-semibold">+${formatMoney(amt)}</span>` : '—';

            rowsHtml += `
                <tr>
                    <td class="text-nowrap" style="font-size: 11px;">${formatDateTime(entry.created_at)}</td>
                    <td>
                        <code class="fw-semibold text-primary" style="font-size: 11px;">${escapeHtml(entry.transaction_id || 'N/A')}</code>
                    </td>
                    <td>
                        <div class="fw-semibold text-dark">${escapeHtml(entry.description || entry.transaction_type || 'Banking Transaction')}</div>
                        <div class="text-muted" style="font-size: 10px;">Type: ${escapeHtml(entry.transaction_type || 'N/A')}</div>
                    </td>
                    <td class="text-end text-nowrap">${debitText}</td>
                    <td class="text-end text-nowrap">${creditText}</td>
                    <td class="text-end text-nowrap fw-bold text-dark">${formatMoney(balAfter)}</td>
                </tr>
            `;
        });

        if (elements.tableBody) {
            elements.tableBody.innerHTML = rowsHtml;
        }
    }

    function exportStatementCSV() {
        if (!state.data || !state.data.statement) {
            if (typeof TxnUtils !== 'undefined') TxnUtils.showToast('Please generate a statement first.', 'warning');
            return;
        }

        const stmt = state.data.statement;
        const cust = state.data.customer;
        const entries = stmt.entries || [];

        const metaRows = [
            `"BANK ACCOUNT STATEMENT"`,
            `"Account Holder:","${cust.customer_name}"`,
            `"Account Number:","${cust.account_number}"`,
            `"Account Type:","${cust.account_type}"`,
            `"Statement Period:","${stmt.from_date} to ${stmt.to_date}"`,
            `"Generated At:","${stmt.generated_at}"`,
            `"Opening Balance:","${stmt.opening_balance.toFixed(2)}"`,
            `"Total Credits:","${stmt.total_credits.toFixed(2)}"`,
            `"Total Debits:","${stmt.total_debits.toFixed(2)}"`,
            `"Closing Balance:","${stmt.closing_balance.toFixed(2)}"`,
            ``,
            `"Date","Transaction ID","Description","Debit (LKR)","Credit (LKR)","Balance (LKR)"`
        ];

        entries.forEach(e => {
            const isDebit = e.entry_type === 'DEBIT';
            const isCredit = e.entry_type === 'CREDIT';
            const amt = Number(e.amount || 0).toFixed(2);
            const bal = Number(e.balance_after || 0).toFixed(2);

            const row = [
                `"${e.created_at}"`,
                `"${e.transaction_id || ''}"`,
                `"${(e.description || '').replace(/"/g, '""')}"`,
                isDebit ? amt : '',
                isCredit ? amt : '',
                bal
            ];
            metaRows.push(row.join(','));
        });

        const csvContent = 'data:text/csv;charset=utf-8,' + encodeURIComponent(metaRows.join('\n'));
        const link = document.createElement('a');
        link.setAttribute('href', csvContent);
        link.setAttribute('download', `Statement_${cust.account_number}_${stmt.from_date}_to_${stmt.to_date}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        if (typeof TxnUtils !== 'undefined') {
            TxnUtils.showToast('Statement exported to CSV successfully.', 'success');
        }
    }

    function showLoading(show) {
        if (elements.loadingSpinner) {
            elements.loadingSpinner.style.display = show ? 'block' : 'none';
        }
        if (elements.statementDocument) {
            elements.statementDocument.style.opacity = show ? '0.4' : '1';
        }
    }

    function formatDateISO(d) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }

    function formatDateTime(val) {
        if (!val) return '—';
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
        load: loadStatement,
        exportCSV: exportStatementCSV
    };
})();

document.addEventListener('DOMContentLoaded', () => {
    AccountStatement.init();
});
