const express = require('express');
const path = require('path');
const fs = require('fs').promises;
const app = express();
const port = 3001;

// Middleware to parse JSON bodies
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Session middleware for authentication
const session = require('express-session');
app.use(session({
    secret: 'your-secret-key',
    resave: false,
    saveUninitialized: false
}));

// Authentication middleware
// For password hashing
const bcrypt = require('bcryptjs');
const usersFile = path.join(__dirname, 'users.json');
const cartsFile = path.join(__dirname, 'carts.json');
const ordersFile = path.join(__dirname, 'restaurant-admin', 'order.json');
const tempOrdersFile = path.join(__dirname, 'restaurant-admin', 'temp_orders.json');

const authenticateUser = (req, res, next) => {
    if (req.session && req.session.authenticated) {
        next();
    } else {
        // Allow access to signin.html and login-related resources
        const allowed = [
            '/signin.html',
            '/signin.css',
            '/sign_in.js',
            '/index.html',
            '/',
            '/Style.css',
            '/style.css',
            '/menu.css',
            '/main.js',
            '/favicon.ico'
        ],
            apiAllowed = ['/api/signin', '/api/login', '/api/logout'];

        if (allowed.includes(req.path) || req.path.startsWith('/Images/') || apiAllowed.includes(req.path)) {
            next();
        } else {
            res.redirect('/signin.html');
        }
    }
};

// Serve static files from public directory with authentication
app.use(authenticateUser, express.static('public'));
// Serve admin panel static files at /admin (no auth so login overlay can show)
app.use('/admin', express.static(path.join(__dirname, 'restaurant-admin', 'public')));

// Convenience route: open /admin directly -> admin.html
app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'restaurant-admin', 'public', 'admin.html'));
});

