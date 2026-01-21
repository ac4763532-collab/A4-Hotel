
// ------------------ VEG SECTION ------------------

const vegCardList = document.querySelector('.dises');
const cart_list = document.querySelector('.cart_list');
const total_bill = document.querySelector('.total_bill');
let vegProductList = [];
let cartproduct = [];
let isAuthenticated = false;
let currentUser = null;

// Show a temporary banner and reveal the login form when an auth-required action is attempted
function showLoginRequiredMessage(text = 'Please login to continue.') {
    // Reveal login form if present
    const form = document.getElementById('loginForm');
    if (form) form.style.display = 'block';

    // Choose container (cart tab if available)
    const container = document.querySelector('.cart_tap') || document.body;
    let banner = document.getElementById('loginRequiredBanner');
    if (banner) {
        banner.textContent = text;
        if (banner._timeout) clearTimeout(banner._timeout);
    } else {
        banner = document.createElement('div');
        banner.id = 'loginRequiredBanner';
        banner.textContent = text;
        Object.assign(banner.style, {
            background: '#fff3cd',
            color: '#856404',
            padding: '10px 14px',
            border: '1px solid #ffeeba',
            borderRadius: '4px',
            margin: '8px 12px',
            boxShadow: '0 1px 4px rgba(0,0,0,0.08)',
            fontWeight: '600',
            zIndex: 9999
        });
        if (container && container.insertBefore) container.insertBefore(banner, container.firstChild);
        else document.body.insertBefore(banner, document.body.firstChild);
    }

    // Auto remove after a few seconds
    banner._timeout = setTimeout(() => {
        if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
    }, 4000);
}

//---------login page-------------------------
 document.querySelector('.login-btn').addEventListener('click', function () {
      const form = document.getElementById('loginForm');
      form.style.display = form.style.display === 'none' ? 'block' : 'none';
    });

    function handleLogin() {
            const email = document.getElementById('email').value.trim();
            const password = document.getElementById('password').value.trim();
            const message = document.getElementById('loginMessage');

            if (!email || !password) {
                message.textContent = 'Please enter both email and password.';
                message.style.color = 'red';
                return;
            }

            // Send login request to backend
            fetch('/api/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password })
            })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    message.textContent = data.message;
                    message.style.color = 'green';
                    // redirect to index (server will allow access after session set)
                    setTimeout(() => { window.location.href = data.redirect || '/index.html'; }, 800);
                } else {
                    message.textContent = data.message || 'Login failed';
                    message.style.color = 'red';
                }
            })
            .catch(err => {
                console.error('Login error', err);
                message.textContent = 'An error occurred. Please try again.';
                message.style.color = 'red';
            });
    }

//------table number update
function displayNumber() {
    const inputEl = document.getElementById("numberInput");
    const input = inputEl ? inputEl.value : '';
    const output = document.getElementById("output");

    if (input === "" || Number(input) < 0 || Number(input) > 50) {
        if (output) output.innerHTML = "Please enter a number between 0 and 50.";
    } else {
        if (output) output.innerHTML = `Your tabel number: <strong>${input}</strong>`;
        try { localStorage.setItem('tableNo', String(input)); } catch(_) {}
    }
    // Update cart tab display/state whenever table number changes
    updateCartTabTableNumber();
}

function updateCartTabTableNumber() {
    const cartTap = document.querySelector('.cart_tap');
    if (!cartTap) return;

    // Ensure an area to show the table info exists
    let info = document.getElementById('cartTableInfo');
    if (!info) {
        info = document.createElement('div');
        info.id = 'cartTableInfo';
        info.style.margin = '8px 0';
        info.style.fontWeight = '600';
        const header = cartTap.querySelector('h2');
        if (header && header.nextSibling) {
            header.parentNode.insertBefore(info, header.nextSibling);
        } else if (header) {
            header.parentNode.appendChild(info);
        } else {
            cartTap.insertBefore(info, cartTap.firstChild);
        }
    }

    const inputEl = document.getElementById('numberInput');
    const tableVal = inputEl ? inputEl.value.trim() : '';
    const orderBtn = document.getElementById('order_btn');

    if (!tableVal || tableVal === '' || Number(tableVal) < 0 || Number(tableVal) > 50) {
        info.textContent = 'Table number: (required)';
        info.style.color = 'crimson';
        if (orderBtn) {
            orderBtn.classList.add('disabled');
            orderBtn.dataset.disabled = 'true';
        }
    } else {
        info.textContent = `Table number: ${tableVal}`;
        info.style.color = '#000';
        if (orderBtn) {
            orderBtn.classList.remove('disabled');
            delete orderBtn.dataset.disabled;
        }
    }
}

