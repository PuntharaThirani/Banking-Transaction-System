<?php

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../config/response.php';
require_once __DIR__ . '/generate_txn_id.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    sendResponse(false, 'Only POST method is allowed.', [], 405);
}

$input = getJsonInput();
if (empty($input) && !empty($_POST)) {
    $input = $_POST;
}

$accountNumber = isset($input['account_number']) ? trim((string) $input['account_number']) : '';
$rawAmount     = $input['amount'] ?? null;
$customTxnId   = isset($input['transaction_id']) ? trim((string) $input['transaction_id']) : '';

// 1. Basic validation
if ($accountNumber === '') {
    logTransactionError($pdo, $customTxnId ?: null, 'ERR_INVALID_ACCOUNT', 'Account number is required.', null, null, $rawAmount);
    sendResponse(false, 'Account number is required.', ['code' => 'ERR_INVALID_ACCOUNT'], 400);
}

if ($rawAmount === null || $rawAmount === '' || is_bool($rawAmount) || !is_numeric($rawAmount)) {
    logTransactionError($pdo, $customTxnId ?: null, 'ERR_INVALID_AMOUNT', 'Amount must be a valid number.', null, $accountNumber, null);
    sendResponse(false, 'Amount must be a valid number.', ['code' => 'ERR_INVALID_AMOUNT'], 400);
}

$amountStr = trim((string) $rawAmount);
if (!preg_match('/^\d+(\.\d{1,2})?$/', $amountStr)) {
    logTransactionError($pdo, $customTxnId ?: null, 'ERR_INVALID_AMOUNT', 'Amount cannot have more than 2 decimal places.', null, $accountNumber, $rawAmount);
    sendResponse(false, 'Amount cannot have more than 2 decimal places.', ['code' => 'ERR_INVALID_AMOUNT'], 400);
}

$amount = (float) $amountStr;
if ($amount <= 0) {
    logTransactionError($pdo, $customTxnId ?: null, 'ERR_INVALID_AMOUNT', 'Deposit amount must be greater than 0.', null, $accountNumber, $amount);
    sendResponse(false, 'Deposit amount must be greater than 0.', ['code' => 'ERR_INVALID_AMOUNT'], 400);
}

if ($customTxnId !== '' && !preg_match('/^[A-Za-z0-9\-_]{3,50}$/', $customTxnId)) {
    logTransactionError($pdo, null, 'ERR_INVALID_TXN_ID', 'Invalid transaction ID format.', null, $accountNumber, $amount);
    sendResponse(false, 'Invalid transaction ID format.', ['code' => 'ERR_INVALID_TXN_ID'], 400);
}

// 2. Transaction ID & Duplicate Check
$txnId = $customTxnId !== '' ? strtoupper($customTxnId) : generateTransactionId($pdo);

$dupStmt = $pdo->prepare("SELECT id, status FROM transactions WHERE transaction_id = :txn_id LIMIT 1");
$dupStmt->execute([':txn_id' => $txnId]);
if ($dupStmt->fetch()) {
    logTransactionError($pdo, $txnId, 'ERR_DUPLICATE_TXN_ID', "Duplicate transaction ID: {$txnId}", null, $accountNumber, $amount);
    sendResponse(false, "Transaction ID '{$txnId}' has already been used.", [
        'code' => 'ERR_DUPLICATE_TXN_ID',
        'transaction_id' => $txnId
    ], 409);
}

// 3. Atomic transaction with row lock (FOR UPDATE)
try {
    $pdo->beginTransaction();

    $accStmt = $pdo->prepare(
        "SELECT id, account_number, customer_name, balance, status
         FROM accounts
         WHERE account_number = :acc_no
         FOR UPDATE"
    );
    $accStmt->execute([':acc_no' => $accountNumber]);
    $account = $accStmt->fetch();

    if (!$account) {
        $pdo->rollBack();
        logTransactionError($pdo, $txnId, 'ERR_ACCOUNT_NOT_FOUND', "Account '{$accountNumber}' does not exist.", null, $accountNumber, $amount);
        sendResponse(false, 'Account not found.', ['code' => 'ERR_ACCOUNT_NOT_FOUND'], 404);
    }

    if ($account['status'] !== 'ACTIVE') {
        $pdo->rollBack();
        $reason = "Account '{$accountNumber}' is {$account['status']}.";
        logTransactionError($pdo, $txnId, 'ERR_ACCOUNT_INACTIVE', $reason, null, $accountNumber, $amount);
        sendResponse(false, $reason, ['code' => 'ERR_ACCOUNT_INACTIVE'], 400);
    }

    $currentBalance = (float) $account['balance'];
    $newBalance     = round($currentBalance + $amount, 2);
    $formattedAmt   = number_format($amount, 2, '.', '');
    $formattedNew   = number_format($newBalance, 2, '.', '');

    // Update account balance
    $updStmt = $pdo->prepare("UPDATE accounts SET balance = :balance WHERE id = :id");
    $updStmt->execute([
        ':balance' => $formattedNew,
        ':id'      => $account['id']
    ]);

    // Insert into transactions
    $txnStmt = $pdo->prepare(
        "INSERT INTO transactions
            (transaction_id, transaction_type, from_account, to_account, amount, status, failure_reason)
         VALUES
            (:txn_id, 'DEPOSIT', NULL, :to_acc, :amount, 'SUCCESS', NULL)"
    );
    $txnStmt->execute([
        ':txn_id' => $txnId,
        ':to_acc' => $accountNumber,
        ':amount' => $formattedAmt
    ]);

    // Insert into ledger_entries
    $ledgerStmt = $pdo->prepare(
        "INSERT INTO ledger_entries
            (transaction_id, account_number, entry_type, amount, balance_after, description)
         VALUES
            (:txn_id, :acc_no, 'CREDIT', :amount, :balance_after, :description)"
    );
    $ledgerStmt->execute([
        ':txn_id'        => $txnId,
        ':acc_no'        => $accountNumber,
        ':amount'        => $formattedAmt,
        ':balance_after' => $formattedNew,
        ':description'   => "Deposit to {$accountNumber}"
    ]);

    $pdo->commit();

    sendResponse(true, 'Deposit completed successfully.', [
        'transaction_id' => $txnId,
        'type'           => 'DEPOSIT',
        'account_number' => $accountNumber,
        'customer_name'  => $account['customer_name'],
        'amount'         => (float) $formattedAmt,
        'new_balance'    => (float) $formattedNew
    ], 201);

} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }

    // Duplicate key race condition fallback (SQLSTATE 23000 / MySQL 1062)
    if ($e->getCode() === '23000' || (isset($e->errorInfo[1]) && (int) $e->errorInfo[1] === 1062)) {
        logTransactionError($pdo, $txnId, 'ERR_DUPLICATE_TXN_ID', "Duplicate transaction ID on commit: {$txnId}", null, $accountNumber, $amount);
        sendResponse(false, "Transaction ID '{$txnId}' has already been used.", [
            'code' => 'ERR_DUPLICATE_TXN_ID',
            'transaction_id' => $txnId
        ], 409);
    }

    error_log("Deposit error [{$txnId}]: " . $e->getMessage());
    logTransactionError($pdo, $txnId, 'ERR_DB_FAILURE', 'Deposit failed due to a database error.', null, $accountNumber, $amount);
    sendResponse(false, 'Unable to process deposit right now. Please try again.', ['code' => 'ERR_DB_FAILURE'], 500);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log("Unexpected deposit error [{$txnId}]: " . $e->getMessage());
    sendResponse(false, 'Unexpected error occurred while processing deposit.', ['code' => 'ERR_SERVER'], 500);
}