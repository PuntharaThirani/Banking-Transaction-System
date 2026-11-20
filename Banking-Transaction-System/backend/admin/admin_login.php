<?php
require_once __DIR__ . "/../config/response.php";
require_once __DIR__ . "/../config/auth.php";
require_once __DIR__ . "/../config/db.php";

requireMethod("POST");

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

// Used so the response time is the same whether or not the email exists
const DUMMY_HASH = '$2y$10$D0I.nVr1YdDRy54eV9O14eIpiIQGKIg9Db309x8gpUQ.py2DbBXnm';

$input    = getJsonInput();
$email    = strtolower(trim($input["email"] ?? ""));
$password = $input["password"] ?? "";

if ($email === "" || !is_string($password) || $password === "" || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    sendResponse(false, "Please enter a valid email and password.", [], 400);
}

$stmt = $pdo->prepare(
    "SELECT id, full_name, email, password_hash, failed_attempts, locked_until,
            (locked_until IS NOT NULL AND locked_until > NOW()) AS is_locked
     FROM admins
     WHERE email = ?
     LIMIT 1"
);
$stmt->execute([$email]);
$admin = $stmt->fetch();

if ($admin && $admin["is_locked"]) {
    sendResponse(
        false,
        "Too many failed attempts. Please try again in " . LOCK_MINUTES . " minutes.",
        ["code" => "ACCOUNT_LOCKED"],
        423
    );
}

if ($admin && $admin["locked_until"] !== null && !$admin["is_locked"]) {

    $unlockStmt = $pdo->prepare(
        "UPDATE admins
         SET failed_attempts = 0,
             locked_until = NULL
         WHERE id = ?"
    );
    $unlockStmt->execute([$admin["id"]]);

    $admin["failed_attempts"] = 0;
}

$passwordOk = password_verify($password, $admin ? $admin["password_hash"] : DUMMY_HASH);

if (!$admin || !$passwordOk) {

    if ($admin) {
        $attempts = (int)$admin["failed_attempts"] + 1;

        if ($attempts >= MAX_FAILED_ATTEMPTS) {
            $lockStmt = $pdo->prepare(
                "UPDATE admins
                 SET failed_attempts = 0, locked_until = DATE_ADD(NOW(), INTERVAL " . LOCK_MINUTES . " MINUTE)
                 WHERE id = ?"
            );
            $lockStmt->execute([$admin["id"]]);
        } else {
            $attemptStmt = $pdo->prepare("UPDATE admins SET failed_attempts = ? WHERE id = ?");
            $attemptStmt->execute([$attempts, $admin["id"]]);
        }
    }

    // Same message for "wrong email" and "wrong password"
    sendResponse(false, "Invalid email or password.", [], 401);
}

// Success

startSecureSession();
session_regenerate_id(true);

$_SESSION["admin_id"]      = (int)$admin["id"];
$_SESSION["admin_name"]    = $admin["full_name"];
$_SESSION["admin_email"]   = $admin["email"];
$_SESSION["last_activity"] = time();

$resetStmt = $pdo->prepare(
    "UPDATE admins
     SET failed_attempts = 0,
         locked_until = NULL,
         last_login = NOW()
     WHERE id = ?"
);
$resetStmt->execute([$admin["id"]]);

sendResponse(true, "Login successful.", [
    "admin" => ["name" => $admin["full_name"], "email" => $admin["email"]]
]);