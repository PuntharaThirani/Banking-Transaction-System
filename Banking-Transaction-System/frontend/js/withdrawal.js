document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('withdrawForm');
    const accountSelect = document.getElementById('accountSelect');
    const amountInput = document.getElementById('amountInput');
    const txnIdInput = document.getElementById('txnIdInput');
    const amountFeedback = document.getElementById('amountFeedback');
    const accountInfoBox = document.getElementById('accountBalanceInfo');
    const balanceAfterPreview = document.getElementById('balanceAfterPreview');
    const submitBtn = document.getElementById('openConfirmBtn');

    // Confirm Modal elements
    const modal = document.getElementById('confirmModal');
    const modalSummary = document.getElementById('confirmModalSummary');
    const cancelModalBtn = document.getElementById('cancelModalBtn');
    const confirmSubmitBtn = document.getElementById('confirmSubmitBtn');

    // Receipt elements
    const receiptCard = document.getElementById('receiptCard');
    const receiptBody = document.getElementById('receiptBody');

    let accountsMap = new Map();
    let pendingPayload = null;

    async function initAccounts() {
        try {
            const accounts = await TxnUtils.fetchAccounts();
            accountSelect.innerHTML = '<option value="">-- Select an account --</option>';
            accounts.forEach((acc) => {
                const accNo = acc.account_number || acc.accountNumber;
                if (!accNo) return;
                accountsMap.set(String(accNo), acc);

                const opt = document.createElement('option');
                opt.value = accNo;
                const name = acc.customer_name || acc.holder_name || 'Customer';
                const bal = TxnUtils.formatLKR(acc.balance ?? 0);
                opt.textContent = `${accNo} — ${name} (${bal})`;
                accountSelect.appendChild(opt);
            });
        } catch (err) {
            accountSelect.innerHTML = '<option value="">Unable to load accounts</option>';
            TxnUtils.showToast(err.message, 'error');
        }
    }

    function getSelectedBalance() {
        const selected = accountsMap.get(accountSelect.value);
        return selected ? Number(selected.balance ?? 0) : null;
    }

    function updateAccountDisplay() {
        const bal = getSelectedBalance();
        if (bal === null) {
            accountInfoBox.textContent = 'Available Balance: LKR 0.00';
            balanceAfterPreview.textContent = 'Balance after: —';
            return;
        }
        accountInfoBox.textContent = `Available Balance: ${TxnUtils.formatLKR(bal)}`;
    }

    function validateLive() {
        const accCheck = TxnUtils.validateAccountNumber(accountSelect.value);
        const amtCheck = TxnUtils.validateAmount(amountInput.value);
        const bal = getSelectedBalance();

        if (!amtCheck.valid) {
            balanceAfterPreview.textContent = bal !== null ? `Balance after: ${TxnUtils.formatLKR(bal)}` : 'Balance after: —';
            TxnUtils.setValidationFeedback(amountFeedback, 'error', amtCheck.message);
            submitBtn.disabled = true;
            return false;
        }

        if (bal === null) {
            balanceAfterPreview.textContent = 'Balance after: —';
            TxnUtils.setValidationFeedback(amountFeedback, 'error', 'Select an account first.');
            submitBtn.disabled = true;
            return false;
        }

        if (amtCheck.value > bal) {
            balanceAfterPreview.textContent = `Balance after: ${TxnUtils.formatLKR(bal - amtCheck.value)} (Insufficient)`;
            TxnUtils.setValidationFeedback(
                amountFeedback,
                'error',
                `Withdrawal exceeds available balance (${TxnUtils.formatLKR(bal)}).`
            );
            submitBtn.disabled = true;
            return false;
        }

        const remaining = bal - amtCheck.value;
        balanceAfterPreview.textContent = `Balance after: ${TxnUtils.formatLKR(remaining)}`;
        TxnUtils.setValidationFeedback(amountFeedback, 'valid', 'Valid withdrawal amount.');

        submitBtn.disabled = !accCheck.valid;
        return accCheck.valid;
    }

    document.querySelectorAll('.quick-chip[data-amount]').forEach((chip) => {
        chip.addEventListener('click', () => {
            amountInput.value = chip.dataset.amount;
            validateLive();
        });
    });

    accountSelect.addEventListener('change', () => {
        updateAccountDisplay();
        validateLive();
    });

    amountInput.addEventListener('input', validateLive);

    form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!validateLive()) return;

        const txnCheck = TxnUtils.validateTransactionId(txnIdInput.value);
        if (!txnCheck.valid) {
            TxnUtils.showToast(txnCheck.message, 'error');
            return;
        }

        const accNo = accountSelect.value.trim();
        const amt = TxnUtils.validateAmount(amountInput.value).value;

        pendingPayload = {
            account_number: accNo,
            amount: amt,
            ...(txnCheck.value ? { transaction_id: txnCheck.value } : {})
        };

        modalSummary.innerHTML = `
            <strong>Account:</strong> ${TxnUtils.escapeHtml(accNo)}<br>
            <strong>Withdrawal Amount:</strong> ${TxnUtils.formatLKR(amt)}
        `;
        modal.classList.add('show');
    });

    cancelModalBtn.addEventListener('click', () => {
        modal.classList.remove('show');
        pendingPayload = null;
    });

    confirmSubmitBtn.addEventListener('click', async () => {
        if (!pendingPayload) return;

        confirmSubmitBtn.disabled = true;
        confirmSubmitBtn.classList.add('is-loading');

        try {
            const res = await fetch('../backend/transactions/withdraw.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(pendingPayload)
            });
            const data = await res.json().catch(() => ({}));

            modal.classList.remove('show');

            if (!res.ok || !data.success) {
                TxnUtils.showToast(data.message || 'Withdrawal failed.', 'error');
                return;
            }

            const acc = accountsMap.get(data.account_number);
            if (acc) {
                acc.balance = data.new_balance;
                const opt = accountSelect.querySelector(`option[value="${CSS.escape(data.account_number)}"]`);
                if (opt) {
                    const name = acc.customer_name || acc.holder_name || 'Customer';
                    opt.textContent = `${data.account_number} — ${name} (${TxnUtils.formatLKR(data.new_balance)})`;
                }
            }
            updateAccountDisplay();

            receiptBody.innerHTML = `
                <div class="receipt-row"><span>Transaction ID</span><strong>${TxnUtils.escapeHtml(data.transaction_id)}</strong></div>
                <div class="receipt-row"><span>Account</span><strong>${TxnUtils.escapeHtml(data.account_number)}</strong></div>
                <div class="receipt-row"><span>Withdrawn Amount</span><strong class="amount-debit">-${TxnUtils.formatLKR(data.amount)}</strong></div>
                <div class="receipt-row"><span>New Balance</span><strong>${TxnUtils.formatLKR(data.new_balance)}</strong></div>
            `;
            receiptCard.style.display = 'block';

            TxnUtils.showToast(data.message || 'Withdrawal successful!', 'success');
            amountInput.value = '';
            txnIdInput.value = '';
            pendingPayload = null;
            validateLive();
        } catch (err) {
            modal.classList.remove('show');
            TxnUtils.showToast('Network error while processing withdrawal.', 'error');
        } finally {
            confirmSubmitBtn.disabled = false;
            confirmSubmitBtn.classList.remove('is-loading');
        }
    });

    initAccounts();
    updateAccountDisplay();
    validateLive();
});