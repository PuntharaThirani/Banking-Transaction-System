
// =====================================
// BANKING SYSTEM - SHARED STORAGE
// Used by BOTH members
// =====================================

export const STORAGE_KEY = "bankingSystemData";

// Initial demo accounts
const initialData = {
    accounts: [
        {
            accountNumber: "1001",
            customerName: "Customer A",
            balance: 50000,
            createdAt: new Date().toISOString()
        },
        {
            accountNumber: "1002",
            customerName: "Customer B",
            balance: 20000,
            createdAt: new Date().toISOString()
        }
    ],

    transactions: []
};


// Get all banking data
export function getBankData() {

    const savedData = localStorage.getItem(STORAGE_KEY);

    if (!savedData) {
        saveBankData(initialData);
        return initialData;
    }

    const data = JSON.parse(savedData);

    if (
        !Array.isArray(data.accounts) ||
        !Array.isArray(data.transactions)
    ) {
        throw new Error("Invalid banking data structure");
    }

    return data;
}


// Save all banking data
export function saveBankData(data) {

    localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(data)
    );
}


// Update data safely within one operation
export function updateBankData(callback) {

    const data = getBankData();

    const result = callback(data);

    saveBankData(data);

    return result;
}


// Find account using account number
export function findAccount(accountNumber) {

    const data = getBankData();

    return data.accounts.find(
        account =>
            account.accountNumber === String(accountNumber)
    );
}


// Generate unique transaction ID
export function generateTransactionId() {

    return "TXN-" +
        Date.now() +
        "-" +
        Math.random().toString(36).substring(2, 7);
}
