<?php

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../config/response.php';
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/generate_txn_id.php';

startSecureSession();

$isAdmin = isset($_SESSION['admin_id']);
$isCustomer = isset($_SESSION['customer_account_id']);

if (!$isAdmin && !$isCustomer) {
    sendResponse(false, 'Unauthorized. Please login first.', ['code' => 'UNAUTHORIZED'], 401);
}

// -------------------------------------------------------------
// GET: Inspect / Validate transaction for reversal
// -------------------------------------------------------------
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $txnId = isset($_GET['transaction_id']) ? trim((string) $_GET['transaction_id']) : '';

    if ($txnId === '') {
        sendResponse(false, 'Transaction ID is required.', ['code' => 'ERR_INVALID_TXN_ID'], 400);
    }

    try {
        $stmt = $pdo->prepare("
            SELECT
                id, transaction_id, transaction_type, from_account, to_account,
                amount, status, failure_reason, reverses_transaction_id, created_at
            FROM transactions
            WHERE transaction_id = :txn_id
            LIMIT 1
        ");
        $stmt->execute([':txn_id' => $txnId]);
        $txn = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$txn) {
            sendResponse(false, "Transaction '{$txnId}' not found.", ['code' => 'ERR_TXN_NOT_FOUND'], 404);
        }

        // Customer authorization: verify customer is party to the transaction
        if ($isCustomer && !$isAdmin) {
            $accId = (int) $_SESSION['customer_account_id'];
            $stmtAcc = $pdo->prepare("SELECT account_number FROM accounts WHERE id = ? LIMIT 1");
            $stmtAcc->execute([$accId]);
            $custAcc = $stmtAcc->fetchColumn();

            if ($txn['from_account'] !== $custAcc && $txn['to_account'] !== $custAcc) {
                sendResponse(false, 'Access denied. You can only inspect your own transactions.', ['code' => 'FORBIDDEN'], 403);
            }
        }

        $type = strtoupper($txn['transaction_type']);
        $status = strtoupper($txn['status']);

        // Check eligibility
        $eligible = true;
        $ineligibilityReason = '';

        if ($type === 'REVERSAL') {
            $eligible = false;
            $ineligibilityReason = 'Cannot reverse a reversal transaction.';
        } elseif ($status === 'REVERSED') {
            $eligible = false;
            $ineligibilityReason = 'Transaction has already been reversed.';
        } elseif ($status !== 'SUCCESS') {
            $eligible = false;
            $ineligibilityReason = "Transaction cannot be reversed because its status is '{$status}'.";
        }

        sendResponse(true, 'Transaction lookup successful.', [
            'transaction'           => $txn,
            'eligible'              => $eligible,
            'ineligibility_reason'  => $ineligibilityReason
        ]);
    } catch (Throwable $e) {
        error_log("Reversal lookup error: " . $e->getMessage());
        sendResponse(false, 'Failed to inspect transaction.', ['error' => $e->getMessage()], 500);
    }
}

// -------------------------------------------------------------
// POST: Execute atomic transaction reversal
// -------------------------------------------------------------
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    sendResponse(false, 'Method not allowed.', [], 405);
}

$input = getJsonInput();
if (empty($input) && !empty($_POST)) {
    $input = $_POST;
}

$origTxnId = isset($input['transaction_id']) ? trim((string) $input['transaction_id']) : '';
$reason    = isset($input['reason']) ? trim((string) $input['reason']) : 'Customer/Admin requested reversal';

if ($origTxnId === '') {
    sendResponse(false, 'Transaction ID is required for reversal.', ['code' => 'ERR_INVALID_TXN_ID'], 400);
}

if (strlen($reason) < 3) {
    sendResponse(false, 'A valid reason (minimum 3 characters) is required for reversal auditing.', ['code' => 'ERR_INVALID_REASON'], 400);
}

