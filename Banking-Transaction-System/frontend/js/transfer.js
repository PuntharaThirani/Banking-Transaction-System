document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("transferForm");
    const senderSelect = document.getElementById("senderAccountSelect");
    const receiverSelect = document.getElementById("receiverAccountSelect");
    const receiverInput = document.getElementById("receiverAccountInput");
    const amountInput = document.getElementById("amountInput");
    const txnIdInput = document.getElementById("txnIdInput");
    const simulateRollbackInput = document.getElementById("simulateRollbackInput");

    const senderBalanceInfo = document.getElementById("senderBalanceInfo");
    const receiverBalanceInfo = document.getElementById("receiverBalanceInfo");
    const balanceAfterPreview = document.getElementById("balanceAfterPreview");
    const accountFeedback = document.getElementById("accountFeedback");
    const amountFeedback = document.getElementById("amountFeedback");
    const alertBox = document.getElementById("transferAlertBox");
    const openConfirmBtn = document.getElementById("openConfirmBtn");

    const modal = document.getElementById("confirmModal");
    const modalSummary = document.getElementById("confirmModalSummary");
    const cancelModalBtn = document.getElementById("cancelModalBtn");
    const confirmSubmitBtn = document.getElementById("confirmSubmitBtn");

    const receiptCard = document.getElementById("receiptCard");
    const receiptBody = document.getElementById("receiptBody");

    let accountsMap = new Map();
    let pendingPayload = null;
    let isSubmitting = false;
    let currentAttemptTxnId = null;
    const usedTxnIds = new Set();

    function generateClientTxnId() {
        const year = new Date().getFullYear();
        const rand = Math.floor(10000 + Math.random() * 90000);
        const suffix = Date.now().toString().slice(-4);
        return `TXN-${year}-${rand}${suffix}`;
    }

    function getReceiverValue() {
        if (receiverSelect && receiverSelect.value.trim() !== "") {
            return receiverSelect.value.trim();
        }
        if (receiverInput && receiverInput.value.trim() !== "") {
            return receiverInput.value.trim();
        }
        return "";
    }

    function getAccountBalance(accNo) {
        const acc = accountsMap.get(String(accNo || "").trim());
        if (!acc || acc.balance === undefined || acc.balance === null) return null;
        const num = Number(acc.balance);
        return Number.isFinite(num) ? num : null;
    }

    function setAccountBalance(accNo, newBalance) {
        if (!accNo || newBalance === undefined || newBalance === null) return;
        const acc = accountsMap.get(String(accNo));
        if (!acc) return;

        acc.balance = Number(newBalance);
        [senderSelect, receiverSelect].forEach((sel) => {
            if (!sel) return;
            const opt = sel.querySelector(`option[value="${CSS.escape(String(accNo))}"]`);
            if (opt) {
                const name = acc.customer_name || acc.holder_name || "Customer";
                opt.textContent = `${accNo} — ${name} (${TxnUtils.formatLKR(acc.balance)})`;
            }
        });
    }

    function updateBalanceBars() {
        const senderNo = senderSelect ? senderSelect.value.trim() : "";
        const receiverNo = getReceiverValue();
        const senderBal = getAccountBalance(senderNo);
        const receiverBal = getAccountBalance(receiverNo);

        if (senderBalanceInfo) {
            senderBalanceInfo.textContent = senderBal !== null
                ? `Sender Available Balance: ${TxnUtils.formatLKR(senderBal)}`
                : "Sender Available Balance: LKR 0.00";
        }

        if (receiverBalanceInfo) {
            receiverBalanceInfo.textContent = receiverBal !== null
                ? `Receiver Balance: ${TxnUtils.formatLKR(receiverBal)}`
                : "Receiver Balance: —";
        }
    }

    function validateLive() {
        const senderNo = senderSelect ? senderSelect.value.trim() : "";
        const receiverNo = getReceiverValue();
        const amtCheck = TxnUtils.validateAmount(amountInput ? amountInput.value : "");
        const senderBal = getAccountBalance(senderNo);

        let accountsValid = true;
        let accMsg = "Select sender and receiver accounts.";
        let accState = "neutral";

        if (!senderNo) {
            accountsValid = false;
            accMsg = "Please select a sender account.";
            accState = "error";
        } else if (!receiverNo) {
            accountsValid = false;
            accMsg = "Please select or enter a receiver account.";
            accState = "error";
        } else if (!/^[A-Za-z0-9\-]{4,16}$/.test(receiverNo)) {
            accountsValid = false;
            accMsg = "Receiver account number format is invalid.";
            accState = "error";
        } else if (senderNo.toUpperCase() === receiverNo.toUpperCase()) {
            accountsValid = false;
            accMsg = ErrorHandler.getMessage("ERR_SAME_ACCOUNT");
            accState = "error";
        } else {
            accMsg = "Valid sender and receiver accounts.";
            accState = "valid";
        }

        TxnUtils.setValidationFeedback(accountFeedback, accState, accMsg);

        let amountValid = false;
        let amtMsg = amtCheck.message;

        if (!amtCheck.valid) {
            if (balanceAfterPreview) {
                balanceAfterPreview.textContent = senderBal !== null
                    ? `Balance after: ${TxnUtils.formatLKR(senderBal)}`
                    : "Balance after: —";
            }
        } else if (senderBal === null) {
            amtMsg = "Select a sender account first.";
            if (balanceAfterPreview) balanceAfterPreview.textContent = "Balance after: —";
        } else if (amtCheck.value > senderBal) {
            amtMsg = `Amount exceeds sender balance (${TxnUtils.formatLKR(senderBal)}).`;
            if (balanceAfterPreview) {
                balanceAfterPreview.textContent = `Balance after: ${TxnUtils.formatLKR(senderBal - amtCheck.value)} (Insufficient)`;
            }
        } else {
            amountValid = true;
            amtMsg = `Valid transfer amount: ${TxnUtils.formatLKR(amtCheck.value)}`;
            if (balanceAfterPreview) {
                balanceAfterPreview.textContent = `Balance after: ${TxnUtils.formatLKR(senderBal - amtCheck.value)}`;
            }
        }

        TxnUtils.setValidationFeedback(amountFeedback, amountValid ? "valid" : "error", amtMsg);

        const isValid = accountsValid && amountValid;
        if (openConfirmBtn) {
            openConfirmBtn.disabled = !isValid || isSubmitting;
        }
        return isValid;
    }

    async function initAccounts() {
        try {
            const accounts = await TxnUtils.fetchAccounts();
            accountsMap.clear();

            const fillSelect = (selectEl, placeholder) => {
                if (!selectEl) return;
                selectEl.innerHTML = `<option value="">${placeholder}</option>`;
                accounts.forEach((acc) => {
                    const accNo = acc.account_number || acc.accountNumber;
                    if (!accNo) return;
                    accountsMap.set(String(accNo), acc);

                    const opt = document.createElement("option");
                    opt.value = accNo;
                    const name = acc.customer_name || acc.holder_name || "Customer";
                    const bal = TxnUtils.formatLKR(acc.balance ?? 0);
                    opt.textContent = `${accNo} — ${name} (${bal})`;
                    selectEl.appendChild(opt);
                });
            };

            fillSelect(senderSelect, "-- Select sender account --");
            fillSelect(receiverSelect, "-- Select receiver account --");
        } catch (err) {
            ErrorHandler.showError({
                code: "ERR_DB_FAILURE",
                message: err.message || "Unable to load accounts."
            }, alertBox);
        }
    }

    document.querySelectorAll(".quick-chip[data-amount]").forEach((chip) => {
        chip.addEventListener("click", () => {
            if (!amountInput) return;
            amountInput.value = chip.dataset.amount;
            ErrorHandler.clearBanner(alertBox);
            validateLive();
        });
    });

    [senderSelect, receiverSelect].forEach((el) => {
        if (!el) return;
        el.addEventListener("change", () => {
            ErrorHandler.clearBanner(alertBox);
            updateBalanceBars();
            validateLive();
        });
    });

    if (receiverInput) {
        receiverInput.addEventListener("input", () => {
            ErrorHandler.clearBanner(alertBox);
            updateBalanceBars();
            validateLive();
        });
    }

    if (amountInput) {
        amountInput.addEventListener("input", () => {
            ErrorHandler.clearBanner(alertBox);
            validateLive();
        });
    }

    if (txnIdInput) {
        txnIdInput.addEventListener("input", () => {
            currentAttemptTxnId = null;
        });
    }

    if (form) {
        form.addEventListener("submit", (e) => {
            e.preventDefault();
            if (isSubmitting) return;

            ErrorHandler.clearBanner(alertBox);
            if (!validateLive()) return;

            const txnCheck = TxnUtils.validateTransactionId(txnIdInput ? txnIdInput.value : "");
            if (!txnCheck.valid) {
                ErrorHandler.showError({
                    code: "ERR_INVALID_TXN_ID",
                    message: txnCheck.message
                }, alertBox);
                return;
            }

            const txnId = txnCheck.value || currentAttemptTxnId || generateClientTxnId();
            currentAttemptTxnId = txnId;

            if (usedTxnIds.has(txnId)) {
                ErrorHandler.showError({
                    code: "ERR_DUPLICATE_TXN_ID",
                    transactionId: txnId,
                    message: ErrorHandler.getMessage("ERR_DUPLICATE_TXN_ID")
                }, alertBox);
                return;
            }

            const senderNo = senderSelect.value.trim();
            const receiverNo = getReceiverValue();
            const amount = TxnUtils.validateAmount(amountInput.value).value;

            pendingPayload = {
                sender_account: senderNo,
                receiver_account: receiverNo,
                amount,
                transaction_id: txnId,
                ...(simulateRollbackInput && simulateRollbackInput.checked ? { simulate_failure: true } : {})
            };

            if (modal && modalSummary) {
                modalSummary.innerHTML = `
                    <strong>Transaction ID:</strong> ${TxnUtils.escapeHtml(txnId)}<br>
                    <strong>From Account:</strong> ${TxnUtils.escapeHtml(senderNo)}<br>
                    <strong>To Account:</strong> ${TxnUtils.escapeHtml(receiverNo)}<br>
                    <strong>Transfer Amount:</strong> ${TxnUtils.formatLKR(amount)}
                `;
                modal.classList.add("show");
            }
        });
    }

    if (cancelModalBtn && modal) {
        cancelModalBtn.addEventListener("click", () => {
            modal.classList.remove("show");
            pendingPayload = null;
        });
    }

    if (confirmSubmitBtn) {
        confirmSubmitBtn.addEventListener("click", async () => {
            if (!pendingPayload || isSubmitting) return;

            isSubmitting = true;
            if (openConfirmBtn) openConfirmBtn.disabled = true;
            confirmSubmitBtn.disabled = true;
            confirmSubmitBtn.classList.add("is-loading");

            const payloadToSend = { ...pendingPayload };

            try {
                const res = await fetch("../backend/transactions/transfer.php", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payloadToSend)
                });

                const data = await res.json().catch(() => ({}));
                if (modal) modal.classList.remove("show");

                if (!res.ok || data.success === false) {
                    const errInfo = ErrorHandler.parseApiError(data, res.status);
                    if (errInfo.code === "ERR_DUPLICATE_TXN_ID") {
                        usedTxnIds.add(payloadToSend.transaction_id);
                    }
                    if (data.sender_balance !== undefined && data.sender_balance !== null) {
                        setAccountBalance(payloadToSend.sender_account, data.sender_balance);
                    }
                    if (data.receiver_balance !== undefined && data.receiver_balance !== null) {
                        setAccountBalance(payloadToSend.receiver_account, data.receiver_balance);
                    }
                    updateBalanceBars();
                    ErrorHandler.showError(errInfo, alertBox);
                    pendingPayload = null;
                    return;
                }

                usedTxnIds.add(data.transaction_id || payloadToSend.transaction_id);
                currentAttemptTxnId = null;

                setAccountBalance(data.sender_account, data.sender_new_balance);
                setAccountBalance(data.receiver_account, data.receiver_new_balance);
                updateBalanceBars();

                if (receiptCard && receiptBody) {
                    receiptBody.innerHTML = `
                        <div class="receipt-row"><span>Transaction ID</span><strong>${TxnUtils.escapeHtml(data.transaction_id)}</strong></div>
                        <div class="receipt-row"><span>From Account</span><strong>${TxnUtils.escapeHtml(data.sender_account)}</strong></div>
                        <div class="receipt-row"><span>To Account</span><strong>${TxnUtils.escapeHtml(data.receiver_account)}</strong></div>
                        <div class="receipt-row"><span>Amount</span><strong>${TxnUtils.formatLKR(data.amount)}</strong></div>
                        <div class="receipt-row"><span>Sender New Balance</span><strong>${TxnUtils.formatLKR(data.sender_new_balance)}</strong></div>
                        <div class="receipt-row"><span>Receiver New Balance</span><strong>${TxnUtils.formatLKR(data.receiver_new_balance)}</strong></div>
                    `;
                    receiptCard.style.display = "block";
                }

                ErrorHandler.showSuccess(data, alertBox);
                if (amountInput) amountInput.value = "";
                if (txnIdInput) txnIdInput.value = "";
                if (simulateRollbackInput) simulateRollbackInput.checked = false;
                pendingPayload = null;
            } catch (err) {
                if (modal) modal.classList.remove("show");
                ErrorHandler.showError({
                    code: "ERR_NETWORK",
                    transactionId: payloadToSend.transaction_id,
                    message: ErrorHandler.getMessage("ERR_NETWORK")
                }, alertBox);
                pendingPayload = null;
            } finally {
                isSubmitting = false;
                confirmSubmitBtn.disabled = false;
                confirmSubmitBtn.classList.remove("is-loading");
                validateLive();
            }
        });
    }

    initAccounts().then(() => {
        updateBalanceBars();
        validateLive();
    });
});