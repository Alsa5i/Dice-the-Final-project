const sqlite3 = require("sqlite3").verbose();

const db = new sqlite3.Database("./csrms.db");

db.run(`
    CREATE TABLE IF NOT EXISTS categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT,
        description TEXT,
        status TEXT
    )
`);




// Create products table with barcode column
db.run(`
    CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category_id INTEGER,
        name TEXT,
        cost_price REAL,
        selling_price REAL,
        quantity INTEGER,
        reorder_level INTEGER,
        status TEXT
    )
`);
db.run(`
    ALTER TABLE products ADD COLUMN barcode TEXT
`, (err) => {
    if (err) {
        // Ignore error if barcode column already exists
    }
});





db.run(`
    CREATE TABLE IF NOT EXISTS procurements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER,
        supplier_name TEXT,
        quantity_received INTEGER,
        cost_price REAL,
        date_received TEXT
    )
`);



db.run(`
    CREATE TABLE IF NOT EXISTS sales (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER,
        product_name TEXT,
        quantity_sold INTEGER,
        unit_price REAL,
        total_amount REAL,
        date TEXT
    )
`);





db.run(`
    CREATE TABLE IF NOT EXISTS cashier_balancing (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        cashier_name TEXT,
        total_sales REAL,
        cash_collected REAL,
        variance REAL,
        date TEXT
    )
`);





db.run(`
    CREATE TABLE IF NOT EXISTS inventory_adjustments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER,
        product_name TEXT,
        adjustment_quantity INTEGER,
        reason TEXT,
        date TEXT
    )
`);







db.run(`
    CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action TEXT,
        details TEXT,
        user_role TEXT,
        date TEXT
    )
`);


db.run(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE,
        password TEXT,
        role TEXT
    )
`);

db.run(`
    INSERT OR IGNORE INTO users (username, password, role)
    VALUES 
    ('manager', '1234', 'manager'),
    ('agent', '1234', 'agent'),
    ('director', '1234', 'director')
`);


db.run(`
    ALTER TABLE procurements ADD COLUMN branch TEXT
`, (err) => {
    if (err) {
        // Ignore if column already exists
    }
});




module.exports = db;