// Check authentication and update login button if logged in
async function checkAuth() {
    try {
        const res = await fetch('/api/me');
        if (!res.ok) return;
        const data = await res.json();
        if (data.authenticated) {
            isAuthenticated = true;
            currentUser = data.user || {};
            const loginBtn = document.querySelector('.log_in_btn');
            if (loginBtn) {
                const icon = loginBtn.querySelector('i');
                const label = loginBtn.querySelector('h3');
                if (icon) {
                    // Change icon to a user
                    icon.className = 'fa-solid fa-user';
                }
                if (label) {
                    label.textContent = currentUser.firstName || (currentUser.email ? currentUser.email.split('@')[0] : 'Account');
                }

                // Change click to logout confirmation
                loginBtn.addEventListener('click', async (e) => {
                    e.preventDefault();
                    if (confirm('Do you want to log out?')) {
                        try {
                            await fetch('/api/logout', { method: 'POST' });
                            window.location.reload();
                        } catch (err) {
                            console.error('Logout failed', err);
                        }
                    }
                });
            }
            // load saved cart for user
            loadCartFromServer();
        }
    } catch (err) {
        console.error('Failed to check auth', err);
    }
}

// Run auth check on load
checkAuth();

// If page opened with #login, open the login form
window.addEventListener('DOMContentLoaded', () => {
    if (location.hash === '#login') {
        const form = document.getElementById('loginForm');
        if (form) {
            form.style.display = 'block';
            // clear hash to avoid reopening on reload
            history.replaceState(null, '', location.pathname + location.search);
        }
    }
    // restore saved table number
    try {
        const savedTbl = localStorage.getItem('tableNo');
        if (savedTbl) {
            const inputEl = document.getElementById('numberInput');
            if (inputEl) {
                inputEl.value = savedTbl;
                const output = document.getElementById('output');
                if (output) output.innerHTML = `Your tabel number: <strong>${savedTbl}</strong>`;
            }
        }
    } catch(_) {}
    updateCartTabTableNumber();
});

function updateCartSummary() {
    // Compute totals from cartproduct (source of truth)
    let total = 0;
    let totalItems = 0;
    cartproduct.forEach(p => {
        const q = p.quantity || 1;
        total += (p.price || 0) * q;
        totalItems += q;
    });
    if (total_bill) {
        total_bill.textContent = `${total.toFixed(2)} RS`;
    }
    const cartValue = document.querySelector('.cart-value');
    if (cartValue) cartValue.textContent = totalItems;
}

//-------------show items on menu---------
const vegShowCards = () => {
    vegCardList.innerHTML = '';

    vegProductList.forEach(product => {
        const orderCard = document.createElement('div');
        orderCard.classList.add('item');

        orderCard.innerHTML = `
            <img src="${product.image}" alt="${product.name}" class="veg-product" />
            <h2 class="veg-name-product">${product.name}</h2>
            <p class="veg-rate">Rs: ${product.price}RS</p>
            <button class="add_cart_btn">Add to cart</button>
        `;

        vegCardList.appendChild(orderCard);
        const add_cart_btn = orderCard.querySelector('.add_cart_btn');
        add_cart_btn.addEventListener('click', (e) => {
            e.preventDefault();
            add_cart_item(product)


                ;

        });
    });
};

// This function is correctly defined globally and will be reused for both veg and non-veg
const add_cart_item = (product) => {
    // Require login before adding to cart
    if (!isAuthenticated) {
        const form = document.getElementById('loginForm');
        if (form) form.style.display = 'block';
        showLoginRequiredMessage('Please login to add items to your cart.');
        return;
    }
    // Build cart item object with quantity
    const existproduct = cartproduct.find(a => a.id === product.id);
    if (existproduct) {
        alert('Item is already in cart. Use + to increase quantity.');
        return;
    }
    const cartItem = Object.assign({}, product, { quantity: 1 });
    cartproduct.push(cartItem);
    renderCartItem(cartItem);
    updateCartSummary();
    // persist
    saveCartToServer();
};

