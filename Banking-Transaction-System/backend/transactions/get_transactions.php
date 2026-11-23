<?php

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../config/response.php';
require_once __DIR__ . '/../config/auth.php';

requireMethod('GET');
startSecureSession();

// Check if user is either Admin or Customer
$isAdmin = isset($_SESSION['admin_id']);
$isCustomer = isset($_SESSION['customer_account_id']);

if (!$isAdmin && !$isCustomer) {
    sendResponse(false, 'Unauthorized. Please login first.', ['code' => 'UNAUTHORIZED'], 401);
}

try {
    $filters = [];
    $params = [];

    // If customer, restrict strictly to their own account number
    if ($isCustomer && !$isAdmin) {
        $accId = (int) $_SESSION['customer_account_id'];
        $stmtAcc = $pdo->prepare("SELECT account_number FROM accounts WHERE id = ? LIMIT 1");
        $stmtAcc->execute([$accId]);
        $customerAccNo = $stmtAcc->fetchColumn();

        if (!$customerAccNo) {
            sendResponse(false, 'Customer account not found.', ['code' => 'ACCOUNT_NOT_FOUND'], 404);
        }

        $filters[] = "(t.from_account = :cust_acc
    OR t.to_account = :cust_acc
    OR t.account_number = :cust_acc
)";
        $params[':cust_acc'] = $customerAccNo;
    } elseif ($isAdmin && !empty($_GET['account_number'])) {
        $accNo = trim((string) $_GET['account_number']);
        $filters[] = "(
    t.from_account = :acc_no
    OR t.to_account = :acc_no
    OR t.account_number = :acc_no
)";
        $params[':acc_no'] = $accNo;
    }

    // Filter by transaction_id
    if (!empty($_GET['transaction_id'])) {
        $txnId = trim((string) $_GET['transaction_id']);
        $filters[] = "t.transaction_id LIKE :txn_id";
        $params[':txn_id'] = '%' . $txnId . '%';
    }

    // Filter by type
    if (!empty($_GET['type']) && in_array(strtoupper($_GET['type']), ['DEPOSIT', 'WITHDRAWAL', 'TRANSFER', 'REVERSAL'])) {
        $filters[] = "t.transaction_type = :txn_type";
        $params[':txn_type'] = strtoupper($_GET['type']);
    }

    // Filter by status
    if (!empty($_GET['status']) && in_array(strtoupper($_GET['status']), ['SUCCESS', 'FAILED', 'ROLLED_BACK', 'REVERSED'])) {
        $filters[] = "t.status = :txn_status";
        $params[':txn_status'] = strtoupper($_GET['status']);
    }

    // Filter by date range
    if (!empty($_GET['from_date'])) {
        $filters[] = "t.created_at >= :from_date";
        $params[':from_date'] = trim($_GET['from_date']) . ' 00:00:00';
    }
    if (!empty($_GET['to_date'])) {
        $filters[] = "t.created_at <= :to_date";
        $params[':to_date'] = trim($_GET['to_date']) . ' 23:59:59';
    }

    $whereClause = !empty($filters) ? 'WHERE ' . implode(' AND ', $filters) : '';

    // Total count for pagination
    $countSql = "SELECT COUNT(*) FROM transactions t {$whereClause}";
    $countStmt = $pdo->prepare($countSql);
    $countStmt->execute($params);
    $totalCount = (int) $countStmt->fetchColumn();

    // Pagination
    $limit = isset($_GET['limit']) ? max(1, min(100, (int) $_GET['limit'])) : 50;
    $page = isset($_GET['page']) ? max(1, (int) $_GET['page']) : 1;
    $offset = ($page - 1) * $limit;

    // Fetch transactions
    $ledgerAccParam = $isCustomer && isset($customerAccNo) ? $customerAccNo : (!empty($params[':acc_no']) ? $params[':acc_no'] : null);

    $sql = "
        SELECT
            t.id,
            t.transaction_id,
            t.transaction_type,
            t.from_account,
            t.to_account,
            t.amount,
            t.status,
            t.failure_reason,
            t.reverses_transaction_id,
            t.created_at,
            l.entry_type,
            l.balance_after,
            l.description AS ledger_description
        FROM transactions t
        LEFT JOIN ledger_entries l
            ON l.transaction_id = t.transaction_id
            " . ($ledgerAccParam ? "AND l.account_number = :ledger_acc" : "") . "
        {$whereClause}
        ORDER BY t.created_at DESC, t.id DESC
        LIMIT {$limit} OFFSET {$offset}
    ";

    $stmt = $pdo->prepare($sql);
    if ($ledgerAccParam) {
        $params[':ledger_acc'] = $ledgerAccParam;
    }

    $stmt->execute($params);
    $transactions = $stmt->fetchAll(PDO::FETCH_ASSOC);

    sendResponse(true, 'Transactions retrieved successfully.', [
        'transactions' => $transactions,
        'pagination'   => [
            'total' => $totalCount,
            'page'  => $page,
            'limit' => $limit,
            'pages' => ceil($totalCount / $limit)
        ]
    ]);
} catch (Throwable $e) {
    error_log("Get Transactions Error: " . $e->getMessage());
    sendResponse(false, 'Unable to retrieve transactions.', ['error' => $e->getMessage()], 500);
}
