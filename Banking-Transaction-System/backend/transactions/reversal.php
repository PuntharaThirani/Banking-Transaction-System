<?php
/**
 * Banking Transaction Error Management System
 * Module: Transaction Reversal
 *
 * Customer:
 * - Inspect transaction
 * - Submit reversal request (PENDING)
 *
 * Admin:
 * - View reversal requests
 * - Approve / Reject requests
 *
 * IMPORTANT:
 * Customer request never changes account balance.
 * Balance changes only after admin approval.
 */

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../config/response.php';
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/generate_txn_id.php';

startSecureSession();

header('Content-Type: application/json; charset=utf-8');

$method = $_SERVER['REQUEST_METHOD'];

$isAdmin = isset($_SESSION['admin_id']);
$isCustomer = isset($_SESSION['customer_account_id']);

/* 1. HELPER FUNCTIONS */

function reversalGetAccount(PDO $pdo, string $accountNumber, bool $lock = false): array|false
{
    $sql = "SELECT * FROM accounts WHERE account_number = ?";
    
    if ($lock) {
        $sql .= " FOR UPDATE";
    }

    $stmt = $pdo->prepare($sql);
    $stmt->execute([$accountNumber]);

    return $stmt->fetch(PDO::FETCH_ASSOC);
}

function reversalCustomerAccountNumber(PDO $pdo, int $accountId): ?string
{
    $stmt = $pdo->prepare("
        SELECT account_number
        FROM accounts
        WHERE id = ?
        LIMIT 1
    ");

    $stmt->execute([$accountId]);

    $number = $stmt->fetchColumn();

    return $number !== false ? (string)$number : null;
}

function reversalGetCustomerOwnership(
    PDO $pdo,
    array $txn,
    string $accountNumber
): bool {

    $type = $txn['transaction_type'];

    if ($type === 'DEPOSIT') {
        return ($txn['to_account'] ?: $txn['account_number']) === $accountNumber;
    }

    if ($type === 'WITHDRAWAL') {
        return $txn['from_account'] === $accountNumber
            || $txn['account_number'] === $accountNumber;
    }

    if ($type === 'TRANSFER') {
        return $txn['from_account'] === $accountNumber;
    }

    return false;
}

function reversalCheckLedger(PDO $pdo, array $txn): bool
{
    $stmt = $pdo->prepare("
        SELECT account_number, entry_type, amount
        FROM ledger_entries
        WHERE transaction_id = ?
    ");

    $stmt->execute([$txn['transaction_id']]);

    $entries = $stmt->fetchAll(PDO::FETCH_ASSOC);

    $amount = (float)$txn['amount'];

    if ($txn['transaction_type'] === 'DEPOSIT') {

        $account = $txn['to_account'] ?: $txn['account_number'];

        foreach ($entries as $entry) {
            if (
                $entry['account_number'] === $account &&
                $entry['entry_type'] === 'CREDIT' &&
                abs((float)$entry['amount'] - $amount) < 0.001
            ) {
                return true;
            }
        }

        return false;
    }

    if ($txn['transaction_type'] === 'WITHDRAWAL') {

        $account = $txn['from_account'] ?: $txn['account_number'];

        foreach ($entries as $entry) {
            if (
                $entry['account_number'] === $account &&
                $entry['entry_type'] === 'DEBIT' &&
                abs((float)$entry['amount'] - $amount) < 0.001
            ) {
                return true;
            }
        }

        return false;
    }

    if ($txn['transaction_type'] === 'TRANSFER') {

        $debitFound = false;
        $creditFound = false;

        foreach ($entries as $entry) {

            if (
                $entry['account_number'] === $txn['from_account'] &&
                $entry['entry_type'] === 'DEBIT' &&
                abs((float)$entry['amount'] - $amount) < 0.001
            ) {
                $debitFound = true;
            }

            if (
                $entry['account_number'] === $txn['to_account'] &&
                $entry['entry_type'] === 'CREDIT' &&
                abs((float)$entry['amount'] - $amount) < 0.001
            ) {
                $creditFound = true;
            }
        }

        return $debitFound && $creditFound;
    }

    return false;
}

function reversalAddLedger(
    PDO $pdo,
    string $transactionId,
    string $accountNumber,
    string $entryType,
    float $amount,
    float $balance,
    string $description
): void {

    $stmt = $pdo->prepare("
        INSERT INTO ledger_entries
        (
            transaction_id,
            account_number,
            entry_type,
            amount,
            balance_after,
            description
        )
        VALUES (?, ?, ?, ?, ?, ?)
    ");

    $stmt->execute([
        $transactionId,
        $accountNumber,
        $entryType,
        $amount,
        $balance,
        $description
    ]);
}

function reversalGenerateId(PDO $pdo): string
{
    if (function_exists('generateTransactionId')) {
        return generateTransactionId($pdo);
    }

    return 'REV-' . strtoupper(bin2hex(random_bytes(8)));
}

/* 2. GET ACTIONS */

if ($method === 'GET') {

    /* 2A. ADMIN LIST REVERSAL REQUESTS */

    if (isset($_GET['action']) && $_GET['action'] === 'list') {

        if (!$isAdmin) {
            sendResponse(false, 'Admin access required.', [], 403);
        }

        try {

            $stmt = $pdo->query("
                SELECT
                    rr.*,
                    t.transaction_type,
                    t.amount,
                    t.status AS transaction_status,
                    t.from_account,
                    t.to_account,
                    t.account_number
                FROM reversal_requests rr
                INNER JOIN transactions t
                    ON rr.transaction_id = t.transaction_id
                ORDER BY rr.requested_at DESC
            ");

            $requests = $stmt->fetchAll(PDO::FETCH_ASSOC);

            sendResponse(
                true,
                'Reversal requests retrieved successfully.',
                ['requests' => $requests]
            );

        } catch (Throwable $e) {

            error_log('Reversal list error: ' . $e->getMessage());

            sendResponse(false, 'Unable to retrieve reversal requests.', [], 500);
        }
    }

    /* 2B. INSPECT TRANSACTION */

    if (isset($_GET['transaction_id'])) {

        if (!$isCustomer) {
            sendResponse(false, 'Customer access required.', [], 403);
        }

        $transactionId = trim($_GET['transaction_id']);

        if ($transactionId === '') {
            sendResponse(false, 'Transaction ID is required.', [], 400);
        }

        try {

            $stmt = $pdo->prepare("
                SELECT *
                FROM transactions
                WHERE transaction_id = ?
                LIMIT 1
            ");

            $stmt->execute([$transactionId]);

            $txn = $stmt->fetch(PDO::FETCH_ASSOC);

            if (!$txn) {
                sendResponse(false, 'Transaction not found.', [], 404);
            }

            $accountNumber = reversalCustomerAccountNumber(
                $pdo,
                (int)$_SESSION['customer_account_id']
            );

            if (
                !$accountNumber ||
                !reversalGetCustomerOwnership($pdo, $txn, $accountNumber)
            ) {
                sendResponse(
                    false,
                    'You cannot inspect this transaction.',
                    [],
                    403
                );
            }

            $eligible = true;
            $reason = null;

            if (
                $txn['status'] !== 'SUCCESS' ||
                !in_array(
                    $txn['transaction_type'],
                    ['DEPOSIT', 'WITHDRAWAL', 'TRANSFER'],
                    true
                )
            ) {
                $eligible = false;
                $reason = 'This transaction is not eligible for reversal.';
            }

            if ($eligible && !reversalCheckLedger($pdo, $txn)) {
                $eligible = false;
                $reason = 'Original ledger entries are incomplete or inconsistent.';
            }

            $check = $pdo->prepare("
                SELECT id
                FROM reversal_requests
                WHERE transaction_id = ?
                LIMIT 1
            ");

            $check->execute([$transactionId]);

            if ($check->fetch()) {
                $eligible = false;
                $reason = 'A reversal request already exists.';
            }

            sendResponse(
                true,
                'Transaction details retrieved successfully.',
                [
                    'transaction' => $txn,
                    'eligible' => $eligible,
                    'ineligibility_reason' => $reason
                ]
            );

        } catch (Throwable $e) {

            error_log('Transaction inspection error: ' . $e->getMessage());

            sendResponse(false, 'Unable to inspect transaction.', [], 500);
        }
    }

    sendResponse(false, 'Invalid GET request.', [], 400);
}

/* 3. POST ACTIONS */

if ($method === 'POST') {

    $rawInput = file_get_contents('php://input');
    $data = json_decode($rawInput, true);

    if (!is_array($data)) {
        $data = [];
    }

    $action = trim((string)($data['action'] ?? ''));

    /* 3A. CUSTOMER REQUEST */

    if ($action === 'request') {

        if (!$isCustomer) {
            sendResponse(false, 'Customer access required.', [], 403);
        }

        $transactionId = trim($data['transaction_id'] ?? '');
        $reason = trim($data['reason'] ?? '');

        if ($transactionId === '' || strlen($reason) < 3) {
            sendResponse(false, 'Transaction ID and a reason of at least 3 characters are required.', [], 400);
        }

        if (strlen($reason) > 255) {
            sendResponse(false, 'Reason cannot exceed 255 characters.', [], 400);
        }

        $customerAccountId = (int)$_SESSION['customer_account_id'];

        try {

            $pdo->beginTransaction();

            $stmt = $pdo->prepare("
                SELECT *
                FROM transactions
                WHERE transaction_id = ?
                FOR UPDATE
            ");

            $stmt->execute([$transactionId]);

            $txn = $stmt->fetch(PDO::FETCH_ASSOC);

            if (!$txn) {
                throw new Exception('Transaction not found.');
            }

            if (
                $txn['status'] !== 'SUCCESS' ||
                !in_array(
                    $txn['transaction_type'],
                    ['DEPOSIT', 'WITHDRAWAL', 'TRANSFER'],
                    true
                )
            ) {
                throw new Exception('This transaction is not eligible for reversal.');
            }

            $accountNumber = reversalCustomerAccountNumber(
                $pdo,
                $customerAccountId
            );

            if (
                !$accountNumber ||
                !reversalGetCustomerOwnership($pdo, $txn, $accountNumber)
            ) {
                throw new Exception('You cannot request reversal for this transaction.');
            }

            if (!reversalCheckLedger($pdo, $txn)) {
                throw new Exception('Original ledger entries are incomplete or inconsistent.');
            }

            $check = $pdo->prepare("
                SELECT id
                FROM reversal_requests
                WHERE transaction_id = ?
                LIMIT 1
                FOR UPDATE
            ");

            $check->execute([$transactionId]);

            if ($check->fetch()) {
                throw new Exception('A reversal request already exists for this transaction.');
            }

            $insert = $pdo->prepare("
                INSERT INTO reversal_requests
                (
                    transaction_id,
                    customer_account_id,
                    reason,
                    request_status
                )
                VALUES (?, ?, ?, 'PENDING')
            ");

            $insert->execute([
                $transactionId,
                $customerAccountId,
                $reason
            ]);

            $requestId = (int)$pdo->lastInsertId();

            $pdo->commit();

            sendResponse(
                true,
                'Reversal request submitted successfully. Waiting for admin approval.',
                [
                    'request_id' => $requestId,
                    'transaction_id' => $transactionId,
                    'request_status' => 'PENDING'
                ]
            );

        } catch (Throwable $e) {

            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }

            error_log('Reversal request error: ' . $e->getMessage());

            sendResponse(false, $e->getMessage(), [], 400);
        }
    }

    /* 3B. ADMIN APPROVE / REJECT */

    if ($action === 'approve' || $action === 'reject') {

        if (!$isAdmin) {
            sendResponse(false, 'Admin access required.', [], 403);
        }

        $requestId = (int)($data['request_id'] ?? 0);
        $adminNote = trim($data['admin_note'] ?? '');
        $adminId = (int)$_SESSION['admin_id'];

        if ($requestId <= 0) {
            sendResponse(false, 'Valid request ID is required.', [], 400);
        }

        if (strlen($adminNote) > 255) {
            sendResponse(false, 'Admin note cannot exceed 255 characters.', [], 400);
        }

        try {

            $pdo->beginTransaction();

            $stmt = $pdo->prepare("
                SELECT *
                FROM reversal_requests
                WHERE id = ?
                FOR UPDATE
            ");

            $stmt->execute([$requestId]);

            $request = $stmt->fetch(PDO::FETCH_ASSOC);

            if (!$request) {
                throw new Exception('Reversal request not found.');
            }

            if ($request['request_status'] !== 'PENDING') {
                throw new Exception('This request has already been reviewed.');
            }

            /* ADMIN REJECT */

            if ($action === 'reject') {

                $stmt = $pdo->prepare("
                    UPDATE reversal_requests
                    SET
                        request_status = 'REJECTED',
                        admin_id = ?,
                        admin_note = ?,
                        reviewed_at = NOW()
                    WHERE id = ?
                      AND request_status = 'PENDING'
                ");

                $stmt->execute([
                    $adminId,
                    $adminNote,
                    $requestId
                ]);

                if ($stmt->rowCount() !== 1) {
                    throw new Exception('Unable to reject this request.');
                }

                $pdo->commit();

                sendResponse(
                    true,
                    'Reversal request rejected successfully.',
                    ['request_status' => 'REJECTED']
                );
            }

            /* ADMIN APPROVE */

            $stmt = $pdo->prepare("
                SELECT *
                FROM transactions
                WHERE transaction_id = ?
                FOR UPDATE
            ");

            $stmt->execute([$request['transaction_id']]);

            $txn = $stmt->fetch(PDO::FETCH_ASSOC);

            if (!$txn || $txn['status'] !== 'SUCCESS') {
                throw new Exception('Original transaction is no longer eligible.');
            }

            if (!in_array(
                $txn['transaction_type'],
                ['DEPOSIT', 'WITHDRAWAL', 'TRANSFER'],
                true
            )) {
                throw new Exception('Invalid original transaction type.');
            }

            if (!reversalCheckLedger($pdo, $txn)) {
                throw new Exception('Original ledger entries are incomplete or inconsistent.');
            }

            $type = $txn['transaction_type'];
            $amount = (float)$txn['amount'];

            $accountsToLock = [];

            if ($type === 'DEPOSIT') {
                $accountsToLock[] = $txn['to_account'] ?: $txn['account_number'];
            }

            if ($type === 'WITHDRAWAL') {
                $accountsToLock[] = $txn['from_account'] ?: $txn['account_number'];
            }

            if ($type === 'TRANSFER') {
                $accountsToLock[] = $txn['from_account'];
                $accountsToLock[] = $txn['to_account'];
            }

            $accountsToLock = array_unique($accountsToLock);
            sort($accountsToLock);

            $lockedAccounts = [];

            foreach ($accountsToLock as $accountNumber) {

                $account = reversalGetAccount(
                    $pdo,
                    $accountNumber,
                    true
                );

                if (!$account || $account['status'] !== 'ACTIVE') {
                    throw new Exception('An account involved in this transaction is unavailable.');
                }

                $lockedAccounts[$accountNumber] = $account;
            }

            /* Create reversal transaction FIRST for ledger FK */

            $reversalId = reversalGenerateId($pdo);

            $fromAccount = null;
            $toAccount = null;
            $accountNumber = null;

            if ($type === 'DEPOSIT') {
                $accountNumber = $txn['to_account'] ?: $txn['account_number'];
            } elseif ($type === 'WITHDRAWAL') {
                $accountNumber = $txn['from_account'] ?: $txn['account_number'];
            } else {
                $fromAccount = $txn['to_account'];
                $toAccount = $txn['from_account'];
            }

            $stmt = $pdo->prepare("
                INSERT INTO transactions
(
    transaction_id,
    transaction_type,
    from_account,
    to_account,
    account_number,
    amount,
    status,
    reverses_transaction_id
)
VALUES (?, 'REVERSAL', ?, ?, ?, ?, 'SUCCESS', ?)
            ");

           $stmt->execute([
    $reversalId,
    $fromAccount,
    $toAccount,
    $accountNumber,
    $amount,
    $txn['transaction_id']
]);
            /* Reverse DEPOSIT */

            if ($type === 'DEPOSIT') {

                $account = $lockedAccounts[$accountNumber];

                $newBalance = (float)$account['balance'] - $amount;

                if ($newBalance < 0) {
                    throw new Exception('Insufficient balance to reverse this deposit.');
                }

                $stmt = $pdo->prepare("
                    UPDATE accounts
                    SET balance = ?
                    WHERE account_number = ?
                ");

                $stmt->execute([$newBalance, $accountNumber]);

                reversalAddLedger(
                    $pdo,
                    $reversalId,
                    $accountNumber,
                    'DEBIT',
                    $amount,
                    $newBalance,
                    'Reversal of deposit ' . $txn['transaction_id']
                );
            }

            /* Reverse WITHDRAWAL */

            if ($type === 'WITHDRAWAL') {

                $account = $lockedAccounts[$accountNumber];

                $newBalance = (float)$account['balance'] + $amount;

                $stmt = $pdo->prepare("
                    UPDATE accounts
                    SET balance = ?
                    WHERE account_number = ?
                ");

                $stmt->execute([$newBalance, $accountNumber]);

                reversalAddLedger(
                    $pdo,
                    $reversalId,
                    $accountNumber,
                    'CREDIT',
                    $amount,
                    $newBalance,
                    'Reversal of withdrawal ' . $txn['transaction_id']
                );
            }

            /* Reverse TRANSFER */

            if ($type === 'TRANSFER') {

                $receiver = $txn['to_account'];
                $sender = $txn['from_account'];

                $receiverBalance =
                    (float)$lockedAccounts[$receiver]['balance'] - $amount;

                if ($receiverBalance < 0) {
                    throw new Exception('Receiver has insufficient funds for transfer reversal.');
                }

                $senderBalance =
                    (float)$lockedAccounts[$sender]['balance'] + $amount;

                $stmt = $pdo->prepare("
                    UPDATE accounts
                    SET balance = ?
                    WHERE account_number = ?
                ");

                $stmt->execute([$receiverBalance, $receiver]);

                $stmt->execute([$senderBalance, $sender]);

                reversalAddLedger(
                    $pdo,
                    $reversalId,
                    $receiver,
                    'DEBIT',
                    $amount,
                    $receiverBalance,
                    'Reversal of transfer ' . $txn['transaction_id']
                );

                reversalAddLedger(
                    $pdo,
                    $reversalId,
                    $sender,
                    'CREDIT',
                    $amount,
                    $senderBalance,
                    'Reversal of transfer ' . $txn['transaction_id']
                );
            }

            /* Update original transaction */

            $stmt = $pdo->prepare("
                UPDATE transactions
                SET status = 'REVERSED'
                WHERE transaction_id = ?
                  AND status = 'SUCCESS'
            ");

            $stmt->execute([$txn['transaction_id']]);

            if ($stmt->rowCount() !== 1) {
                throw new Exception('Unable to update original transaction.');
            }

            /* Approve reversal request */

            $stmt = $pdo->prepare("
                UPDATE reversal_requests
                SET
                    request_status = 'APPROVED',
                    admin_id = ?,
                    admin_note = ?,
                    reviewed_at = NOW()
                WHERE id = ?
                  AND request_status = 'PENDING'
            ");

            $stmt->execute([
                $adminId,
                $adminNote,
                $requestId
            ]);

            if ($stmt->rowCount() !== 1) {
                throw new Exception('Unable to approve reversal request.');
            }

            $pdo->commit();

            sendResponse(
                true,
                'Reversal approved and transaction reversed successfully.',
                [
                    'request_status' => 'APPROVED',
                    'original_transaction_id' => $txn['transaction_id'],
                    'reversal_transaction_id' => $reversalId
                ]
            );

        } catch (Throwable $e) {

            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }

            error_log('Reversal review error: ' . $e->getMessage());

            sendResponse(false, $e->getMessage(), [], 400);
        }
    }

    sendResponse(
        false,
        'Invalid action. Received: ' . ($action ?: 'EMPTY'),
        ['received_action' => $action],
        400
    );
}


   //4. INVALID METHOD

sendResponse(false, 'Method not allowed.', [], 405);
