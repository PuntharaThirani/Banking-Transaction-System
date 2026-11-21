<?php

require_once "../config/response.php";
require_once "../config/auth.php";
require_once "../config/db.php";

// ==================================
// 1. AUTHENTICATION
// ==================================

requireMethod("POST");
requireAdmin();


// ==================================
// 2. GET FORM DATA
// ==================================

$data = getJsonInput();

$name = trim($data["customer_name"] ?? "");
$accountNumber = trim($data["account_number"] ?? "");
$email = trim($data["email"] ?? "");
$phone = trim($data["phone"] ?? "");
$nic = strtoupper(trim($data["nic"] ?? ""));
$address = trim($data["address"] ?? "");
$accountType = trim($data["account_type"] ?? "");
$openingDate = trim($data["opening_date"] ?? "");
$initialDeposit = trim((string)($data["initial_deposit"] ?? ""));
$loginEmail = strtolower(trim($data["login_email"] ?? ""));
$loginPassword = (string)($data["login_password"] ?? "");


// ==================================
// 3. VALIDATE CUSTOMER NAME
// ==================================

if ($name === "") {
    sendResponse(false, "Please enter customer name.", [], 400);
}

$nameLength = mb_strlen($name);

if ($nameLength < 3 || $nameLength > 100) {
    sendResponse(false, "Customer name must be 3-100 characters.", [], 400);
}

if (!preg_match("/^[\p{L}\s.'-]+$/u", $name)) {
    sendResponse(false, "Please enter a valid customer name.", [], 400);
}


// ==================================
// 4. VALIDATE ACCOUNT NUMBER
// (empty = system generates one)
// ==================================

if ($accountNumber !== "" && !preg_match("/^\d{4,16}$/", $accountNumber)) {
    sendResponse(false, "Account number must contain 4-16 digits.", [], 400);
}


// ==================================
// 5. VALIDATE EMAIL
// ==================================

if ($email === "") {
    sendResponse(false, "Please enter email address.", [], 400);
}

if (strlen($email) > 150 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    sendResponse(false, "Please enter a valid email address.", [], 400);
}


// ==================================
// 6. VALIDATE PHONE (required)
// ==================================

if ($phone === "") {
    sendResponse(false, "Please enter phone number.", [], 400);
}

if (!preg_match("/^[0-9+\-\s()]{7,15}$/", $phone)) {
    sendResponse(false, "Please enter a valid phone number.", [], 400);
}


// ==================================
// 7. VALIDATE NIC (required)
// ==================================

if ($nic === "") {
    sendResponse(false, "Please enter NIC number.", [], 400);
}

if (!preg_match("/^(?:[0-9]{9}[VX]|[0-9]{12})$/", $nic)) {
    sendResponse(false, "Please enter a valid NIC number.", [], 400);
}


// ==================================
// 7B. VALIDATE ADDRESS (required)
// ==================================

if ($address === "") {
    sendResponse(false, "Please enter residential address.", [], 400);
}

if (mb_strlen($address) > 300) {
    sendResponse(false, "Address is too long (maximum 300 characters).", [], 400);
}


// ==================================
// 8. VALIDATE ACCOUNT TYPE
// ==================================

if (!in_array($accountType, ["Savings", "Current"], true)) {
    sendResponse(false, "Please select a valid account type.", [], 400);
}


// ==================================
// 9. VALIDATE OPENING DATE
// ==================================

$date = DateTime::createFromFormat("!Y-m-d", $openingDate);

if (!$date || $date->format("Y-m-d") !== $openingDate) {
    sendResponse(false, "Please enter a valid opening date.", [], 400);
}

if ($openingDate > date("Y-m-d")) {
    sendResponse(false, "Opening date cannot be in the future.", [], 400);
}


// ==================================
// 10. VALIDATE INITIAL DEPOSIT
// ==================================

if (
    $initialDeposit === "" ||
    !preg_match("/^\d+(\.\d{1,2})?$/", $initialDeposit)
) {
    sendResponse(false, "Please enter a valid initial deposit.", [], 400);
}

$depositValue = (float)$initialDeposit;

if ($depositValue < 0) {
    sendResponse(false, "Initial deposit cannot be negative.", [], 400);
}

if ($depositValue > 9999999999.99) {
    sendResponse(false, "Initial deposit is too large.", [], 400);
}

$balance = number_format($depositValue, 2, ".", "");


// ==================================
// 10B. VALIDATE CUSTOMER LOGIN
// ==================================

if ($loginEmail === "") {
    $loginEmail = $email; // defaults to the account's own email
}

if (strlen($loginEmail) > 150 || !filter_var($loginEmail, FILTER_VALIDATE_EMAIL)) {
    sendResponse(false, "Please enter a valid customer login email.", [], 400);
}

if (strlen($loginPassword) < 8 || strlen($loginPassword) > 72) {
    sendResponse(false, "Customer login password must be 8-72 characters.", [], 400);
}

