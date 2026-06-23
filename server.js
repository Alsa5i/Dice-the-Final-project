const express = require("express");

const session = require("express-session");
const db = require("./database");
const bcrypt = require("bcrypt");
const PDFDocument = require("pdfkit");

const app = express();
let categories = [];
let products = [];
let sales = [];


app.use(express.static("public"));

app.set("view engine", "ejs");

// This lets Express read form data
app.use(express.urlencoded({ extended: true }));
app.use(session({
    secret: "csrms-secret-key",
    resave: false,
    saveUninitialized: false,
    cookie: {
        maxAge: 15 * 60 * 1000
    }
}));

function requireLogin(req, res, next) {
    if (req.session.user) {
        next();
    } else {
        res.redirect("/login");
    }
}



// Middleware to check if the user is a manager or director
function requireManager(req, res, next) {
    if (req.session.user.role === "manager") {
        next();
    } else {
        res.send("Access Denied");
    }
}
function requireDirector(req, res, next) {
    if (req.session.user.role === "director") {
        next();
    } else {
        res.send("Access Denied");
    }
}







function addAuditLog(action, details, userRole) {
    const date = new Date().toLocaleString();

    db.run(
        "INSERT INTO audit_logs (action, details, user_role, date) VALUES (?, ?, ?, ?)",
        [action, details, userRole, date]
    );
}









//
app.get("/", (req, res) => {
    res.render("home");
});






app.get("/login", (req, res) => {
    res.render("login");
});

app.post("/login", async (req, res) => {
    const username = req.body.username;
    const password = req.body.password;

    db.get(
        "SELECT * FROM users WHERE username = ?",
        [username],
        async (err, user) => {
            if (err) {
                return res.send("Database error");
            }

            if (!user) {
                return res.send("Wrong username or password");
            }

            const passwordMatch = await bcrypt.compare(password, user.password);

            if (!passwordMatch) {
                return res.send("Wrong username or password");
            }

            req.session.user = {
                username: user.username,
                role: user.role
            };

            if (user.role === "manager") {
    res.redirect("/manager-dashboard");
} else if (user.role === "agent") {
    res.render("agent-dashboard");
} else if (user.role === "director") {
    res.redirect("/director-dashboard");
}
        }
    );
});






app.get("/categories", requireLogin, requireManager,  (req, res) => {
    db.all("SELECT * FROM categories", [], (err, rows) => {
        if (err) {
            return res.send("Database error");
        }

        res.render("categories", {
            categories: rows
        });
    });
});

app.post("/categories", (req, res) => {
    const name = req.body.name;
    const description = req.body.description;
    const status = "Active";

    db.run(
        "INSERT INTO categories (name, description, status) VALUES (?, ?, ?)",
        [name, description, status],
        (err) => {
            if (err) {
                return res.send("Could not save category");
            }

            res.redirect("/categories");
        }
    );
});






app.get("/products", requireLogin, requireManager,  (req, res) => {
    db.all("SELECT * FROM categories", [], (err, categories) => {
        if (err) {
            return res.send("Database error loading categories");
        }

        db.all(`
            SELECT products.*, categories.name AS category_name
            FROM products
            LEFT JOIN categories ON products.category_id = categories.id
        `, [], (err, products) => {
            if (err) {
                return res.send("Database error loading products");
            }

            res.render("products", {
                products: products,
                categories: categories
            });
        });
    });
});

