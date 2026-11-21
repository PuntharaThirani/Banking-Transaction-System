document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('depositForm');
    const accountSelect = document.getElementById('accountSelect');
    const amountInput = document.getElementById('amountInput');
    const txnIdInput = document.getElementById('txnIdInput');
    const amountFeedback = document.getElementById('amountFeedback');
    const accountInfoBox = document.getElementById('accountBalanceInfo');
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

    function updateAccountDisplay() {
        const selected = accountsMap.get(accountSelect.value);
        if (!selected) {
            accountInfoBox.textContent = 'Current Balance: LKR 0.00';
            return;
        }
        accountInfoBox.textContent = `Current Balance: ${TxnUtils.formatLKR(selected.balance ?? 0)}`;
    }

    function validateLive() {
        const accCheck = TxnUtils.validateAccountNumber(accountSelect.value);
        const amtCheck = TxnUtils.validateAmount(amountInput.value);

        if (!amtCheck.valid) {
            TxnUtils.setValidationFeedback(amountFeedback, 'error', amtCheck.message);
        } else {
            TxnUtils.setValidationFeedback(
                amountFeedback,
                'valid',
                `Valid deposit: +${TxnUtils.formatLKR(amtCheck.value)}`
            );
        }

        submitBtn.disabled = !(accCheck.valid && amtCheck.valid);
        return accCheck.valid && amtCheck.valid;
    }

    // Quick amount chips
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
            <strong>Deposit Amount:</strong> ${TxnUtils.formatLKR(amt)}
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
            const res = await fetch('../backend/transactions/deposit.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(pendingPayload)
            });
            const data = await res.json().catch(() => ({}));

            modal.classList.remove('show');

            if (!res.ok || !data.success) {
                TxnUtils.showToast(data.message || 'Deposit failed.', 'error');
                return;
            }

            // Update local balance & dropdown text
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

            // Show success receipt card
            receiptBody.innerHTML = `
                <div class="receipt-row"><span>Transaction ID</span><strong>${TxnUtils.escapeHtml(data.transaction_id)}</strong></div>
                <div class="receipt-row"><span>Account</span><strong>${TxnUtils.escapeHtml(data.account_number)}</strong></div>
                <div class="receipt-row"><span>Deposited Amount</span><strong class="amount-credit">+${TxnUtils.formatLKR(data.amount)}</strong></div>
                <div class="receipt-row"><span>New Balance</span><strong>${TxnUtils.formatLKR(data.new_balance)}</strong></div>
            `;
            receiptCard.style.display = 'block';

            TxnUtils.showToast(data.message || 'Deposit successful!', 'success');
            amountInput.value = '';
            txnIdInput.value = '';
            pendingPayload = null;
            validateLive();
        } catch (err) {
            modal.classList.remove('show');
            TxnUtils.showToast('Network error while processing deposit.', 'error');
        } finally {
            confirmSubmitBtn.disabled = false;
            confirmSubmitBtn.classList.remove('is-loading');
        }
    });

    initAccounts();
    updateAccountDisplay();
    validateLive();
});