// Render a cart item element and wire its controls
function renderCartItem(item) {
    const cart_item = document.createElement('div');
    cart_item.classList.add('cart_item');
    cart_item.dataset.id = item.id;
    cart_item.innerHTML = `
    <div class="cart_img">
        <img src="${item.image}" alt="">
    </div>
    <div class="cart_item_name">
        <h4>${item.name}</h4>
        <h4 class="cart_bill">${item.price * item.quantity}RS</h4>
    </div>
    <div class="quntity_btn">
        <a href="#" class="minus">
            <i class="fa-solid fa-minus"></i>
        </a>
        <h4 class="quntity-more">${item.quantity}</h4>
        <a href="#" class="plus">
            <i class="fa-solid fa-plus"></i>
        </a>
    </div>
    `;
    // Insert item before the wrapper that contains the totals block so the total stays at the bottom
    const totalsWrapper = cart_list.querySelector('.cart_total')?.parentElement || null;
    if (totalsWrapper) {
        cart_list.insertBefore(cart_item, totalsWrapper);
    } else {
        cart_list.appendChild(cart_item);
    }

    const plusbtn = cart_item.querySelector('.plus');
    const minusbtn = cart_item.querySelector('.minus');
    const qtyEl = cart_item.querySelector('.quntity-more');
    const billEl = cart_item.querySelector('.cart_bill');

    plusbtn.addEventListener('click', (e) => {
        e.preventDefault();
        item.quantity = (item.quantity || 1) + 1;
        qtyEl.textContent = item.quantity;
        billEl.textContent = `${(item.price * item.quantity)}RS`;
        updateCartSummary();
        saveCartToServer();
    });

    minusbtn.addEventListener('click', (e) => {
        e.preventDefault();
        if ((item.quantity || 1) > 1) {
            item.quantity = item.quantity - 1;
            qtyEl.textContent = item.quantity;
            billEl.textContent = `${(item.price * item.quantity)}RS`;
            updateCartSummary();
            saveCartToServer();
        } else {
            // remove
            cart_item.remove();
            cartproduct = cartproduct.filter(p => p.id !== item.id);
            updateCartSummary();
            saveCartToServer();
        }
    });
}

// Save cart to server (replace)
async function saveCartToServer() {
    if (!isAuthenticated) return;
    try {
        await fetch('/api/cart', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cart: cartproduct })
        });
    } catch (err) {
        console.error('Failed to save cart', err);
    }
}

// Load cart from server for authenticated user
async function loadCartFromServer() {
    if (!isAuthenticated) return;
    try {
        const res = await fetch('/api/cart');
        if (!res.ok) return;
        const data = await res.json();
        if (data.success && Array.isArray(data.cart)) {
            cartproduct = data.cart;
            // render items
            // Only remove existing cart item elements, preserve totals section
            cart_list.querySelectorAll('.cart_item').forEach(el => el.remove());
            cartproduct.forEach(item => renderCartItem(item));
            updateCartSummary();
        }
    } catch (err) {
        console.error('Failed to load cart', err);
    }
}
//fetch data from json file
const vegInitApp = () => {
    fetch('/api/veg-products')
        .then(async response => {
            // If server redirected to HTML signin page, treat as unauthorized
            const ct = response.headers.get('content-type') || '';
            if (!response.ok || ct.includes('text/html')) {
                throw new Error('unauthorized');
            }
            return response.json();
        })
        .then(data => {
            vegProductList = data;
            vegShowCards();
        })
        .catch(error => {
            console.error('Error loading veg products:', error);
            // show login form if not authenticated
            if (error.message === 'unauthorized') {
                const form = document.getElementById('loginForm');
                if (form) form.style.display = 'block';
                showLoginRequiredMessage('Please login to view products and order.');
            }
        });
};

vegInitApp();


// ------------------ NON-VEG SECTION ------------------

const nonVegCardList = document.querySelector('.dises2');
let nonVegProductList = [];