app.post("/products", (req, res) => {
    const categoryId = req.body.categoryId;
    const name = req.body.name;
    const costPrice = req.body.costPrice;
    const sellingPrice = req.body.sellingPrice;
    const reorderLevel = req.body.reorderLevel;
    const quantity = 0;
    const status = "Active";
    const barcode = req.body.barcode;

    db.run(
        `INSERT INTO products 
        (category_id, barcode, name, cost_price, selling_price, quantity, reorder_level, status)
VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [categoryId, barcode, name, costPrice, sellingPrice, quantity, reorderLevel, status],
        (err) => {
            if (err) {
                return res.send("Could not save product");
            }

            res.redirect("/products");
        }
    );
});






app.get("/procurements", requireLogin, requireManager, (req, res) => {
    db.all("SELECT * FROM products", [], (err, products) => {
        if (err) {
            return res.send("Database error loading products");
        }

        res.render("procurements", {
            products: products
        });
    });
});

app.post("/procurements", (req, res) => {
    const productId = req.body.productId;
    const supplierName = req.body.supplierName;
    const quantityReceived = Number(req.body.quantityReceived);
    const costPrice = req.body.costPrice;
    const dateReceived = new Date().toLocaleString();
    const branch = req.body.branch;
    db.run(
        `INSERT INTO procurements 
        (product_id, supplier_name, quantity_received, cost_price, date_received, branch)
        VALUES (?, ?, ?, ?, ?, ?)`,
        [productId, supplierName, quantityReceived, costPrice, dateReceived, branch],
        (err) => {
            if (err) {
                return res.send("Could not save procurement");
            }

            db.run(
                `UPDATE products 
                 SET quantity = quantity + ?, cost_price = ?
                 WHERE id = ?`,
                [quantityReceived, costPrice, productId],
                (err) => {
                    if (err) {
                        return res.send("Could not update stock");
                    }

                    res.redirect("/products");
                }
            );
        }
    );
});




app.get("/sales", requireLogin, (req, res) => {
    db.all("SELECT * FROM products WHERE quantity > 0", [], (err, products) => {
        if (err) {
            return res.send("Database error loading products");
        }

        res.render("sales", {
            products: products
        });
    });
});

app.post("/sales", (req, res) => {
    const productId = req.body.productId;
    const barcode = req.body.barcode;
    const quantitySold = Number(req.body.quantitySold);

    let query = "SELECT * FROM products WHERE id = ?";
let params = [productId];

if (barcode) {
    query = "SELECT * FROM products WHERE barcode = ?";
    params = [barcode];
}

db.get(query, params, (err, product) => {
        if (err) {
            return res.send("Database error");
        }

        if (!product) {
            return res.send("Product not found");
        }

        if (product.quantity < quantitySold) {
            return res.send("Not enough stock");
        }

        const totalAmount = product.selling_price * quantitySold;
        const date = new Date().toLocaleString();

        db.run(
            `INSERT INTO sales 
            (product_id, product_name, quantity_sold, unit_price, total_amount, date)
            VALUES (?, ?, ?, ?, ?, ?)`,
            [product.id, product.name, quantitySold, product.selling_price, totalAmount, date],
            function(err) {
                if (err) {
                    return res.send("Could not save sale");
                }

                const saleId = this.lastID;

                db.run(
                    "UPDATE products SET quantity = quantity - ? WHERE id = ?",
                    [quantitySold, productId],
                    (err) => {
                        if (err) {
                            return res.send("Could not update stock");
                        }

                        const sale = {
                            id: saleId,
                            productName: product.name,
                            quantitySold: quantitySold,
                            unitPrice: product.selling_price,
                            totalAmount: totalAmount,
                            date: date
                        };

                        res.render("receipt", { sale: sale });
                    }
                );
            }
        );
    });
});




app.get("/sales-report", requireLogin, (req, res) => {

    if (
        req.session.user.role !== "manager" &&
        req.session.user.role !== "director"
    ) {
        return res.send("Access Denied");
    }

    db.all("SELECT * FROM sales ORDER BY id DESC", [], (err, sales) => {
        if (err) {
            return res.send("Database error loading sales report");
        }

        res.render("sales-report", {
            sales: sales
        });
    });

});








app.get("/inventory", requireLogin, requireManager, (req, res) => {
    db.all("SELECT * FROM products", [], (err, products) => {
        if (err) {
            return res.send("Database error loading inventory");
        }

        const lowStockProducts = products.filter(function(product) {
            return Number(product.quantity) > 0 &&
                   Number(product.quantity) <= Number(product.reorder_level);
        });

        const outOfStockProducts = products.filter(function(product) {
            return Number(product.quantity) === 0;
        });

        res.render("inventory", {
            products: products,
            lowStockProducts: lowStockProducts,
            outOfStockProducts: outOfStockProducts
        });
    });
});




app.get("/categories/delete/:id", (req, res) => {
    const id = req.params.id;

    db.run("DELETE FROM categories WHERE id = ?", [id], (err) => {
        if (err) {
            return res.send("Could not delete category");
        }

        res.redirect("/categories");
    });
});







app.get("/categories/edit/:id", (req, res) => {
    const id = req.params.id;

    db.get("SELECT * FROM categories WHERE id = ?", [id], (err, category) => {
        if (err) {
            return res.send("Database error");
        }

        res.render("edit-category", {
            category: category
        });
    });
});

app.post("/categories/edit/:id", (req, res) => {
    const id = req.params.id;
    const name = req.body.name;
    const description = req.body.description;

    db.run(
        "UPDATE categories SET name = ?, description = ? WHERE id = ?",
        [name, description, id],
        (err) => {
            if (err) {
                return res.send("Could not update category");
            }

            res.redirect("/categories");
        }
    );
});







app.get("/products/delete/:id", (req, res) => {
    const id = req.params.id;

    db.run("DELETE FROM products WHERE id = ?", [id], (err) => {
        if (err) {
            return res.send("Could not delete product");
        }

        res.redirect("/products");
    });
});






app.get("/products/edit/:id", (req, res) => {
    const id = req.params.id;

    db.get("SELECT * FROM products WHERE id = ?", [id], (err, product) => {
        if (err) {
            return res.send("Database error");
        }

        res.render("edit-product", {
            product: product
        });
    });
});

app.post("/products/edit/:id", (req, res) => {
    const id = req.params.id;
    const name = req.body.name;
    const costPrice = req.body.costPrice;
    const sellingPrice = req.body.sellingPrice;
    const reorderLevel = req.body.reorderLevel;

    db.run(
        `UPDATE products 
         SET name = ?, cost_price = ?, selling_price = ?, reorder_level = ?
         WHERE id = ?`,
        [name, costPrice, sellingPrice, reorderLevel, id],
        (err) => {
            if (err) {
                return res.send("Could not update product");
            }

            res.redirect("/products");
        }
    );
});







app.get("/cashier-balancing", requireLogin, requireManager, (req, res) => {
    db.all("SELECT * FROM sales", [], (err, sales) => {
        if (err) {
            return res.send("Database error loading sales");
        }

        let totalSales = 0;

        sales.forEach(function(sale) {
            totalSales = totalSales + sale.total_amount;
        });

        res.render("cashier-balancing", {
            totalSales: totalSales
        });
    });
});

app.post("/cashier-balancing", (req, res) => {
    const cashierName = req.body.cashierName;
    const totalSales = Number(req.body.totalSales);
    const cashCollected = Number(req.body.cashCollected);
    const variance = cashCollected - totalSales;
    const date = new Date().toLocaleString();

    db.run(
        `INSERT INTO cashier_balancing 
        (cashier_name, total_sales, cash_collected, variance, date)
        VALUES (?, ?, ?, ?, ?)`,
        [cashierName, totalSales, cashCollected, variance, date],
        (err) => {
            if (err) {
                return res.send("Could not save cashier balancing");
            }

            res.redirect("/cashier-balancing-report");
        }
    );
});






app.get("/cashier-balancing-report", requireLogin, (req, res) => {
    db.all("SELECT * FROM cashier_balancing ORDER BY id DESC", [], (err, balances) => {
        if (err) {
            return res.send("Database error loading balancing report");
        }

        res.render("cashier-balancing-report", {
            balances: balances
        });
    });
});





app.get("/logout", (req, res) => {
    req.session.destroy();
    res.redirect("/login");
});







app.get("/inventory-adjustment", requireLogin, requireManager, (req, res) => {
    db.all("SELECT * FROM products", [], (err, products) => {
        if (err) {
            return res.send("Database error loading products");
        }

        res.render("inventory-adjustment", {
            products: products
        });
    });
});

app.post("/inventory-adjustment", requireLogin, requireManager, (req, res) => {
    const productId = req.body.productId;
    const adjustmentQuantity = Number(req.body.adjustmentQuantity);
    const reason = req.body.reason;
    const date = new Date().toLocaleString();

    db.get("SELECT * FROM products WHERE id = ?", [productId], (err, product) => {
        if (err) {
            return res.send("Database error");
        }

        if (!product) {
            return res.send("Product not found");
        }

        db.run(
            `INSERT INTO inventory_adjustments 
            (product_id, product_name, adjustment_quantity, reason, date)
            VALUES (?, ?, ?, ?, ?)`,
            [product.id, product.name, adjustmentQuantity, reason, date],
            (err) => {
                if (err) {
                    return res.send("Could not save adjustment");
                }

                db.run(
                    "UPDATE products SET quantity = quantity + ? WHERE id = ?",
                    [adjustmentQuantity, productId],
                    (err) => {
                        if (err) {
                            return res.send("Could not update inventory");
                        }
                        addAuditLog(
                            "Inventory Adjustment",
                            "Adjusted " + product.name + " by " + adjustmentQuantity + ". Reason: " + reason,
                            req.session.user.role
                        );
                        res.redirect("/inventory");
                    }
                );
            }
        );
    });
});






app.get("/inventory-history", requireLogin, requireManager, (req, res) => {
    db.all("SELECT * FROM inventory_adjustments ORDER BY id DESC", [], (err, adjustments) => {
        if (err) {
            return res.send("Database error loading inventory history");
        }

        res.render("inventory-history", {
            adjustments: adjustments
        });
    });
});







app.get("/procurement-report", requireLogin, requireManager, (req, res) => {
    db.all(`
        SELECT procurements.*, products.name AS product_name
        FROM procurements
        LEFT JOIN products ON procurements.product_id = products.id
        ORDER BY procurements.id DESC
    `, [], (err, procurements) => {
        if (err) {
            return res.send("Database error loading procurement report");
        }

        res.render("procurement-report", {
            procurements: procurements
        });
    });
});





app.get("/inventory-report", requireLogin, requireManager, (req, res) => {
    db.all(`
        SELECT products.*, categories.name AS category_name
        FROM products
        LEFT JOIN categories ON products.category_id = categories.id
        ORDER BY products.id DESC
    `, [], (err, products) => {
        if (err) {
            return res.send("Database error loading inventory report");
        }

        res.render("inventory-report", {
            products: products
        });
    });
});





app.get("/director-report", requireLogin, requireDirector, (req, res) => {
    db.all("SELECT * FROM sales", [], (err, sales) => {
        if (err) {
            return res.send("Database error loading sales");
        }

        db.all("SELECT * FROM products", [], (err, products) => {
            if (err) {
                return res.send("Database error loading products");
            }

            db.all("SELECT * FROM procurements", [], (err, procurements) => {
                if (err) {
                    return res.send("Database error loading procurements");
                }

                let totalSales = 0;
                sales.forEach(function(sale) {
                    totalSales = totalSales + sale.total_amount;
                });

                let totalInventoryValue = 0;
                products.forEach(function(product) {
                    totalInventoryValue = totalInventoryValue + (product.quantity * product.cost_price);
                });

                let totalProcurementValue = 0;
                procurements.forEach(function(item) {
                    totalProcurementValue = totalProcurementValue + (item.quantity_received * item.cost_price);
                });

                res.render("director-report", {
                    totalSales: totalSales,
                    totalInventoryValue: totalInventoryValue,
                    totalProcurementValue: totalProcurementValue
                });
            });
        });
    });
});





app.get("/audit-logs", requireLogin, requireManager, (req, res) => {
    db.all("SELECT * FROM audit_logs ORDER BY id DESC", [], (err, logs) => {
        if (err) {
            return res.send("Database error loading audit logs");
        }

        res.render("audit-logs", {
            logs: logs
        });
    });
});






app.get("/reset-password", (req, res) => {
    res.render("reset-password");
});

app.post("/reset-password", async (req, res) => {
    const username = req.body.username;
    const newPassword = req.body.newPassword;

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    db.run(
        "UPDATE users SET password = ? WHERE username = ?",
        [hashedPassword, username],
        function(err) {
            if (err) {
                return res.send("Could not reset password");
            }

            if (this.changes === 0) {
                return res.send("User not found");
            }

            res.send("Password updated successfully. You can now login.");
        }
    );
});






app.get("/setup-users", async (req, res) => {
    const managerPassword = await bcrypt.hash("1234", 10);
    const agentPassword = await bcrypt.hash("1234", 10);
    const directorPassword = await bcrypt.hash("1234", 10);

    db.run(
        "UPDATE users SET password = ? WHERE username = ?",
        [managerPassword, "manager"]
    );

    db.run(
        "UPDATE users SET password = ? WHERE username = ?",
        [agentPassword, "agent"]
    );

    db.run(
        "UPDATE users SET password = ? WHERE username = ?",
        [directorPassword, "director"]
    );

    res.send("Users passwords encrypted successfully");
});




app.get("/manager-dashboard", requireLogin, requireManager, (req, res) => {
    db.get("SELECT COUNT(*) AS totalProducts FROM products", [], (err, productsResult) => {
        db.get("SELECT COUNT(*) AS totalCategories FROM categories", [], (err, categoriesResult) => {
            db.get("SELECT COUNT(*) AS lowStockProducts FROM products WHERE quantity > 0 AND quantity <= reorder_level", [], (err, lowStockResult) => {
                db.get("SELECT COUNT(*) AS outOfStockProducts FROM products WHERE quantity = 0", [], (err, outStockResult) => {
                    db.get("SELECT SUM(total_amount) AS totalSales FROM sales", [], (err, salesResult) => {

                        res.render("manager-dashboard", {
                            totalProducts: productsResult?.totalProducts || 0,
                            totalCategories: categoriesResult?.totalCategories || 0,
                            lowStockProducts: lowStockResult?.lowStockProducts || 0,
                            outOfStockProducts: outStockResult?.outOfStockProducts || 0,
                            totalSales: salesResult?.totalSales || 0
                        });

                    });
                });
            });
        });
    });
});





app.get("/top-selling-products", requireLogin, requireManager, (req, res) => {
    db.all(`
        SELECT 
            product_name,
            SUM(quantity_sold) AS total_quantity,
            SUM(total_amount) AS total_revenue
        FROM sales
        GROUP BY product_name
        ORDER BY total_quantity DESC
    `, [], (err, products) => {
        if (err) {
            return res.send("Database error loading top selling products");
        }

        res.render("top-selling-products", {
            products: products
        });
    });
});




app.get("/top-selling-categories", requireLogin, requireDirector, (req, res) => {

    db.all(`
        SELECT 
            categories.name AS category_name,
            SUM(sales.quantity_sold) AS total_quantity,
            SUM(sales.total_amount) AS total_revenue
        FROM sales
        JOIN products ON sales.product_id = products.id
        JOIN categories ON products.category_id = categories.id
        GROUP BY categories.name
        ORDER BY total_quantity DESC
    `, [], (err, categories) => {

        if (err) {
            return res.send("Database error");
        }

        res.render("top-selling-categories", {
            categories: categories
        });

    });

});






app.get("/receipt/pdf/:id", requireLogin, (req, res) => {
    const saleId = req.params.id;

    db.get("SELECT * FROM sales WHERE id = ?", [saleId], (err, sale) => {
        if (err) {
            return res.send("Database error");
        }

        if (!sale) {
            return res.send("Receipt not found");
        }

        const doc = new PDFDocument();

        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", "attachment; filename=receipt.pdf");

        doc.pipe(res);

        doc.fontSize(20).text("CSRMS Receipt");
        doc.moveDown();

        doc.fontSize(12).text("Receipt No: " + sale.id);
        doc.text("Date: " + sale.date);
        doc.text("Product: " + sale.product_name);
        doc.text("Quantity: " + sale.quantity_sold);
        doc.text("Unit Price: " + sale.unit_price);
        doc.text("Total: " + sale.total_amount);

        doc.end();
    });
});




app.get("/sales-report/pdf", requireLogin, requireDirector, (req, res) => {
    db.all("SELECT * FROM sales ORDER BY id DESC", [], (err, sales) => {
        if (err) {
            return res.send("Database error");
        }

        const doc = new PDFDocument();

        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", "attachment; filename=sales-report.pdf");

        doc.pipe(res);

        doc.fontSize(20).text("CSRMS Sales Report");
        doc.moveDown();

        sales.forEach(function(sale) {
            doc.fontSize(12).text(
                sale.id + " | " +
                sale.date + " | " +
                sale.product_name + " | Qty: " +
                sale.quantity_sold + " | Total: " +
                sale.total_amount
            );
        });

        doc.end();
    });
});





app.get("/director-dashboard", requireLogin, requireDirector, (req, res) => {
    db.get("SELECT SUM(total_amount) AS totalSales FROM sales", [], (err, salesResult) => {
        db.get("SELECT SUM(quantity * cost_price) AS inventoryValue FROM products", [], (err, inventoryResult) => {
            db.get("SELECT SUM(quantity_received * cost_price) AS procurementValue FROM procurements", [], (err, procurementResult) => {
                db.get("SELECT COUNT(*) AS totalProducts FROM products", [], (err, productsResult) => {

                    res.render("director-dashboard", {
                        totalSales: salesResult?.totalSales || 0,
                        inventoryValue: inventoryResult?.inventoryValue || 0,
                        procurementValue: procurementResult?.procurementValue || 0,
                        totalProducts: productsResult?.totalProducts || 0
                    });

                });
            });
        });
    });
});




app.get("/manager-dashboard", requireLogin, requireManager, (req, res) => {
    db.get("SELECT COUNT(*) AS totalProducts FROM products", [], (err, productsResult) => {
        db.get("SELECT COUNT(*) AS totalCategories FROM categories", [], (err, categoriesResult) => {
            db.get("SELECT COUNT(*) AS lowStockProducts FROM products WHERE quantity > 0 AND quantity <= reorder_level", [], (err, lowStockResult) => {
                db.get("SELECT COUNT(*) AS outOfStockProducts FROM products WHERE quantity = 0", [], (err, outStockResult) => {
                    db.get("SELECT SUM(total_amount) AS totalSales FROM sales", [], (err, salesResult) => {

                        res.render("manager-dashboard", {
                            totalProducts: productsResult?.totalProducts || 0,
                            totalCategories: categoriesResult?.totalCategories || 0,
                            lowStockProducts: lowStockResult?.lowStockProducts || 0,
                            outOfStockProducts: outStockResult?.outOfStockProducts || 0,
                            totalSales: salesResult?.totalSales || 0
                        });

                    });
                });
            });
        });
    });
});




app.get("/top-selling-categories", requireLogin, requireDirector, (req, res) => {

    db.all(`
        SELECT
            categories.name AS category_name,
            SUM(sales.quantity_sold) AS total_quantity,
            SUM(sales.total_amount) AS total_revenue
        FROM sales
        JOIN products ON sales.product_id = products.id
        JOIN categories ON products.category_id = categories.id
        GROUP BY categories.id
        ORDER BY total_quantity DESC
    `, [], (err, categories) => {

        if (err) {
            return res.send("Database error");
        }

        res.render("top-selling-categories", {
            categories: categories
        });

    });

});





app.get("/inventory-report/pdf", requireLogin, requireManager, (req, res) => {
    db.all(`
        SELECT products.*, categories.name AS category_name
        FROM products
        LEFT JOIN categories ON products.category_id = categories.id
        ORDER BY products.id DESC
    `, [], (err, products) => {
        if (err) {
            return res.send("Database error");
        }

        const doc = new PDFDocument();

        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", "attachment; filename=inventory-report.pdf");

        doc.pipe(res);

        doc.fontSize(20).text("CSRMS Inventory Report");
        doc.moveDown();

        products.forEach(function(product) {
            doc.fontSize(12).text(
                product.id + " | " +
                product.category_name + " | " +
                product.name + " | Stock: " +
                product.quantity + " | Reorder Level: " +
                product.reorder_level
            );
        });

        doc.end();
    });
});




app.get("/procurement-report/pdf", requireLogin, requireManager, (req, res) => {
    db.all(`
        SELECT procurements.*, products.name AS product_name
        FROM procurements
        LEFT JOIN products ON procurements.product_id = products.id
        ORDER BY procurements.id DESC
    `, [], (err, procurements) => {
        if (err) {
            return res.send("Database error");
        }

        const doc = new PDFDocument();

        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", "attachment; filename=procurement-report.pdf");

        doc.pipe(res);

        doc.fontSize(20).text("CSRMS Procurement Report");
        doc.moveDown();

        procurements.forEach(function(item) {
            doc.fontSize(12).text(
                item.id + " | " +
                item.product_name + " | Supplier: " +
                item.supplier_name + " | Qty: " +
                item.quantity_received + " | Cost: " +
                item.cost_price + " | Date: " +
                item.date_received + " | Branch: " +
                item.branch
            );
        });

        doc.end();
    });
});





app.get("/director-report/pdf", requireLogin, requireDirector, (req, res) => {
    db.all("SELECT * FROM sales", [], (err, sales) => {
        db.all("SELECT * FROM products", [], (err, products) => {
            db.all("SELECT * FROM procurements", [], (err, procurements) => {

                let totalSales = 0;
                sales.forEach(function(sale) {
                    totalSales = totalSales + sale.total_amount;
                });

                let totalInventoryValue = 0;
                products.forEach(function(product) {
                    totalInventoryValue = totalInventoryValue + (product.quantity * product.cost_price);
                });

                let totalProcurementValue = 0;
                procurements.forEach(function(item) {
                    totalProcurementValue = totalProcurementValue + (item.quantity_received * item.cost_price);
                });

                const doc = new PDFDocument();

                res.setHeader("Content-Type", "application/pdf");
                res.setHeader("Content-Disposition", "attachment; filename=director-report.pdf");

                doc.pipe(res);

                doc.fontSize(20).text("CSRMS Director Performance Report");
                doc.moveDown();

                doc.fontSize(12).text("Total Sales: " + totalSales);
                doc.text("Total Inventory Value: " + totalInventoryValue);
                doc.text("Total Procurement Value: " + totalProcurementValue);

                doc.end();
            });
        });
    });
});



app.get("/cashier-balancing-report/pdf", requireLogin, requireManager, (req, res) => {
    db.all("SELECT * FROM cashier_balancing ORDER BY id DESC", [], (err, balances) => {
        if (err) {
            return res.send("Database error");
        }

        const doc = new PDFDocument();

        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", "attachment; filename=cashier-balancing-report.pdf");

        doc.pipe(res);

        doc.fontSize(20).text("CSRMS Cashier Balancing Report");
        doc.moveDown();

        balances.forEach(function(balance) {
            doc.fontSize(12).text(
                balance.id + " | Cashier: " +
                balance.cashier_name + " | Total Sales: " +
                balance.total_sales + " | Cash Collected: " +
                balance.cash_collected + " | Variance: " +
                balance.variance + " | Date: " +
                balance.date
            );
        });

        doc.end();
    });
});



app.get("/audit-logs/pdf", requireLogin, requireManager, (req, res) => {
    db.all("SELECT * FROM audit_logs ORDER BY id DESC", [], (err, logs) => {
        if (err) {
            return res.send("Database error");
        }

        const doc = new PDFDocument();

        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", "attachment; filename=audit-logs.pdf");

        doc.pipe(res);

        doc.fontSize(20).text("CSRMS Audit Logs");
        doc.moveDown();

        logs.forEach(function(log) {
            doc.fontSize(12).text(
                log.id + " | " +
                log.action + " | " +
                log.details + " | Role: " +
                log.user_role + " | Date: " +
                log.date
            );
        });

        doc.end();
    });
});

app.get("/top-selling-products/pdf", requireLogin, requireManager, (req, res) => {
    db.all(`
        SELECT 
            product_name,
            SUM(quantity_sold) AS total_quantity,
            SUM(total_amount) AS total_revenue
        FROM sales
        GROUP BY product_name
        ORDER BY total_quantity DESC
    `, [], (err, products) => {
        if (err) {
            return res.send("Database error");
        }

        const doc = new PDFDocument();

        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", "attachment; filename=top-selling-products.pdf");

        doc.pipe(res);

        doc.fontSize(20).text("CSRMS Top Selling Products");
        doc.moveDown();

        products.forEach(function(product) {
            doc.fontSize(12).text(
                product.product_name +
                " | Quantity Sold: " + product.total_quantity +
                " | Revenue: " + product.total_revenue
            );
        });

        doc.end();
    });
});


app.get("/top-selling-categories/pdf", requireLogin, requireDirector, (req, res) => {
    db.all(`
        SELECT
            categories.name AS category_name,
            SUM(sales.quantity_sold) AS total_quantity,
            SUM(sales.total_amount) AS total_revenue
        FROM sales
        JOIN products ON sales.product_id = products.id
        JOIN categories ON products.category_id = categories.id
        GROUP BY categories.id
        ORDER BY total_quantity DESC
    `, [], (err, categories) => {
        if (err) {
            return res.send("Database error");
        }

        const doc = new PDFDocument();

        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", "attachment; filename=top-selling-categories.pdf");

        doc.pipe(res);

        doc.fontSize(20).text("CSRMS Top Selling Categories");
        doc.moveDown();

        categories.forEach(function(category) {
            doc.fontSize(12).text(
                category.category_name +
                " | Quantity Sold: " + category.total_quantity +
                " | Revenue: " + category.total_revenue
            );
        });

        doc.end();
    });
});



app.get("/agent-dashboard", requireLogin, (req, res) => {
    res.render("agent-dashboard");
});



app.listen(3000, () => {
    console.log("Server started on http://localhost:3000");
});