// List all temporary orders (auth required: user or admin)
app.get('/api/temp-orders', async (req, res) => {
    const hasUser = !!(req.session && req.session.authenticated);
    const hasAdmin = !!(req.session && req.session.admin && req.session.admin.isAdmin);
    if (!hasUser && !hasAdmin) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }
    try {
        const temps = await readJsonArray(tempOrdersFile);
        res.json({ success: true, tempOrders: temps });
    } catch (err) {
        console.error('Error reading temp orders', err);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

// Clear all orders (admin only)
app.delete('/api/orders', async (req, res) => {
    const isAdmin = !!(req.session && req.session.admin && req.session.admin.isAdmin);
    if (!isAdmin) {
        return res.status(401).json({ success: false, message: 'Admin required' });
    }
    try {
        await fs.writeFile(ordersFile, JSON.stringify([], null, 2), 'utf8');
        res.json({ success: true, cleared: true });
    } catch (err) {
        console.error('Error clearing all orders', err);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

// ---- Temporary Orders and Final Bill Aggregation ----
async function readJsonArray(filePath) {
    try {
        const raw = await fs.readFile(filePath, 'utf8');
        const parsed = JSON.parse(raw || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) { return []; }
}

async function writeJsonArray(filePath, arr) {
    await fs.writeFile(filePath, JSON.stringify(arr, null, 2), 'utf8');
}

// Save a temporary order for a table (not a final bill yet)
app.post('/api/temp-order', async (req, res) => {
    if (!req.session || !req.session.authenticated) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }
    const { tableNo, items } = req.body || {};
    if (tableNo === undefined || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ success: false, message: 'tableNo and items required' });
    }
    // compute totals from items
    let subtotal = 0;
    items.forEach(it => { subtotal += Number(it.price || 0) * Number(it.quantity || 1); });
    const gst = +(subtotal * 0.05);
    const total = +(subtotal + gst);
    const now = Date.now();
    const tempOrder = {
        id: `T${now}`,
        createdAt: new Date(now).toISOString(),
        tableNo,
        items,
        subtotal,
        gst,
        total
    };
    try {
        const list = await readJsonArray(tempOrdersFile);
        list.push(tempOrder);
        await writeJsonArray(tempOrdersFile, list);
        res.json({ success: true, tempOrder });
    } catch (err) {
        console.error('Failed to save temp order', err);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

// Aggregate all temporary orders for a table into a final order and clear temp entries
app.post('/api/final-bill', async (req, res) => {
    if (!req.session || !req.session.authenticated) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }
    const { tableNo } = req.body || {};
    if (tableNo === undefined || tableNo === null || tableNo === '') {
        return res.status(400).json({ success: false, message: 'tableNo required' });
    }
    try {
        const temps = await readJsonArray(tempOrdersFile);
        const forTable = temps.filter(t => String(t.tableNo) === String(tableNo));
        if (forTable.length === 0) {
            return res.status(404).json({ success: false, message: 'No temporary orders for this table' });
        }

        // aggregate items by id or name (only checked-out temp orders + current user's cart)
        const byKey = {};
        let subtotal = 0, gst = 0, total = 0;

        // Include all checked-out temp orders for this table
        forTable.forEach(t => {
            subtotal += Number(t.subtotal || 0);
            gst += Number(t.gst || 0);
            total += Number(t.total || 0);
            (t.items || []).forEach(it => {
                const key = it.id || it.name;
                if (!byKey[key]) byKey[key] = { id: it.id, name: it.name, price: Number(it.price || 0), quantity: 0 };
                byKey[key].quantity += Number(it.quantity || 1);
            });
        });

        // Merge current user's cart items at the moment of final bill click
        try {
            const email = req.session.user && req.session.user.email;
            if (email) {
                let carts = {};
                try {
                    const raw = await fs.readFile(cartsFile, 'utf8');
                    carts = JSON.parse(raw || '{}');
                } catch (_) { carts = {}; }
                const userCart = Array.isArray(carts[email]) ? carts[email] : [];
                if (userCart.length) {
                    let cartSubtotal = 0;
                    userCart.forEach(it => {
                        const price = Number(it.price || 0);
                        const qty = Number(it.quantity || 1);
                        cartSubtotal += price * qty;
                        const key = it.id || it.name;
                        if (!byKey[key]) byKey[key] = { id: it.id, name: it.name, price: price, quantity: 0 };
                        byKey[key].quantity += qty;
                    });
                    const cartGst = +(cartSubtotal * 0.05);
                    subtotal += cartSubtotal;
                    gst += cartGst;
                    total += (cartSubtotal + cartGst);
                    // Clear user's cart after including in final bill
                    carts[email] = [];
                    await fs.writeFile(cartsFile, JSON.stringify(carts, null, 2), 'utf8');
                }
            }
        } catch (e) {
            // non-fatal; proceed without cart merge if it fails
            console.warn('Failed to merge or clear cart into final bill', e);
        }

        const now = Date.now();
        const invoiceNo = `INV-${now}`;
        const finalOrder = {
            invoiceNo,
            createdAt: new Date(now).toISOString(),
            tableNo,
            subtotal,
            gst,
            total,
            items: Object.values(byKey)
        };

        // save to orders history
        const orders = await readJsonArray(ordersFile);
        orders.unshift(finalOrder);
        await writeJsonArray(ordersFile, orders);

        // clear temp entries for that table
        const remaining = temps.filter(t => String(t.tableNo) !== String(tableNo));
        await writeJsonArray(tempOrdersFile, remaining);

        res.json({ success: true, invoiceNo, order: finalOrder });
    } catch (err) {
        console.error('Final bill aggregation failed', err);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

// Delete an order by invoiceNo (admin only)
app.delete('/api/orders/:invoiceNo', async (req, res) => {
    const isAdmin = !!(req.session && req.session.admin && req.session.admin.isAdmin);
    if (!isAdmin) {
        return res.status(401).json({ success: false, message: 'Admin required' });
    }
    const invoiceNo = req.params.invoiceNo;
    if (!invoiceNo) return res.status(400).json({ success: false, message: 'invoiceNo required' });
    try {
        let orders = [];
        try {
            const raw = await fs.readFile(ordersFile, 'utf8');
            orders = JSON.parse(raw || '[]');
        } catch (e) {
            orders = [];
        }
        const before = orders.length;
        const filtered = orders.filter(o => String(o.invoiceNo) !== String(invoiceNo));
        if (filtered.length === before) {
            return res.status(404).json({ success: false, message: 'Order not found' });
        }
        await fs.writeFile(ordersFile, JSON.stringify(filtered, null, 2), 'utf8');
        res.json({ success: true, deleted: invoiceNo });
    } catch (err) {
        console.error('Error deleting order', err);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

// Checkout endpoint: record order and clear user's cart
app.post('/api/checkout', async (req, res) => {
    if (!req.session || !req.session.authenticated) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }
    const email = (req.session.user && req.session.user.email) || 'unknown@local';
    const role = (req.session.user && req.session.user.role) || 'user';
    const payload = req.body && typeof req.body === 'object' ? req.body : null;
    if (!payload || !Array.isArray(payload.items)) {
        return res.status(400).json({ success: false, message: 'Invalid order payload' });
    }
    const now = Date.now();
    const invoiceNo = payload.invoiceNo || `INV-${now}`;
    const normalized = {
        invoiceNo,
        createdAt: payload.createdAt || new Date(now).toISOString(),
        tableNo: payload.tableNo ?? null,
        subtotal: Number(payload.subtotal || 0),
        gst: Number(payload.gst || 0),
        total: Number(payload.total || payload.grandTotal || 0),
        items: Array.isArray(payload.items) ? payload.items : [],
        userEmail: email,
        role
    };
    try {
        let orders = [];
        try {
            const raw = await fs.readFile(ordersFile, 'utf8');
            orders = JSON.parse(raw || '[]');
        } catch (e) {
            orders = [];
        }
        orders.unshift(normalized);
        await fs.writeFile(ordersFile, JSON.stringify(orders, null, 2), 'utf8');

        // Optionally clear user's cart if requested
        if (req.body && req.body.clearCart === true) {
            try {
                let carts = {};
                try {
                    const raw = await fs.readFile(cartsFile, 'utf8');
                    carts = JSON.parse(raw || '{}');
                } catch (e) {
                    carts = {};
                }
                if (email) {
                    carts[email] = [];
                    await fs.writeFile(cartsFile, JSON.stringify(carts, null, 2), 'utf8');
                }
            } catch (e) {
                console.warn('Cart clear failed after checkout', e);
            }
        }

        res.json({ success: true, order: normalized });
    } catch (err) {
        console.error('Checkout failed', err);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

// Backward-compat: redirect old absolute path to new mount
app.get('/restaurant-admin/public/admin.html', (req, res) => {
    res.redirect('/admin/admin.html');
});

// Route to serve the main page
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Route to get vegetarian products
app.get('/api/veg-products', async (req, res) => {
    try {
        const data = await fs.readFile(path.join(__dirname, 'public', 'veg_product.json'), 'utf8');
        res.json(JSON.parse(data));
    } catch (error) {
        res.status(500).json({ error: 'Error reading vegetarian products' });
    }
});

// Route to get non-vegetarian products
app.get('/api/nonveg-products', async (req, res) => {
    try {
        const data = await fs.readFile(path.join(__dirname, 'public', 'nonveg_product.json'), 'utf8');
        res.json(JSON.parse(data));
    } catch (error) {
        res.status(500).json({ error: 'Error reading non-vegetarian products' });
    }
});

// Route for handling sign-in
app.post('/api/signin', async (req, res) => {
    const { email, password, firstName, lastName, phone } = req.body;
    if (!email || !password) {
        return res.status(400).json({ success: false, message: 'Email and password required' });
    }

    try {
        // Load existing users
        let users = [];
        try {
            const raw = await fs.readFile(usersFile, 'utf8');
            users = JSON.parse(raw || '[]');
        } catch (e) {
            // File may not exist yet — that's fine
            users = [];
        }

        const exists = users.find(u => u.email.toLowerCase() === email.toLowerCase());
        if (exists) {
            return res.status(400).json({ success: false, message: 'User already exists. Please login.' });
        }

        const salt = await bcrypt.genSalt(10);
        const hash = await bcrypt.hash(password, salt);

        const newUser = { email, passwordHash: hash, firstName, lastName, phone };
        users.push(newUser);

        await fs.writeFile(usersFile, JSON.stringify(users, null, 2), 'utf8');

        // Set session as authenticated
        req.session.authenticated = true;
        req.session.user = { email, firstName, lastName };

        res.json({ success: true, message: 'Sign in successful', redirect: '/index.html' });
    } catch (error) {
        console.error('Error in /api/signin', error);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

// Orders API — stores checkout history in restaurant-admin/orders.json
app.get('/api/orders', async (req, res) => {
    const hasUser = !!(req.session && req.session.authenticated);
    const hasAdmin = !!(req.session && req.session.admin && req.session.admin.isAdmin);
    if (!hasUser && !hasAdmin) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }
    try {
        let orders = [];
        try {
            const raw = await fs.readFile(ordersFile, 'utf8');
            orders = JSON.parse(raw || '[]');
        } catch (e) {
            orders = [];
        }
        res.json({ orders });
    } catch (err) {
        console.error('Error reading orders', err);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

// Append a new checkout order
app.post('/api/orders', async (req, res) => {
    if (!req.session || !req.session.authenticated) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }
    const email = (req.session.user && req.session.user.email) || 'unknown@local';
    const role = (req.session.user && req.session.user.role) || 'user';
    const order = req.body && typeof req.body === 'object' ? req.body : null;
    if (!order || !Array.isArray(order.items)) {
        return res.status(400).json({ success: false, message: 'Invalid order payload' });
    }
    // Normalize and enrich
    const now = Date.now();
    const invoiceNo = order.invoiceNo || `INV-${now}`;
    const normalized = {
        invoiceNo,
        createdAt: order.createdAt || new Date(now).toISOString(),
        tableNo: order.tableNo ?? null,
        subtotal: Number(order.subtotal || 0),
        gst: Number(order.gst || 0),
        total: Number(order.total || order.grandTotal || 0),
        items: Array.isArray(order.items) ? order.items : [],
        userEmail: email,
        role
    };
    try {
        let orders = [];
        try {
            const raw = await fs.readFile(ordersFile, 'utf8');
            orders = JSON.parse(raw || '[]');
        } catch (e) {
            orders = [];
        }
        orders.unshift(normalized);
        await fs.writeFile(ordersFile, JSON.stringify(orders, null, 2), 'utf8');
        res.json({ success: true, order: normalized });
    } catch (err) {
        console.error('Error appending order', err);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

// Mark an order as paid (UPI/CASH) and persist UTR/reference
app.post('/api/orders/:invoiceNo/mark-paid', async (req, res) => {
    const hasUser = !!(req.session && req.session.authenticated);
    const hasAdmin = !!(req.session && req.session.admin && req.session.admin.isAdmin);
    if (!hasUser && !hasAdmin) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }
    const invoiceNo = req.params.invoiceNo;
    const { method, utr } = req.body || {};
    if (!invoiceNo) return res.status(400).json({ success: false, message: 'invoiceNo required' });
    try {
        let orders = await readJsonArray(ordersFile);
        const idx = orders.findIndex(o => String(o.invoiceNo) === String(invoiceNo));
        if (idx === -1) return res.status(404).json({ success: false, message: 'Order not found' });
        const nowIso = new Date().toISOString();
        const updated = {
            ...orders[idx],
            paid: true,
            paidAt: nowIso,
            paymentMethod: method || 'UPI',
            paymentRef: utr || null
        };
        orders[idx] = updated;
        await writeJsonArray(ordersFile, orders);
        res.json({ success: true, order: updated });
    } catch (err) {
        console.error('Mark paid failed', err);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

// Route for handling login (existing users)
app.post('/api/login', async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
        return res.status(400).json({ success: false, message: 'Email and password required' });
    }

    try {
        let users = [];
        try {
            const raw = await fs.readFile(usersFile, 'utf8');
            users = JSON.parse(raw || '[]');
        } catch (e) {
            users = [];
        }

        const user = users.find(u => u.email.toLowerCase() === email.toLowerCase());
        if (!user) {
            return res.status(400).json({ success: false, message: 'User not found. Please sign up.' });
        }

        const match = await bcrypt.compare(password, user.passwordHash);
        if (!match) {
            return res.status(401).json({ success: false, message: 'Invalid email or password' });
        }

        req.session.authenticated = true;
        req.session.user = { email: user.email, firstName: user.firstName, lastName: user.lastName };

        res.json({ success: true, message: 'Login successful', redirect: '/index.html' });
    } catch (error) {
        console.error('Error in /api/login', error);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

// Route for handling logout
app.post('/api/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            res.status(500).json({ success: false, message: 'Error logging out' });
        } else {
            res.json({ success: true, message: 'Logged out successfully' });
        }
    });
});

// Return current session user info
app.get('/api/me', (req, res) => {
    if (req.session && req.session.authenticated) {
        const user = req.session.user || {};
        const withRole = { ...user };
        res.json({ authenticated: true, user: withRole });
    } else {
        res.json({ authenticated: false });
    }
});

// Admin login to create an admin session
app.post('/api/admin/login', (req, res) => {
    const { role, password } = req.body || {};
    const allowedRoles = ['admin', 'co'];
    if (!allowedRoles.includes(role)) {
        return res.status(400).json({ success: false, message: 'Invalid role' });
    }
    // Demo credentials: replace with secure check
    const ADMIN_PASS = process.env.ADMIN_PASSWORD || 'admin123';
    const CO_PASS = process.env.CO_PASSWORD || 'co123';
    const ok = (role === 'admin' && password === ADMIN_PASS) || (role === 'co' && password === CO_PASS);
    if (!ok) return res.status(401).json({ success: false, message: 'Invalid credentials' });
    // Set admin-only session flag; do NOT overwrite user login
    req.session.admin = { role, isAdmin: role === 'admin' };
    res.json({ success: true });
});

// Admin session info
app.get('/api/admin/me', (req, res) => {
    const a = req.session && req.session.admin;
    if (a && a.isAdmin) return res.json({ authenticated: true, admin: a });
    return res.json({ authenticated: false });
});

// Admin logout (does not affect user site session)
app.post('/api/admin/logout', (req, res) => {
    if (req.session) req.session.admin = null;
    res.json({ success: true });
});

// Get current user's cart
app.get('/api/cart', async (req, res) => {
    if (!req.session || !req.session.authenticated) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }
    try {
        let carts = {};
        try {
            const raw = await fs.readFile(cartsFile, 'utf8');
            carts = JSON.parse(raw || '{}');
        } catch (e) {
            carts = {};
        }
        const email = req.session.user && req.session.user.email;
        const cart = (email && carts[email]) ? carts[email] : [];
        res.json({ success: true, cart });
    } catch (err) {
        console.error('Error reading cart', err);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

// Save current user's cart (replace)
app.post('/api/cart', async (req, res) => {
    if (!req.session || !req.session.authenticated) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }
    const { cart } = req.body;
    if (!Array.isArray(cart)) return res.status(400).json({ success: false, message: 'Invalid cart' });
    try {
        let carts = {};
        try {
            const raw = await fs.readFile(cartsFile, 'utf8');
            carts = JSON.parse(raw || '{}');
        } catch (e) {
            carts = {};
        }
        const email = req.session.user && req.session.user.email;
        if (!email) return res.status(400).json({ success: false, message: 'Invalid session user' });
        carts[email] = cart;
        await fs.writeFile(cartsFile, JSON.stringify(carts, null, 2), 'utf8');
        res.json({ success: true });
    } catch (err) {
        console.error('Error saving cart', err);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

// Start the server
app.listen(port, '0.0.0.0', () => {
    console.log(`Server is running on http://localhost:${port}`);
});
