
/**
 * Banking Transaction Error Management System
 * Module: Transaction Reversal (reversal.js)
 *
 * Customer:
 * 1. Inspect transaction
 * 2. Submit reversal request
 * 3. Wait for admin approval
 *
 * IMPORTANT:
 * Customer submission does NOT reverse the transaction.
 * Balance changes only after admin approval.
 */

const ReversalManager = (() => {


    // 1. CONFIGURATION
    const API_URL = '../backend/transactions/reversal.php';

    const state = {
        currentTxnId: null,
        currentTxn: null,
        isSubmitting: false
    };

   
    // 2. DOM HELPERS

    const getElement = (id) => document.getElementById(id);

    function showElement(element) {
        if (!element) return;

        element.style.display = '';
        element.classList.remove('d-none');
    }

    function hideElement(element) {
        if (!element) return;

        element.style.display = 'none';
    }

  
    // 3. NOTIFICATION

    function showMessage(message, type = 'info') {

        if (typeof window.showToast === 'function') {
            window.showToast(message, type);
            return;
        }

        if (typeof window.showNotification === 'function') {
            window.showNotification(message, type);
            return;
        }

        alert(message);
    }

   
    // 4. API REQUEST

    async function apiRequest(url, options = {}) {

        const response = await fetch(url, {
            credentials: 'same-origin',
            ...options
        });

        let result;

        try {
            result = await response.json();
        } catch (error) {
            console.error('Invalid JSON response:', error);
            throw new Error(
                'Invalid server response. Please try again.'
            );
        }

        if (
            !response.ok ||
            !result ||
            result.success !== true
        ) {
            throw new Error(
                result?.message || 'Something went wrong.'
            );
        }

        return result;
    }

    
    // 5. CUSTOM MODAL CONTROLS

    function openModal() {

        const modalElement = getElement(
            'reversalConfirmModal'
        );

        if (!modalElement) {
            console.error('Reversal modal not found.');
            return false;
        }

        modalElement.style.display = 'flex';
        modalElement.classList.add('show');
        modalElement.removeAttribute('aria-hidden');

        document.body.style.overflow = 'hidden';

        return true;
    }

    function closeModal() {

        const modalElement = getElement(
            'reversalConfirmModal'
        );

        if (!modalElement) return;

        modalElement.style.display = 'none';
        modalElement.classList.remove('show');
        modalElement.setAttribute('aria-hidden', 'true');

        document.body.style.overflow = '';
    }

   
    // 6. ERROR MESSAGE

    function showError(message) {

        const errorBanner = getElement(
            'revModalErrorBanner'
        );

        if (errorBanner) {
            errorBanner.textContent = message;
            showElement(errorBanner);
        } else {
            showMessage(message, 'error');
        }
    }

    function clearError() {

        const errorBanner = getElement(
            'revModalErrorBanner'
        );

        if (errorBanner) {
            errorBanner.textContent = '';
            hideElement(errorBanner);
        }
    }

   
    // 7. FORMAT HELPERS

    function formatCurrency(amount) {

        const numericAmount = Number(amount);

        if (!Number.isFinite(numericAmount)) {
            return 'Rs. 0.00';
        }

        return 'Rs. ' + numericAmount.toLocaleString(
            'en-US',
            {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            }
        );
    }

    function formatTransactionType(type) {

        const types = {
            DEPOSIT: 'Deposit',
            WITHDRAWAL: 'Withdrawal',
            TRANSFER: 'Transfer',
            REVERSAL: 'Reversal'
        };

        return types[type] || type || 'Unknown';
    }

   
    // 8. SUBMIT BUTTON STATE

    function setSubmitting(isSubmitting) {

        state.isSubmitting = isSubmitting;

        const button = getElement(
            'revModalSubmitBtn'
        );

        if (!button) return;

        button.disabled = isSubmitting;

        button.innerHTML = isSubmitting
            ? '<span class="spinner-border spinner-border-sm me-1"></span> Submitting Request...'
            : '<i class="bi bi-arrow-counterclockwise me-1"></i> Submit Reversal Request';
    }

    function updateSubmitButtonState() {

        const reasonInput = getElement(
            'revModalReasonInput'
        );

        const checkbox = getElement(
            'revModalConfirmCheckbox'
        );

        const submitButton = getElement(
            'revModalSubmitBtn'
        );

        if (!reasonInput || !checkbox || !submitButton) {
            return;
        }

        const reason = reasonInput.value.trim();

        const valid =
            reason.length >= 3 &&
            reason.length <= 255 &&
            checkbox.checked &&
            state.currentTxn !== null &&
            state.currentTxn.eligible === true &&
            !state.isSubmitting;

        submitButton.disabled = !valid;
    }

   
    // 9. RESET MODAL

    function resetModal() {

        const reasonInput = getElement(
            'revModalReasonInput'
        );

        const checkbox = getElement(
            'revModalConfirmCheckbox'
        );

        const warning = getElement(
            'revModalEligibilityWarning'
        );

        const submitButton = getElement(
            'revModalSubmitBtn'
        );

        if (reasonInput) {
            reasonInput.value = '';
        }

        if (checkbox) {
            checkbox.checked = false;
        }

        if (warning) {
            hideElement(warning);
            warning.textContent = '';
        }

        if (submitButton) {
            submitButton.disabled = true;
        }

        clearError();
        setSubmitting(false);
    }

    // 10. INSPECT TRANSACTION

    async function inspectTransaction(transactionId) {

        const url =
            API_URL +
            '?transaction_id=' +
            encodeURIComponent(transactionId);

        return await apiRequest(url, {
            method: 'GET'
        });
    }

    
    // 11. OPEN REVERSAL MODAL

    async function open(transactionId) {

        if (!transactionId) {
            showMessage(
                'Transaction ID is required.',
                'error'
            );
            return;
        }

        state.currentTxnId = transactionId;
        state.currentTxn = null;

        resetModal();

        const warning = getElement(
            'revModalEligibilityWarning'
        );

        if (warning) {
            warning.textContent =
                'Checking transaction eligibility...';

            showElement(warning);
        }

        if (!openModal()) return;

        try {

            const result = await inspectTransaction(
                transactionId
            );

            console.log(
                'FULL API RESPONSE:',
                result
            );

            /*
             * IMPORTANT:
             * response.php uses array_merge().
             *
             * Therefore the response is:
             *
             * {
             *   success: true,
             *   message: "...",
             *   transaction: {...},
             *   eligible: true,
             *   ineligibility_reason: null
             * }
             *
             * NOT result.data.transaction
             */

            const data = result;

            if (
                !data ||
                typeof data !== 'object'
            ) {
                throw new Error(
                    'Invalid transaction data received from server.'
                );
            }

            const txn = data.transaction;

            if (
                !txn ||
                typeof txn !== 'object'
            ) {
                console.error(
                    'Transaction data missing:',
                    result
                );

                throw new Error(
                    'Transaction details not found. Please check the API response.'
                );
            }

            if (
                !txn.transaction_id ||
                !txn.transaction_type ||
                txn.amount === undefined
            ) {
                console.error(
                    'Incomplete transaction information:',
                    txn
                );

                throw new Error(
                    'Transaction information is incomplete.'
                );
            }

            state.currentTxn = {
                ...txn,
                eligible: data.eligible === true
            };

            // Display transaction details.

            const txnIdElement = getElement(
                'revModalTxnId'
            );

            const typeElement = getElement(
                'revModalType'
            );

            const amountElement = getElement(
                'revModalAmount'
            );

            const impactElement = getElement(
                'revModalImpactSummary'
            );

            if (txnIdElement) {
                txnIdElement.textContent =
                    txn.transaction_id;
            }

            if (typeElement) {
                typeElement.textContent =
                    formatTransactionType(
                        txn.transaction_type
                    );
            }

            if (amountElement) {
                amountElement.textContent =
                    formatCurrency(txn.amount);
            }

            if (impactElement) {
                impactElement.textContent =
                    'Your reversal request will be sent to the administrator. ' +
                    'Your account balance will not change until the request is approved.';
            }

            // Check eligibility.

            if (data.eligible !== true) {

                const reason =
                    data.ineligibility_reason ||
                    'This transaction is not eligible for reversal.';

                if (warning) {
                    warning.textContent = reason;
                    showElement(warning);
                }

                updateSubmitButtonState();

                return;
            }

            if (warning) {
                hideElement(warning);
            }

            updateSubmitButtonState();

        } catch (error) {

            console.error(
                'Transaction inspection error:',
                error
            );

            showError(error.message);
        }
    }

    
    // 12. SUBMIT REVERSAL REQUEST

    async function handleSubmit() {

        if (state.isSubmitting) return;

        clearError();

        const reasonInput = getElement(
            'revModalReasonInput'
        );

        const checkbox = getElement(
            'revModalConfirmCheckbox'
        );

        if (!reasonInput || !checkbox) {
            showError(
                'Reversal form elements are missing.'
            );
            return;
        }

        const reason = reasonInput.value.trim();

        if (
            !state.currentTxnId ||
            !state.currentTxn ||
            state.currentTxn.eligible !== true
        ) {
            showError(
                'Please select an eligible transaction.'
            );
            return;
        }

        if (reason.length < 3) {
            showError(
                'Please enter a reason with at least 3 characters.'
            );
            return;
        }

        if (reason.length > 255) {
            showError(
                'Reason cannot exceed 255 characters.'
            );
            return;
        }

        if (!checkbox.checked) {
            showError(
                'Please confirm before submitting the request.'
            );
            return;
        }

        const originalTxnId = state.currentTxnId;

        try {

            setSubmitting(true);

            const result = await apiRequest(
                API_URL,
                {
                    method: 'POST',

                    headers: {
                        'Content-Type': 'application/json'
                    },

                    body: JSON.stringify({
                        action: 'request',
                        transaction_id: originalTxnId,
                        reason: reason
                    })
                }
            );

            console.log(
                'Reversal request response:',
                result
            );

            // Customer request is saved as PENDING.
            // No balance is changed here.

            closeModal();

            state.currentTxnId = null;
            state.currentTxn = null;

            resetModal();

            showMessage(
                result.message ||
                'Reversal request submitted successfully. Waiting for admin approval.',
                'success'
            );

            // Refresh history if available.

            if (
                window.TransactionHistory &&
                typeof window.TransactionHistory.refresh === 'function'
            ) {
                await window.TransactionHistory.refresh();
            }

        } catch (error) {

            console.error(
                'Reversal submission error:',
                error
            );

            showError(error.message);

        } finally {

            setSubmitting(false);
            updateSubmitButtonState();
        }
    }

    // 13. CLOSE MODAL

    function handleClose() {

        closeModal();

        state.currentTxnId = null;
        state.currentTxn = null;

        resetModal();
    }

  
    // 14. EVENT LISTENERS

    function init() {

        const submitButton = getElement(
            'revModalSubmitBtn'
        );

        const reasonInput = getElement(
            'revModalReasonInput'
        );

        const checkbox = getElement(
            'revModalConfirmCheckbox'
        );

        const closeButtons = document.querySelectorAll(
            '.close-reversal-modal'
        );

        if (submitButton) {
            submitButton.addEventListener(
                'click',
                handleSubmit
            );
        }

        if (reasonInput) {
            reasonInput.addEventListener(
                'input',
                updateSubmitButtonState
            );
        }

        if (checkbox) {
            checkbox.addEventListener(
                'change',
                updateSubmitButtonState
            );
        }

        closeButtons.forEach(button => {
            button.addEventListener(
                'click',
                handleClose
            );
        });

        // Close when clicking outside modal content.

        const modalElement = getElement(
            'reversalConfirmModal'
        );

        if (modalElement) {
            modalElement.addEventListener(
                'click',
                function (event) {

                    if (event.target === modalElement) {
                        handleClose();
                    }
                }
            );
        }

        // Optional standalone transaction lookup.

        const lookupButton = getElement(
            'reversalLookupBtn'
        );

        const lookupInput = getElement(
            'reversalLookupInput'
        );

        if (lookupButton && lookupInput) {

            lookupButton.addEventListener(
                'click',
                () => {

                    const transactionId =
                        lookupInput.value.trim();

                    if (!transactionId) {
                        showMessage(
                            'Enter a transaction ID.',
                            'error'
                        );
                        return;
                    }

                    open(transactionId);
                }
            );
        }

        console.log(
            'ReversalManager initialized successfully.'
        );
    }


    // 15. PUBLIC METHODS

    return {
        init,
        open,
        close: handleClose
    };

})();


// 16. INITIALIZE
document.addEventListener(
    'DOMContentLoaded',
    () => {
        ReversalManager.init();
    }
);