try {
    $pdo->beginTransaction();

    // 1. Lock original transaction row
    $txnStmt = $pdo->prepare("
        SELECT id, transaction_id, transaction_type, from_account, to_account, amount, status
        FROM transactions
        WHERE transaction_id = :txn_id
        FOR UPDATE
    ");
    $txnStmt->execute([':txn_id' => $origTxnId]);
    $origTxn = $txnStmt->fetch(PDO::FETCH_ASSOC);

    if (!$origTxn) {
        $pdo->rollBack();
        logTransactionError($pdo, $origTxnId, 'ERR_TXN_NOT_FOUND', "Transaction '{$origTxnId}' does not exist for reversal.");
        sendResponse(false, "Transaction '{$origTxnId}' not found.", ['code' => 'ERR_TXN_NOT_FOUND'], 404);
    }

    // 2. Customer authorization check
    if ($isCustomer && !$isAdmin) {
        $accId = (int) $_SESSION['customer_account_id'];
        $stmtAcc = $pdo->prepare("SELECT account_number FROM accounts WHERE id = ? LIMIT 1");
        $stmtAcc->execute([$accId]);
        $custAcc = $stmtAcc->fetchColumn();

        if ($origTxn['from_account'] !== $custAcc && $origTxn['to_account'] !== $custAcc) {
            $pdo->rollBack();
            sendResponse(false, 'Access denied. You can only reverse transactions involving your account.', ['code' => 'FORBIDDEN'], 403);
        }
    }

    $type   = strtoupper($origTxn['transaction_type']);
    $status = strtoupper($origTxn['status']);
    $amount = (float) $origTxn['amount'];

    // 3. Eligibility Checks
    if ($type === 'REVERSAL') {
        $pdo->rollBack();
        logTransactionError($pdo, $origTxnId, 'ERR_INVALID_REVERSAL', "Cannot reverse a reversal transaction.");
        sendResponse(false, 'Cannot reverse a reversal transaction.', ['code' => 'ERR_INVALID_REVERSAL'], 400);
    }

    if ($status === 'REVERSED') {
        $pdo->rollBack();
        logTransactionError($pdo, $origTxnId, 'ERR_ALREADY_REVERSED', "Transaction '{$origTxnId}' is already reversed.");
        sendResponse(false, "Transaction '{$origTxnId}' has already been reversed.", ['code' => 'ERR_ALREADY_REVERSED'], 409);
    }

    if ($status !== 'SUCCESS') {
        $pdo->rollBack();
        logTransactionError($pdo, $origTxnId, 'ERR_INVALID_STATUS', "Cannot reverse transaction with status '{$status}'.");
        sendResponse(false, "Cannot reverse transaction with status '{$status}'. Only SUCCESS transactions can be reversed.", ['code' => 'ERR_INVALID_STATUS'], 400);
    }

    // 4. Generate new Reversal Transaction ID
    $reversalTxnId = generateTransactionId($pdo);

    // 5. Perform reversal based on original transaction type
    if ($type === 'DEPOSIT') {
        // Original: Credited to_account.
        // Reversal: Debit to_account.
        $targetAcc = $origTxn['to_account'];

        $accStmt = $pdo->prepare("SELECT balance, status FROM accounts WHERE account_number = :acc FOR UPDATE");
        $accStmt->execute([':acc' => $targetAcc]);
        $account = $accStmt->fetch(PDO::FETCH_ASSOC);

        if (!$account) {
            $pdo->rollBack();
            sendResponse(false, "Account '{$targetAcc}' not found.", ['code' => 'ERR_ACCOUNT_NOT_FOUND'], 404);
        }

        if ($account['status'] !== 'ACTIVE') {
            $pdo->rollBack();
            sendResponse(false, "Account '{$targetAcc}' is {$account['status']}. Reversal cannot proceed.", ['code' => 'ERR_ACCOUNT_INACTIVE'], 400);
        }

        $currentBalance = (float) $account['balance'];
        if ($currentBalance < $amount) {
            $pdo->rollBack();
            $msg = "Cannot reverse deposit: Account has insufficient balance (LKR " . number_format($currentBalance, 2) . ") to deduct LKR " . number_format($amount, 2) . ".";
            logTransactionError($pdo, $origTxnId, 'ERR_INSUFFICIENT_FUNDS', $msg, null, $targetAcc, $amount);
            sendResponse(false, $msg, ['code' => 'ERR_INSUFFICIENT_FUNDS', 'current_balance' => $currentBalance], 422);
        }

        $newBalance = $currentBalance - $amount;

        // Update balance
        $upd = $pdo->prepare("UPDATE accounts SET balance = :new_bal WHERE account_number = :acc");
        $upd->execute([':new_bal' => $newBalance, ':acc' => $targetAcc]);

        // Insert compensating ledger entry
        $ledger = $pdo->prepare("
            INSERT INTO ledger_entries (transaction_id, account_number, entry_type, amount, balance_after, description)
            VALUES (:txn_id, :acc, 'DEBIT', :amount, :bal_after, :descr)
        ");
        $ledger->execute([
            ':txn_id'    => $reversalTxnId,
            ':acc'       => $targetAcc,
            ':amount'    => $amount,
            ':bal_after' => $newBalance,
            ':descr'     => mb_substr("Reversal of DEPOSIT {$origTxnId} ({$reason})", 0, 255)
        ]);

        // Insert reversal transaction record
        $insTxn = $pdo->prepare("
            INSERT INTO transactions (transaction_id, transaction_type, from_account, to_account, amount, status, failure_reason, reverses_transaction_id)
            VALUES (:txn_id, 'REVERSAL', :from_acc, NULL, :amount, 'SUCCESS', :reason, :rev_target)
        ");
        $insTxn->execute([
            ':txn_id'     => $reversalTxnId,
            ':from_acc'   => $targetAcc,
            ':amount'     => $amount,
            ':reason'     => mb_substr("Reversal of {$origTxnId}: {$reason}", 0, 255),
            ':rev_target' => $origTxnId
        ]);

    } elseif ($type === 'WITHDRAWAL') {
        // Original: Debited from_account.
        // Reversal: Credit from_account.
        $targetAcc = $origTxn['from_account'];

        $accStmt = $pdo->prepare("SELECT balance, status FROM accounts WHERE account_number = :acc FOR UPDATE");
        $accStmt->execute([':acc' => $targetAcc]);
        $account = $accStmt->fetch(PDO::FETCH_ASSOC);

        if (!$account) {
            $pdo->rollBack();
            sendResponse(false, "Account '{$targetAcc}' not found.", ['code' => 'ERR_ACCOUNT_NOT_FOUND'], 404);
        }

        if ($account['status'] !== 'ACTIVE') {
            $pdo->rollBack();
            sendResponse(false, "Account '{$targetAcc}' is {$account['status']}. Reversal cannot proceed.", ['code' => 'ERR_ACCOUNT_INACTIVE'], 400);
        }

        $newBalance = ((float) $account['balance']) + $amount;

        // Update balance
        $upd = $pdo->prepare("UPDATE accounts SET balance = :new_bal WHERE account_number = :acc");
        $upd->execute([':new_bal' => $newBalance, ':acc' => $targetAcc]);

        // Insert compensating ledger entry
        $ledger = $pdo->prepare("
            INSERT INTO ledger_entries (transaction_id, account_number, entry_type, amount, balance_after, description)
            VALUES (:txn_id, :acc, 'CREDIT', :amount, :bal_after, :descr)
        ");
        $ledger->execute([
            ':txn_id'    => $reversalTxnId,
            ':acc'       => $targetAcc,
            ':amount'    => $amount,
            ':bal_after' => $newBalance,
            ':descr'     => mb_substr("Reversal of WITHDRAWAL {$origTxnId} ({$reason})", 0, 255)
        ]);

        // Insert reversal transaction record
        $insTxn = $pdo->prepare("
            INSERT INTO transactions (transaction_id, transaction_type, from_account, to_account, amount, status, failure_reason, reverses_transaction_id)
            VALUES (:txn_id, 'REVERSAL', NULL, :to_acc, :amount, 'SUCCESS', :reason, :rev_target)
        ");
        $insTxn->execute([
            ':txn_id'     => $reversalTxnId,
            ':to_acc'     => $targetAcc,
            ':amount'     => $amount,
            ':reason'     => mb_substr("Reversal of {$origTxnId}: {$reason}", 0, 255),
            ':rev_target' => $origTxnId
        ]);

    } elseif ($type === 'TRANSFER') {
        // Original: Debited from_account (sender) and Credited to_account (receiver).
        // Reversal: Debit to_account (receiver) and Credit from_account (sender).
        $origSender   = $origTxn['from_account'];
        $origReceiver = $origTxn['to_account'];

        // Sort accounts alphabetically to lock in strict order (deadlock prevention)
        $ordered = [$origSender, $origReceiver];
        sort($ordered, SORT_STRING);

        $lockStmt = $pdo->prepare("SELECT account_number, balance, status FROM accounts WHERE account_number IN (?, ?) FOR UPDATE");
        $lockStmt->execute($ordered);
        $accounts = $lockStmt->fetchAll(PDO::FETCH_ASSOC);

        $accMap = [];
        foreach ($accounts as $a) {
            $accMap[$a['account_number']] = $a;
        }

        if (!isset($accMap[$origSender]) || !isset($accMap[$origReceiver])) {
            $pdo->rollBack();
            sendResponse(false, 'One or both accounts involved in this transfer no longer exist.', ['code' => 'ERR_ACCOUNT_NOT_FOUND'], 404);
        }

        if ($accMap[$origSender]['status'] !== 'ACTIVE' || $accMap[$origReceiver]['status'] !== 'ACTIVE') {
            $pdo->rollBack();
            sendResponse(false, 'One or both accounts are not ACTIVE. Reversal cannot proceed.', ['code' => 'ERR_ACCOUNT_INACTIVE'], 400);
        }

        $receiverBal = (float) $accMap[$origReceiver]['balance'];
        if ($receiverBal < $amount) {
            $pdo->rollBack();
            $msg = "Cannot reverse transfer: Recipient account '{$origReceiver}' has insufficient balance (LKR " . number_format($receiverBal, 2) . ") to return LKR " . number_format($amount, 2) . ".";
            logTransactionError($pdo, $origTxnId, 'ERR_INSUFFICIENT_FUNDS', $msg, $origSender, $origReceiver, $amount);
            sendResponse(false, $msg, ['code' => 'ERR_INSUFFICIENT_FUNDS', 'recipient_balance' => $receiverBal], 422);
        }

        $newReceiverBal = $receiverBal - $amount;
        $newSenderBal   = ((float) $accMap[$origSender]['balance']) + $amount;

        // Update receiver (debit)
        $updRec = $pdo->prepare("UPDATE accounts SET balance = :bal WHERE account_number = :acc");
        $updRec->execute([':bal' => $newReceiverBal, ':acc' => $origReceiver]);

        // Update sender (credit refund)
        $updSend = $pdo->prepare("UPDATE accounts SET balance = :bal WHERE account_number = :acc");
        $updSend->execute([':bal' => $newSenderBal, ':acc' => $origSender]);

        // Insert receiver debit ledger entry
        $recLedger = $pdo->prepare("
            INSERT INTO ledger_entries (transaction_id, account_number, entry_type, amount, balance_after, description)
            VALUES (:txn_id, :acc, 'DEBIT', :amount, :bal, :descr)
        ");
        $recLedger->execute([
            ':txn_id' => $reversalTxnId,
            ':acc'    => $origReceiver,
            ':amount' => $amount,
            ':bal'    => $newReceiverBal,
            ':descr'  => mb_substr("Reversal debit for TRANSFER {$origTxnId} ({$reason})", 0, 255)
        ]);

        // Insert sender credit ledger entry
        $sendLedger = $pdo->prepare("
            INSERT INTO ledger_entries (transaction_id, account_number, entry_type, amount, balance_after, description)
            VALUES (:txn_id, :acc, 'CREDIT', :amount, :bal, :descr)
        ");
        $sendLedger->execute([
            ':txn_id' => $reversalTxnId,
            ':acc'    => $origSender,
            ':amount' => $amount,
            ':bal'    => $newSenderBal,
            ':descr'  => mb_substr("Reversal refund for TRANSFER {$origTxnId} ({$reason})", 0, 255)
        ]);

        // Insert reversal transaction record
        $insTxn = $pdo->prepare("
            INSERT INTO transactions (transaction_id, transaction_type, from_account, to_account, amount, status, failure_reason, reverses_transaction_id)
            VALUES (:txn_id, 'REVERSAL', :from_acc, :to_acc, :amount, 'SUCCESS', :reason, :rev_target)
        ");
        $insTxn->execute([
            ':txn_id'     => $reversalTxnId,
            ':from_acc'   => $origReceiver,
            ':to_acc'     => $origSender,
            ':amount'     => $amount,
            ':reason'     => mb_substr("Reversal of {$origTxnId}: {$reason}", 0, 255),
            ':rev_target' => $origTxnId
        ]);
    } else {
        $pdo->rollBack();
        sendResponse(false, "Unsupported transaction type '{$type}' for reversal.", ['code' => 'ERR_UNSUPPORTED_TYPE'], 400);
    }

    // 6. Update Original Transaction to REVERSED status
    $updOrig = $pdo->prepare("
        UPDATE transactions
        SET status = 'REVERSED',
            failure_reason = SUBSTRING(CONCAT(COALESCE(failure_reason, ''), CASE WHEN failure_reason IS NULL OR failure_reason = '' THEN '' ELSE ' | ' END, 'Reversed by ', :rev_id, ' on ', NOW(), ' - Reason: ', :reason), 1, 255)
        WHERE id = :id
    ");
    $updOrig->execute([
        ':rev_id' => $reversalTxnId,
        ':reason' => $reason,
        ':id'     => $origTxn['id']
    ]);

    $pdo->commit();

    sendResponse(true, "Transaction '{$origTxnId}' was successfully reversed.", [
        'original_transaction_id' => $origTxnId,
        'reversal_transaction_id' => $reversalTxnId,
        'transaction_type'        => $type,
        'amount'                  => $amount,
        'reason'                  => $reason
    ]);

} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log("Reversal execution error: " . $e->getMessage());
    logTransactionError($pdo, $origTxnId ?: null, 'ERR_SERVER', "Reversal failed: " . $e->getMessage());
    sendResponse(false, 'Database or system error occurred while reversing transaction: ' . $e->getMessage(), ['code' => 'ERR_SERVER'], 500);
}
