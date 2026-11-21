const TxnUtils = (() => {
    const lkrFormatter = new Intl.NumberFormat('en-LK', {
        style: 'currency',
        currency: 'LKR',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });

    function formatLKR(amount) {
        const num = Number(amount);
        if (!Number.isFinite(num)) return 'LKR 0.00';
        return lkrFormatter.format(num);
    }

    function validateAmount(rawValue) {
        if (rawValue === null || rawValue === undefined || String(rawValue).trim() === '') {
            return { valid: false, value: null, message: 'Please enter an amount.' };
        }

        const str = String(rawValue).trim();
        if (!/^\d+(\.\d{1,2})?$/.test(str)) {
            if (Number(str) < 0) {
                return { valid: false, value: null, message: 'Amount cannot be negative.' };
            }
            return {
                valid: false,
                value: null,
                message: 'Enter a valid positive number (up to 2 decimal places).'
            };
        }

        const num = Number(str);
        if (!Number.isFinite(num) || num <= 0) {
            return { valid: false, value: null, message: 'Amount must be greater than 0.' };
        }

        return { valid: true, value: num, message: 'Valid amount.' };
    }

    function validateAccountNumber(accNo) {
        const trimmed = String(accNo || '').trim();
        if (!trimmed) {
            return { valid: false, value: '', message: 'Please select or enter an account number.' };
        }
        return { valid: true, value: trimmed, message: 'Account selected.' };
    }

    function validateTransactionId(txnId) {
        const trimmed = String(txnId || '').trim();
        if (!trimmed) {
            return { valid: true, value: '', message: 'Auto-generated if left blank.' };
        }
        if (!/^[A-Za-z0-9\-_]{3,50}$/.test(trimmed)) {
            return {
                valid: false,
                value: trimmed,
                message: 'Transaction ID must be 3–50 characters (letters, numbers, -, _).'
            };
        }
        return { valid: true, value: trimmed.toUpperCase(), message: 'Valid custom ID.' };
    }

    function setValidationFeedback(el, state, message) {
        if (!el) return;
        el.textContent = message || '';
        el.classList.remove('feedback-valid', 'feedback-error', 'feedback-neutral');
        el.classList.add(
            state === 'valid' ? 'feedback-valid' :
            state === 'error' ? 'feedback-error' : 'feedback-neutral'
        );
    }

    function showToast(message, type = 'info') {
        let container = document.getElementById('txnToastContainer');
        if (!container) {
            container = document.createElement('div');
            container.id = 'txnToastContainer';
            container.className = 'txn-toast-container';
            document.body.appendChild(container);
        }

        const toast = document.createElement('div');
        toast.className = `txn-toast txn-toast-${type}`;
        toast.innerHTML = `
            <span class="txn-toast-msg">${escapeHtml(message)}</span>
            <button type="button" class="txn-toast-close" aria-label="Close">&times;</button>
        `;

        toast.querySelector('.txn-toast-close').addEventListener('click', () => toast.remove());
        container.appendChild(toast);

        setTimeout(() => {
            toast.classList.add('txn-toast-hide');
            setTimeout(() => toast.remove(), 250);
        }, 4500);
    }

    function escapeHtml(str) {
        return String(str)
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#039;');
    }

    async function fetchAccounts() {
        const res = await fetch('../backend/accounts/get_accounts.php', {
            headers: { 'Accept': 'application/json' }
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) {
            throw new Error(data.message || 'Failed to load accounts.');
        }
        if (Array.isArray(data)) return data;
        if (Array.isArray(data.accounts)) return data.accounts;
        if (Array.isArray(data.data)) return data.data;
        return [];
    }

    return {
        formatLKR,
        validateAmount,
        validateAccountNumber,
        validateTransactionId,
        setValidationFeedback,
        showToast,
        escapeHtml,
        fetchAccounts
    };
})();