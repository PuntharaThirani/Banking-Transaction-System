const ErrorHandler = (() => {
    const ERROR_MESSAGES = {
        ERR_INVALID_ACCOUNT: "Please select or enter a valid account number.",
        ERR_SAME_ACCOUNT: "Sender and receiver accounts cannot be the same.",
        ERR_INVALID_AMOUNT: "Enter a valid transfer amount greater than 0 (up to 2 decimal places).",
        ERR_INVALID_TXN_ID: "Transaction ID must be 3–50 characters (letters, numbers, -, _).",
        ERR_INSUFFICIENT_FUNDS: "Insufficient balance in the sender account for this transfer.",
        ERR_DUPLICATE_TXN_ID: "Duplicate transaction ID detected. This transaction has already been processed.",
        ERR_ACCOUNT_NOT_FOUND: "Sender or receiver account does not exist.",
        ERR_ACCOUNT_INACTIVE: "Sender or receiver account is not ACTIVE.",
        ERR_ROLLBACK_COMPLETED: "Transfer failed after sender deduction and was automatically rolled back.",
        ERR_DB_FAILURE: "Database error occurred while processing the transfer.",
        ERR_NETWORK: "Network error occurred while connecting to the server.",
        ERR_SERVER: "Unexpected server error occurred while processing the transfer."
    };

    function getMessage(code, fallback = "Transfer failed.") {
        if (code && ERROR_MESSAGES[code]) {
            return ERROR_MESSAGES[code];
        }
        return fallback;
    }

    function parseApiError(data = {}, status = 0) {
        const code = data.code || (status === 409 ? "ERR_DUPLICATE_TXN_ID" : "ERR_SERVER");
        const rolledBack = Boolean(data.rolled_back || code === "ERR_ROLLBACK_COMPLETED");
        const message = data.message || getMessage(code);

        return {
            code,
            rolledBack,
            transactionId: data.transaction_id || null,
            message
        };
    }

    function clearBanner(boxEl) {
        if (!boxEl) return;
        boxEl.style.display = "none";
        boxEl.innerHTML = "";
    }

    function renderBanner(boxEl, { type = "info", title = "", message = "", transactionId = null, items = [] }) {
        if (!boxEl) return;

        const colorMap = {
            success: { bg: "#e7f8f0", border: "#9fe3c2", text: "#0c6b48" },
            warning: { bg: "#fff7df", border: "#f5d787", text: "#8a5d06" },
            error:   { bg: "#fff0ee", border: "#f5b7b1", text: "#b02a21" },
            info:    { bg: "#eef5ff", border: "#bdd7ff", text: "#144b8f" }
        };
        const palette = colorMap[type] || colorMap.info;

        const listHtml = items.length
            ? `<ul style="margin: 8px 0 0 18px; padding: 0; font-size: 12px;">${items.map((i) => `<li>${TxnUtils.escapeHtml(i)}</li>`).join("")}</ul>`
            : "";

        boxEl.style.display = "block";
        boxEl.innerHTML = `
            <div style="background:${palette.bg};border:1px solid ${palette.border};color:${palette.text};border-radius:10px;padding:14px 16px;font-size:12px;">
                <div style="display:flex;justify-content:space-between;align-items:start;gap:12px;">
                    <div>
                        <div style="font-weight:700;font-size:13px;margin-bottom:4px;">${TxnUtils.escapeHtml(title)}</div>
                        <div>${TxnUtils.escapeHtml(message)}</div>
                        ${transactionId ? `<div style="margin-top:5px;"><strong>Transaction ID:</strong> ${TxnUtils.escapeHtml(transactionId)}</div>` : ""}
                        ${listHtml}
                    </div>
                    <button type="button" id="closeTransferBannerBtn" style="background:none;border:none;color:inherit;font-size:16px;cursor:pointer;line-height:1;">×</button>
                </div>
            </div>
        `;

        const closeBtn = boxEl.querySelector("#closeTransferBannerBtn");
        if (closeBtn) {
            closeBtn.addEventListener("click", () => clearBanner(boxEl));
        }
    }

    function showError(errInfo, boxEl = null) {
        const info = typeof errInfo === "string"
            ? { code: "ERR_SERVER", message: errInfo, rolledBack: false, transactionId: null }
            : errInfo;

        TxnUtils.showToast(info.message, "error");

        if (boxEl) {
            renderBanner(boxEl, {
                type: info.rolledBack ? "warning" : "error",
                title: info.rolledBack ? "Transfer Rolled Back" : "Transfer Failed",
                message: info.message,
                transactionId: info.transactionId,
                items: info.rolledBack
                    ? ["Sender balance restored automatically.", "Recorded as ROLLED_BACK / error log."]
                    : []
            });
        }
    }

    function showSuccess(data, boxEl = null) {
        const msg = data.message || "Transfer completed successfully.";
        TxnUtils.showToast(msg, "success");

        if (boxEl) {
            const items = [];
            if (data.sender_account && data.sender_new_balance !== undefined) {
                items.push(`Sender (${data.sender_account}) New Balance: ${TxnUtils.formatLKR(data.sender_new_balance)}`);
            }
            if (data.receiver_account && data.receiver_new_balance !== undefined) {
                items.push(`Receiver (${data.receiver_account}) New Balance: ${TxnUtils.formatLKR(data.receiver_new_balance)}`);
            }

            renderBanner(boxEl, {
                type: "success",
                title: "Transfer Successful",
                message: msg,
                transactionId: data.transaction_id || null,
                items
            });
        }
    }

    return {
        ERROR_MESSAGES,
        getMessage,
        parseApiError,
        clearBanner,
        renderBanner,
        showError,
        showSuccess
    };
})();