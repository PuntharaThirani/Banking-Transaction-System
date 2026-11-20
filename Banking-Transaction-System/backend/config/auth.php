<?php

// SECURE SESSION CONFIGURATION

function startSecureSession()
{
    if (session_status() === PHP_SESSION_NONE) {

        ini_set("session.use_only_cookies", "1");
        ini_set("session.use_strict_mode", "1");

        session_set_cookie_params([
            "lifetime" => 0,
            "path" => "/",
            "secure" => !empty($_SERVER["HTTPS"]) && $_SERVER["HTTPS"] !== "off",
            "httponly" => true,
            "samesite" => "Lax"
        ]);

        session_start();
    }
}


// REQUEST METHOD VALIDATION

function requireMethod($method)
{
    if ($_SERVER["REQUEST_METHOD"] !== strtoupper($method)) {

        sendResponse(
            false,
            "Invalid request method.",
            [],
            405
        );

        exit;
    }
}


// ADMIN AUTHENTICATION

function requireAdmin()
{
    startSecureSession();

    // Check admin login
    if (
        !isset($_SESSION["admin_id"]) ||
        !isset($_SESSION["admin_email"])
    ) {

        sendResponse(
            false,
            "Unauthorized access. Please login first.",
            ["code" => "UNAUTHORIZED"],
            401
        );

        exit;
    }

    // Check session activity
    $inactiveLimit = 15 * 60; // 15 minutes

    if (
        !isset($_SESSION["last_activity"]) ||
        (time() - $_SESSION["last_activity"]) > $inactiveLimit
    ) {

        $_SESSION = [];

        if (ini_get("session.use_cookies")) {

            $params = session_get_cookie_params();

            setcookie(
                session_name(),
                "",
                time() - 42000,
                $params["path"],
                $params["domain"],
                $params["secure"],
                $params["httponly"]
            );
        }

        session_destroy();

        sendResponse(
            false,
            "Session expired. Please login again.",
            ["code" => "SESSION_EXPIRED"],
            401
        );

        exit;
    }

    // Update activity time
    $_SESSION["last_activity"] = time();
}


function requireCustomer()
{
    startSecureSession();

    if (
        !isset($_SESSION["customer_user_id"]) ||
        !isset($_SESSION["customer_account_id"])
    ) {
        sendResponse(
            false,
            "Unauthorized access. Please login first.",
            ["code" => "UNAUTHORIZED"],
            401
        );
    }

    $inactiveLimit = 15 * 60;

    if (
        !isset($_SESSION["last_activity"]) ||
        (time() - $_SESSION["last_activity"]) > $inactiveLimit
    ) {
        $_SESSION = [];

        if (ini_get("session.use_cookies")) {
            $params = session_get_cookie_params();

            setcookie(
                session_name(),
                "",
                time() - 42000,
                $params["path"],
                $params["domain"],
                $params["secure"],
                $params["httponly"]
            );
        }

        session_destroy();

        sendResponse(
            false,
            "Session expired. Please login again.",
            ["code" => "SESSION_EXPIRED"],
            401
        );
    }

    $_SESSION["last_activity"] = time();
}
