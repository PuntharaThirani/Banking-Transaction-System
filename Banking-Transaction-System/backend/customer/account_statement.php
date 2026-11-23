<?php

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../config/response.php';
require_once __DIR__ . '/../config/auth.php';

requireMethod('GET');
startSecureSession();

$isAdmin = isset($_SESSION['admin_id']);
$isCustomer = isset($_SESSION['customer_account_id']);

if (!$isAdmin && !$isCustomer) {
    sendResponse(false, 'Unauthorized. Please login first.', ['code' => 'UNAUTHORIZED'], 401);
}

try {
    // 1. Identify target account
    $targetAccountNo = '';

    if ($isCustomer && !$isAdmin) {
        $accId = (int) $_SESSION['customer_account_id'];
        $stmtAcc = $pdo->prepare("SELECT id, account_number, customer_name, email, account_type, balance, opening_date FROM accounts WHERE id = ? LIMIT 1");
        $stmtAcc->execute([$accId]);
        $customer = $stmtAcc->fetch(PDO::FETCH_ASSOC);

        if (!$customer) {
            sendResponse(false, 'Customer account not found.', ['code' => 'ERR_ACCOUNT_NOT_FOUND'], 404);
        }
        $targetAccountNo = $customer['account_number'];
    } elseif ($isAdmin) {
        $targetAccountNo = isset($_GET['account_number']) ? trim((string) $_GET['account_number']) : '';
        if ($targetAccountNo === '') {
            sendResponse(false, 'Account number is required for statement generation.', ['code' => 'ERR_INVALID_ACCOUNT'], 400);
        }

        $stmtAcc = $pdo->prepare("SELECT id, account_number, customer_name, email, account_type, balance, opening_date FROM accounts WHERE account_number = ? LIMIT 1");
        $stmtAcc->execute([$targetAccountNo]);
        $customer = $stmtAcc->fetch(PDO::FETCH_ASSOC);

        if (!$customer) {
            sendResponse(false, "Account '{$targetAccountNo}' not found.", ['code' => 'ERR_ACCOUNT_NOT_FOUND'], 404);
        }
    }

    // 2. Determine Date Range
    $defaultFrom = date('Y-m-01'); // 1st of current month
    $defaultTo   = date('Y-m-d');  // today

    $fromDateStr = !empty($_GET['from_date']) ? trim((string) $_GET['from_date']) : $defaultFrom;
    $toDateStr   = !empty($_GET['to_date']) ? trim((string) $_GET['to_date']) : $defaultTo;

    // Validate date format YYYY-MM-DD
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $fromDateStr) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $toDateStr)) {
        sendResponse(false, 'Invalid date format. Expected YYYY-MM-DD.', ['code' => 'ERR_INVALID_DATE'], 400);
    }

    if ($fromDateStr > $toDateStr) {
        $temp = $fromDateStr;
        $fromDateStr = $toDateStr;
        $toDateStr = $temp;
    }

    $fromStart = $fromDateStr . ' 00:00:00';
    $toEnd     = $toDateStr . ' 23:59:59';

    // 3. Calculate Opening Balance
    // Find the latest ledger entry strictly before the start of this period
    $openStmt = $pdo->prepare("
        SELECT balance_after
        FROM ledger_entries
        WHERE account_number = :acc
          AND created_at < :from_date
        ORDER BY created_at DESC, id DESC
        LIMIT 1
    ");
    $openStmt->execute([
        ':acc'       => $targetAccountNo,
        ':from_date' => $fromStart
    ]);
    $prevBalance = $openStmt->fetchColumn();

    $openingBalance = 0.00;

    if ($prevBalance !== false && $prevBalance !== null) {
        $openingBalance = (float) $prevBalance;
    } else {
        // If no prior ledger entries exist, check if there are entries in this period
        $firstEntryStmt = $pdo->prepare("
            SELECT entry_type, amount, balance_after
            FROM ledger_entries
            WHERE account_number = :acc
              AND created_at >= :from_date
              AND created_at <= :to_date
            ORDER BY created_at ASC, id ASC
            LIMIT 1
        ");
        $firstEntryStmt->execute([
            ':acc'       => $targetAccountNo,
            ':from_date' => $fromStart,
            ':to_date'   => $toEnd
        ]);
        $firstEntry = $firstEntryStmt->fetch(PDO::FETCH_ASSOC);

        if ($firstEntry) {
            $amt = (float) $firstEntry['amount'];
            $balAfter = (float) $firstEntry['balance_after'];
            // Back-calculate the balance prior to the first entry
            $openingBalance = ($firstEntry['entry_type'] === 'CREDIT')
                ? ($balAfter - $amt)
                : ($balAfter + $amt);
            if ($openingBalance < 0) {
                $openingBalance = 0.00;
            }
        } else {
            // No transactions before or during period; opening balance is current balance
            $openingBalance = (float) $customer['balance'];
        }
    }

    // 4. Retrieve Ledger Entries for the Statement Period
    $ledgerStmt = $pdo->prepare("
        SELECT
            l.id,
            l.transaction_id,
            l.entry_type,
            l.amount,
            l.balance_after,
            l.description,
            l.created_at,
            t.transaction_type,
            t.from_account,
            t.to_account,
            t.status
        FROM ledger_entries l
        LEFT JOIN transactions t ON t.transaction_id = l.transaction_id
        WHERE l.account_number = :acc
          AND l.created_at >= :from_date
          AND l.created_at <= :to_date
        ORDER BY l.created_at ASC, l.id ASC
    ");
    $ledgerStmt->execute([
        ':acc'       => $targetAccountNo,
        ':from_date' => $fromStart,
        ':to_date'   => $toEnd
    ]);
    $entries = $ledgerStmt->fetchAll(PDO::FETCH_ASSOC);

    // 5. Compute Totals & Closing Balance
    $totalCredits = 0.00;
    $totalDebits  = 0.00;

    foreach ($entries as $row) {
        $amt = (float) $row['amount'];
        if ($row['entry_type'] === 'CREDIT') {
            $totalCredits += $amt;
        } elseif ($row['entry_type'] === 'DEBIT') {
            $totalDebits += $amt;
        }
    }

    $netChange = $totalCredits - $totalDebits;
    $closingBalance = $openingBalance + $netChange;

    // Safety check against latest entry balance_after if present
    if (!empty($entries)) {
        $lastEntry = end($entries);
        $closingBalance = (float) $lastEntry['balance_after'];
    }

    // 6. Return Structured Response
    sendResponse(true, 'Account statement generated successfully.', [
        'customer' => [
            'customer_name'   => $customer['customer_name'],
            'account_number'  => $customer['account_number'],
            'account_type'    => $customer['account_type'],
            'email'           => $customer['email'],
            'opening_date'    => $customer['opening_date'],
            'current_balance' => (float) $customer['balance']
        ],
        'statement' => [
            'from_date'       => $fromDateStr,
            'to_date'         => $toDateStr,
            'generated_at'    => date('Y-m-d H:i:s'),
            'opening_balance' => $openingBalance,
            'total_credits'   => $totalCredits,
            'total_debits'    => $totalDebits,
            'net_change'      => $netChange,
            'closing_balance' => $closingBalance,
            'total_entries'   => count($entries),
            'entries'         => $entries
        ]
    ]);

} catch (Throwable $e) {
    error_log("Statement generation error: " . $e->getMessage());
    sendResponse(false, 'Unable to generate statement.', ['error' => $e->getMessage()], 500);
}