const nonvegShowCards = () => {
    nonVegCardList.innerHTML = '';

    nonVegProductList.forEach(product => {
        const orderCard = document.createElement('div');
        orderCard.classList.add('item');

        orderCard.innerHTML = `
            <img src="${product.image}" alt="${product.name}" class="nonveg-product" />
            <h2 class="nonveg-name-product">${product.name}</h2>
            <p class="nonveg-rate">Rs: ${product.price}RS</p>
            <button class="add_cart_btn_nonveg">Add to cart</button> 
        `;

        nonVegCardList.appendChild(orderCard);


        const add_cart_btn = orderCard.querySelector('.add_cart_btn_nonveg');


        add_cart_btn.addEventListener('click', (e) => {
            e.preventDefault();
            add_cart_item(product);
        });


    });
};

const nonvegInitApp = () => {
    fetch('/api/nonveg-products')
        .then(async response => {
            const ct = response.headers.get('content-type') || '';
            if (!response.ok || ct.includes('text/html')) {
                throw new Error('unauthorized');
            }
            return response.json();
        })
        .then(data => {
            nonVegProductList = data;
            nonvegShowCards();
        })
        .catch(error => {
            console.error('Error loading non-veg products:', error);
            if (error.message === 'unauthorized') {
                const form = document.getElementById('loginForm');
                if (form) form.style.display = 'block';
                showLoginRequiredMessage('Please login to view products and order.');
            }
        });
};

nonvegInitApp();

//----------------cart-tap------------------
const cart_btn = document.querySelector('.cart_btn');
const cart_tap = document.querySelector('.cart_tap');
const close_btn = document.querySelector('.close_btn');

// When opening cart tab, ensure table number is shown and order button enabled/disabled
if (cart_btn) {
    cart_btn.addEventListener('click', () => {
        if (cart_tap) cart_tap.classList.add('cart_tap_activa');
        updateCartTabTableNumber();
        updateCartSummary();
    });
}
if (close_btn) {
    close_btn.addEventListener('click', () => cart_tap && cart_tap.classList.remove('cart_tap_activa'));
}

//-------------------print the bill-------------------------------

const orderbtn = document.querySelector(".order_btn");
orderbtn.addEventListener("click", async (e) => {
    e.preventDefault();
    if (!isAuthenticated) {
        const form = document.getElementById('loginForm');
        if (form) form.style.display = 'block';
        showLoginRequiredMessage('Please login to place an order.');
        return;
    }

    // Ensure we have items
    if (!cartproduct || cartproduct.length === 0) {
        alert('Your cart is empty. Add items before checkout.');
        return;
    }

    // Build minimal payload for temp order
    const tableNo = document.getElementById('numberInput')?.value || '';
    if (tableNo === '' || Number(tableNo) < 0 || Number(tableNo) > 50) {
        alert('Please enter a valid table number (0–50).');
        return;
    }

    try {
        await fetch('/api/temp-order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                tableNo,
                items: cartproduct.map(it => ({ id: it.id, name: it.name, price: it.price, quantity: it.quantity }))
            })
        });
        alert('Order sent to kitchen.');
        // Optionally clear cart after sending to kitchen
        cartproduct = [];
        cart_list.querySelectorAll('.cart_item').forEach(el => el.remove());
        updateCartSummary();
        saveCartToServer();
        // Close cart panel
        const cart_tap = document.querySelector('.cart_tap');
        cart_tap && cart_tap.classList.remove('cart_tap_activa');
        // Stay on the same page (do not redirect to Orders page)
    } catch (err) {
        console.error('Failed to save temp order', err);
        alert('Failed to send order to kitchen.');
    }
});

// Final Bill: create order, persist payload for fallback, redirect to bills page for auto-download
document.querySelectorAll('.final_bill_btn').forEach((__finalBillEl)=>{
__finalBillEl.addEventListener('click', async (e) => {
e.preventDefault();
const tableNo = (document.getElementById('numberInput')?.value || localStorage.getItem('tableNo') || '');
if (tableNo === '' || Number(tableNo) < 0 || Number(tableNo) > 50) {
alert('Please enter a valid table number (0–50) before Final Bill.');
return;
}
// Navigate to payment options page, carry table number
window.location.href = '/payment.html?tableNo=' + encodeURIComponent(tableNo);
});
});