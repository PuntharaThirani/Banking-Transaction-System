-- Run this once to add customer login support.
-- Also add this block into your main database.sql file so a fresh
-- import creates it automatically.

USE banking_transaction_system;

CREATE TABLE IF NOT EXISTS customer_users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    account_id INT NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    must_change_password TINYINT(1) NOT NULL DEFAULT 1,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    failed_attempts INT NOT NULL DEFAULT 0,
    locked_until DATETIME NULL,
    last_login DATETIME NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_customer_user_account FOREIGN KEY (account_id)
        REFERENCES accounts(id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;