if (
    !preg_match("/[A-Z]/", $loginPassword) ||
    !preg_match("/[a-z]/", $loginPassword) ||
    !preg_match("/[0-9]/", $loginPassword)
) {
    sendResponse(
        false,
        "Login password must include an uppercase letter, a lowercase letter and a digit.",
        [],
        400
    );
}

$loginPasswordHash = password_hash($loginPassword, PASSWORD_DEFAULT);


// ==================================
// 11. DATABASE OPERATIONS
// ==================================

try {

    $pdo->beginTransaction();

    // Duplicate NIC with the same account type

    $nicCheck = $pdo->prepare(
        "SELECT id FROM accounts WHERE nic = ? AND account_type = ?"
    );

    $nicCheck->execute([$nic, $accountType]);

    if ($nicCheck->fetch()) {

        $pdo->rollBack();

        sendResponse(
            false,
            "This customer already has a $accountType account.",
            [],
            409
        );
    }


    // Login email must be unique across all customer logins

    $loginEmailCheck = $pdo->prepare(
        "SELECT id FROM customer_users WHERE email = ?"
    );

    $loginEmailCheck->execute([$loginEmail]);

    if ($loginEmailCheck->fetch()) {

        $pdo->rollBack();

        sendResponse(
            false,
            "This email is already used for another customer login.",
            [],
            409
        );
    }


    // Account number: generate if not supplied, otherwise check duplicate

    $check = $pdo->prepare(
        "SELECT id FROM accounts WHERE account_number = ?"
    );

    if ($accountNumber === "") {

        $generated = false;

        for ($i = 0; $i < 10; $i++) {

            $candidate = (string)random_int(1, 9);

            for ($j = 0; $j < 9; $j++) {
                $candidate .= (string)random_int(0, 9);
            }

            $check->execute([$candidate]);

            if (!$check->fetch()) {
                $accountNumber = $candidate;
                $generated = true;
                break;
            }
        }

        if (!$generated) {

            $pdo->rollBack();

            sendResponse(
                false,
                "Unable to generate account number. Please try again.",
                [],
                500
            );
        }

    } else {

        $check->execute([$accountNumber]);

        if ($check->fetch()) {

            $pdo->rollBack();

            sendResponse(false, "Account number already exists.", [], 409);
        }
    }


    // ==================================
    // 12. CREATE BANK ACCOUNT
    // ==================================

    $stmt = $pdo->prepare(
        "INSERT INTO accounts
        (
            account_number,
            customer_name,
            email,
            phone,
            nic,
            address,
            account_type,
            opening_date,
            balance
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    );

    $stmt->execute([
        $accountNumber,
        $name,
        $email,
        $phone,
        $nic,
        $address,
        $accountType,
        $openingDate,
        $balance
    ]);

    $accountId = (int)$pdo->lastInsertId();


    // ==================================
    // 12B. CREATE CUSTOMER LOGIN
    // ==================================

    $loginStmt = $pdo->prepare(
        "INSERT INTO customer_users
            (account_id, email, password_hash, must_change_password, is_active)
         VALUES (?, ?, ?, 1, 1)"
    );

    $loginStmt->execute([
        $accountId,
        $loginEmail,
        $loginPasswordHash
    ]);


    // ==================================
    // 13. RECORD INITIAL DEPOSIT
    // ==================================

    if ($depositValue > 0) {

        $transactionId = "TXN" . strtoupper(bin2hex(random_bytes(8)));

        $transactionStmt = $pdo->prepare(
            "INSERT INTO transactions
            (
                transaction_id,
                transaction_type,
                to_account,
                amount,
                status
            )
            VALUES (?, 'DEPOSIT', ?, ?, 'SUCCESS')"
        );

        $transactionStmt->execute([
            $transactionId,
            $accountNumber,
            $balance
        ]);

        // Ledger entry (used by account statements)

        $ledgerStmt = $pdo->prepare(
            "INSERT INTO ledger_entries
            (
                transaction_id,
                account_number,
                entry_type,
                amount,
                balance_after,
                description
            )
            VALUES (?, ?, 'CREDIT', ?, ?, 'Initial deposit')"
        );

        $ledgerStmt->execute([
            $transactionId,
            $accountNumber,
            $balance,
            $balance
        ]);
    }


    // ==================================
    // 14. COMMIT
    // ==================================

    $pdo->commit();

    sendResponse(true, "Bank account created successfully.", [
        "account" => [
            "id" => $accountId,
            "account_number" => $accountNumber,
            "customer_name" => $name,
            "email" => $email,
            "phone" => $phone,
            "nic" => $nic,
            "address" => $address,
            "account_type" => $accountType,
            "opening_date" => $openingDate,
            "balance" => $balance,
            "login_email" => $loginEmail
        ]
    ]);


} catch (PDOException $e) {

    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }

    error_log($e->getMessage());

    if ($e->getCode() === "23000") {
        sendResponse(
            false,
            "Duplicate account number or transaction record.",
            [],
            409
        );
    }

    sendResponse(false, "Unable to create bank account.", [], 500);


} catch (Throwable $e) {

    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }

    error_log($e->getMessage());

    sendResponse(false, "An unexpected error occurred.", [], 500);

}