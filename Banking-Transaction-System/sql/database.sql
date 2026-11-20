-- Banking Transaction Error Management System
-- Database: MySQL 8.0.16+ / MariaDB 10.2.1+ (CHECK constraints are enforced)

CREATE DATABASE IF NOT EXISTS banking_transaction_system
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE banking_transaction_system;


-- Admins (login, lockout after repeated failures)

CREATE TABLE IF NOT EXISTS admins (
    id INT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    failed_attempts INT NOT NULL DEFAULT 0,
    locked_until DATETIME NULL,
    last_login DATETIME NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;


-- Accounts (fields match the Create Account form)

CREATE TABLE IF NOT EXISTS accounts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    account_number VARCHAR(16) NOT NULL UNIQUE,
    customer_name VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL,
    phone VARCHAR(15) NOT NULL,
    nic VARCHAR(12) NOT NULL,
    address VARCHAR(300) NOT NULL,
    account_type ENUM('Savings', 'Current') NOT NULL,
    opening_date DATE NOT NULL,
    balance DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    status ENUM('ACTIVE', 'INACTIVE', 'CLOSED') NOT NULL DEFAULT 'ACTIVE',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_accounts_nic (nic),
    CONSTRAINT chk_balance_not_negative CHECK (balance >= 0)
) ENGINE=InnoDB;


-- Transactions
-- transaction_id is UNIQUE, so the same ID can never be applied twice.
-- from_account / to_account: a deposit has only to_account,
-- a withdrawal has only from_account, a transfer has both.

CREATE TABLE IF NOT EXISTS transactions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    transaction_id VARCHAR(50) NOT NULL UNIQUE,
    transaction_type ENUM('DEPOSIT', 'WITHDRAWAL', 'TRANSFER', 'REVERSAL') NOT NULL,
    from_account VARCHAR(16) NULL,
    to_account VARCHAR(16) NULL,
    amount DECIMAL(12,2) NOT NULL,
    status ENUM('SUCCESS', 'FAILED', 'ROLLED_BACK', 'REVERSED') NOT NULL DEFAULT 'SUCCESS',
    failure_reason VARCHAR(255) NULL,
    reverses_transaction_id VARCHAR(50) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_amount_positive CHECK (amount > 0),

    CONSTRAINT fk_txn_from FOREIGN KEY (from_account)
        REFERENCES accounts(account_number)
        ON UPDATE CASCADE ON DELETE RESTRICT,

    CONSTRAINT fk_txn_to FOREIGN KEY (to_account)
        REFERENCES accounts(account_number)
        ON UPDATE CASCADE ON DELETE RESTRICT,

    CONSTRAINT fk_txn_reverses FOREIGN KEY (reverses_transaction_id)
        REFERENCES transactions(transaction_id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;


-- Ledger entries (one row per balance change; used for statements)
-- A transfer creates two rows: a DEBIT and a CREDIT.

CREATE TABLE IF NOT EXISTS ledger_entries (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    transaction_id VARCHAR(50) NOT NULL,
    account_number VARCHAR(16) NOT NULL,
    entry_type ENUM('DEBIT', 'CREDIT') NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    balance_after DECIMAL(12,2) NOT NULL,
    description VARCHAR(255) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_ledger_account_date (account_number, created_at),
    CONSTRAINT chk_ledger_amount_positive CHECK (amount > 0),

    CONSTRAINT fk_ledger_txn FOREIGN KEY (transaction_id)
        REFERENCES transactions(transaction_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,

    CONSTRAINT fk_ledger_account FOREIGN KEY (account_number)
        REFERENCES accounts(account_number)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;


-- Error log (feeds the Error Center / Rollback Monitor / Idempotency Registry)
-- No foreign keys on purpose: it must also record attempts that used an
-- invalid account number or a duplicate transaction ID.

CREATE TABLE IF NOT EXISTS error_logs (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    transaction_id VARCHAR(50) NULL,
    error_code VARCHAR(50) NOT NULL,
    message VARCHAR(255) NOT NULL,
    from_account VARCHAR(16) NULL,
    to_account VARCHAR(16) NULL,
    amount DECIMAL(12,2) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_error_code (error_code),
    INDEX idx_error_date (created_at)
) ENGINE=InnoDB;


-- Default administrator (change the password before real use)

INSERT IGNORE INTO admins (full_name, email, password_hash)
VALUES (
    'System Administrator',
    'admin@bank.com',
    '$2y$10$D0I.nVr1YdDRy54eV9O14eIpiIQGKIg9Db309x8gpUQ.py2DbBXnm'
);

-- Customer Login Accounts

CREATE TABLE IF NOT EXISTS customer_users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    account_id INT NOT NULL UNIQUE,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    must_change_password TINYINT(1) NOT NULL DEFAULT 1,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_customer_user_account
        FOREIGN KEY (account_id)
        REFERENCES accounts(id)
        ON DELETE RESTRICT
) ENGINE=InnoDB;