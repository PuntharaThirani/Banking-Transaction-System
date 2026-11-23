document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("transferForm");
    const senderAccountDisplay = document.getElementById("senderAccountDisplay");
    const senderAccountValue = document.getElementById("senderAccountValue");
    const receiverSelect = document.getElementById("receiverAccountSelect");
    const receiverInput = document.getElementById("receiverAccountInput");
    const amountInput = document.getElementById("amountInput");
    const txnIdInput = document.getElementById("txnIdInput");
    const simulateRollbackInput = document.getElementById("simulateRollbackInput");
    const resetTransferBtn = document.getElementById("resetTransferBtn");

    const senderBalanceInfo = document.getElementById("senderBalanceInfo");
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

    const nameTop = document.getElementById("customerNameTop");
    const badgeEl = document.getElementById("customerAccountBadge");

    let accountsMap = new Map();
    let senderAccountNo = "";
    let senderName = "";
    let senderBalance = null;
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

    function updateBalanceDisplay() {
        if (senderBalanceInfo) {
            senderBalanceInfo.textContent = senderBalance !== null
                ? `Sender Available Balance: ${TxnUtils.formatLKR(senderBalance)}`
                : "Sender Available Balance: LKR 0.00";
        }
    }

    function renderReceiverDropdown() {
        if (!receiverSelect) return;
        const prevSelected = receiverSelect.value;
        const senderKey = String(senderAccountNo || "").trim().toUpperCase();

        receiverSelect.innerHTML = `<option value="">-- Select receiver account --</option>`;

        accountsMap.forEach((acc, accNo) => {
            if (String(accNo).trim().toUpperCase() === senderKey) {
                return;
            }
            const opt = document.createElement("option");
            opt.value = accNo;
            const holderName = acc.customer_name || acc.holder_name || "Customer";
            opt.textContent = `${accNo} — ${holderName}`;
            receiverSelect.appendChild(opt);
        });

        if (prevSelected && String(prevSelected).trim().toUpperCase() !== senderKey) {
            const exists = Array.from(receiverSelect.options).some((o) => o.value === prevSelected);
            if (exists) receiverSelect.value = prevSelected;
        }
    }

    function validateLive() {
        const receiverNo = getReceiverValue();
        const amtCheck = TxnUtils.validateAmount(amountInput ? amountInput.value : "");

        let accountsValid = true;
        let accMsg = "Select or enter a receiver account.";
        let accState = "neutral";

        if (!senderAccountNo) {
            accountsValid = false;
            accMsg = "Loading your sender account...";
            accState = "error";
        } else if (!receiverNo) {
            accountsValid = false;
            accMsg = "Please select or enter a receiver account.";
            accState = "error";
        } else if (!/^[A-Za-z0-9\-]{4,16}$/.test(receiverNo)) {
            accountsValid = false;
            accMsg = "Receiver account number format is invalid.";
            accState = "error";
        } else if (senderAccountNo.toUpperCase() === receiverNo.toUpperCase()) {
            accountsValid = false;
            accMsg = ErrorHandler.getMessage("ERR_SAME_ACCOUNT");
            accState = "error";
        } else {
            accMsg = "Valid receiver account selected.";
            accState = "valid";
        }

        TxnUtils.setValidationFeedback(accountFeedback, accState, accMsg);

        let amountValid = false;
        let amtMsg = amtCheck.message;

        if (!amtCheck.valid) {
            if (balanceAfterPreview) {
                balanceAfterPreview.textContent = senderBalance !== null
                    ? `Balance after: ${TxnUtils.formatLKR(senderBalance)}`
                    : "Balance after: —";
            }
        } else if (senderBalance === null) {
            amtMsg = "Unable to read sender balance.";
            if (balanceAfterPreview) balanceAfterPreview.textContent = "Balance after: —";
        } else if (amtCheck.value > senderBalance) {
            amtMsg = `Amount exceeds sender balance (${TxnUtils.formatLKR(senderBalance)}).`;
            if (balanceAfterPreview) {
                balanceAfterPreview.textContent = `Balance after: ${TxnUtils.formatLKR(senderBalance - amtCheck.value)} (Insufficient)`;
            }
        } else {
            amountValid = true;
            amtMsg = `Valid transfer amount: ${TxnUtils.formatLKR(amtCheck.value)}`;
            if (balanceAfterPreview) {
                balanceAfterPreview.textContent = `Balance after: ${TxnUtils.formatLKR(senderBalance - amtCheck.value)}`;
            }
        }

        TxnUtils.setValidationFeedback(amountFeedback, amountValid ? "valid" : "error", amtMsg);

        const isValid = accountsValid && amountValid;
        if (openConfirmBtn) {
            openConfirmBtn.disabled = !isValid || isSubmitting;
        }
        return isValid;
    }

    async function loadSenderAndReceivers() {
        try {
            const custRes = await fetch("../backend/customer/customer_dashboard.php", {
                credentials: "same-origin",
                headers: { "Accept": "application/json" }
            });
            if (custRes.status === 401) {
                window.location.replace("customer-login.html");
                return;
            }
            const custData = await custRes.json().catch(() => ({}));
            if (custRes.ok && custData.success && custData.customer) {
                const cust = custData.customer;
                senderAccountNo = String(cust.account_number || "").trim();
                senderName = String(cust.customer_name || "Customer").trim();
                const parsedBal = Number(cust.balance);
                if (Number.isFinite(parsedBal)) {
                    senderBalance = parsedBal;
                }

                if (senderAccountDisplay) {
                    senderAccountDisplay.textContent = `${senderAccountNo} — ${senderName}`;
                }
                if (senderAccountValue) {
                    senderAccountValue.value = senderAccountNo;
                }
                if (nameTop) {
                    nameTop.textContent = senderName;
                }
                if (badgeEl) {
                    const parts = [cust.account_type, senderAccountNo].filter(Boolean);
                    badgeEl.textContent = parts.join(" • ");
                }

                updateBalanceDisplay();
                validateLive();
            }
        } catch (err) {
            console.error("Error loading logged-in sender:", err);
        }

        try {
            const accounts = await TxnUtils.fetchAccounts();
            accountsMap.clear();
            accounts.forEach((acc) => {
                const accNo = String(acc.account_number || acc.accountNumber || "").trim();
                if (!accNo) return;
                accountsMap.set(accNo, acc);
            });

            if (senderAccountNo && accountsMap.has(senderAccountNo)) {
                const matched = accountsMap.get(senderAccountNo);
                const dbBal = Number(matched.balance);
                if (Number.isFinite(dbBal)) {
                    senderBalance = dbBal;
                }
            }

            renderReceiverDropdown();
            updateBalanceDisplay();
            validateLive();
        } catch (err) {
            ErrorHandler.showError({
                code: "ERR_DB_FAILURE",
                message: err.message || "Unable to load receiver accounts."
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

    if (receiverSelect) {
        receiverSelect.addEventListener("change", () => {
            if (receiverInput && receiverSelect.value) {
                receiverInput.value = "";
            }
            ErrorHandler.clearBanner(alertBox);
            validateLive();
        });
    }

    if (receiverInput) {
        receiverInput.addEventListener("input", () => {
            if (receiverSelect && receiverInput.value.trim() !== "") {
                receiverSelect.value = "";
            }
            ErrorHandler.clearBanner(alertBox);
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

    if (resetTransferBtn) {
        resetTransferBtn.addEventListener("click", () => {
            setTimeout(() => {
                ErrorHandler.clearBanner(alertBox);
                validateLive();
            }, 0);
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

            const receiverNo = getReceiverValue();
            const amount = TxnUtils.validateAmount(amountInput.value).value;

            pendingPayload = {
                sender_account: senderAccountNo,
                receiver_account: receiverNo,
                amount,
                transaction_id: txnId,
                ...(simulateRollbackInput && simulateRollbackInput.checked ? { simulate_failure: true } : {})
            };

            if (modal && modalSummary) {
                modalSummary.innerHTML = `
                    <strong>Transaction ID:</strong> ${TxnUtils.escapeHtml(txnId)}<br>
                    <strong>From Account:</strong> ${TxnUtils.escapeHtml(senderAccountNo)} (${TxnUtils.escapeHtml(senderName)})<br>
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
                    credentials: "same-origin",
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
                        const sb = Number(data.sender_balance);
                        if (Number.isFinite(sb)) senderBalance = sb;
                    }
                    updateBalanceDisplay();
                    ErrorHandler.showError(errInfo, alertBox);
                    pendingPayload = null;
                    return;
                }

                usedTxnIds.add(data.transaction_id || payloadToSend.transaction_id);
                currentAttemptTxnId = null;

                if (data.sender_new_balance !== undefined && data.sender_new_balance !== null) {
                    const newSb = Number(data.sender_new_balance);
                    if (Number.isFinite(newSb)) {
                        senderBalance = newSb;
                        if (accountsMap.has(senderAccountNo)) {
                            accountsMap.get(senderAccountNo).balance = newSb;
                        }
                    }
                }
                updateBalanceDisplay();

                if (receiptCard && receiptBody) {
                    receiptBody.innerHTML = `
                        <div class="receipt-row"><span>Transaction ID</span><strong>${TxnUtils.escapeHtml(data.transaction_id)}</strong></div>
                        <div class="receipt-row"><span>From Account</span><strong>${TxnUtils.escapeHtml(data.sender_account)}</strong></div>
                        <div class="receipt-row"><span>To Account</span><strong>${TxnUtils.escapeHtml(data.receiver_account)}</strong></div>
                        <div class="receipt-row"><span>Amount</span><strong>${TxnUtils.formatLKR(data.amount)}</strong></div>
                        <div class="receipt-row"><span>Sender New Balance</span><strong>${TxnUtils.formatLKR(data.sender_new_balance)}</strong></div>
                    `;
                    receiptCard.style.display = "block";
                }

                ErrorHandler.showSuccess(data, alertBox);
                if (amountInput) amountInput.value = "";
                if (txnIdInput) txnIdInput.value = "";
                if (receiverInput) receiverInput.value = "";
                if (receiverSelect) receiverSelect.value = "";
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

    loadSenderAndReceivers();
});