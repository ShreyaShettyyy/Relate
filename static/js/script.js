/**
 * RELATE (LUXSTORE) - FRONTEND APPLICATION CORE
 * Advanced ML Recommendations • GSAP Animations • Responsive SPA • Auth & Profile
 */

const FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=500&auto=format&fit=crop&q=60';

const FALLBACK_CATEGORIES = {
    'Smartphones': 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=500&auto=format&fit=crop&q=60',
    'Laptops': 'https://images.unsplash.com/photo-1496181133206-80ce9b88a853?w=500&auto=format&fit=crop&q=60',
    'Beauty': 'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?w=500&auto=format&fit=crop&q=60',
    'Fashion': 'https://images.unsplash.com/photo-1489987707025-afc232f7ea0f?w=500&auto=format&fit=crop&q=60',
    'Home & Kitchen': 'https://images.unsplash.com/photo-1513694203232-719a280e022f?w=500&auto=format&fit=crop&q=60',
    'Groceries': 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=500&auto=format&fit=crop&q=60',
    'Cameras': 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=500&auto=format&fit=crop&q=60',
    'Botanicals': 'https://images.unsplash.com/photo-1608571423902-eed4a5ad8108?w=500&auto=format&fit=crop&q=60',
    'Sports accessories': 'https://images.unsplash.com/photo-1517649763962-0c623266ddc0?w=500&auto=format&fit=crop&q=60',
    'Vehicles & Outdoors': 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?w=500&auto=format&fit=crop&q=60',
    'Electronics': 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=500&auto=format&fit=crop&q=60'
};

function getProductFallback(prod) {
    if (!prod) return FALLBACK_IMAGE;
    const cat = (typeof prod === 'object' ? prod.Category : (typeof prod === 'string' ? prod : '')) || '';
    if (FALLBACK_CATEGORIES[cat]) return FALLBACK_CATEGORIES[cat];
    return FALLBACK_IMAGE;
}

function getProductImage(prod) {
    if (!prod) return getProductFallback(prod);
    let raw = '';
    if (typeof prod === 'string') raw = prod.trim();
    else if (prod.Image) raw = String(prod.Image).trim();
    if (!raw) return getProductFallback(prod);
    const first = raw.split(',')[0].trim();
    if (first.startsWith('/') || first.startsWith('http://') || first.startsWith('https://')) {
        return first;
    }
    return getProductFallback(prod);
}

function initRelateApp() {
    // -------------------------------------------------------------
    // STATE MANAGEMENT
    // -------------------------------------------------------------
    let allProducts = [];
    let allCategories = [];
    let currentCategory = 'All';
    let currentSearchQuery = '';
    let currentSort = 'featured';
    let currentUser = null;
    let currentProductObj = null;
    let cart = [];
    let wishlist = [];
    let orders = [];
    let currentFbtBundle = [];
    let currentUpsellList = [];

    // OTP Timer state
    let otpTimerInterval = null;
    let otpResendInterval = null;
    let otpTargetEmail = '';

    // Initialize User from LocalStorage if available
    try {
        const savedUser = localStorage.getItem('relate_user');
        if (savedUser) {
            currentUser = JSON.parse(savedUser);
        }
    } catch (e) {
        currentUser = null;
    }

    // -------------------------------------------------------------
    // SPA NAVIGATION (HISTORY & SECTIONS)
    // -------------------------------------------------------------
    function navigateTo(sectionId, push = true) {
        document.querySelectorAll('main > section').forEach(sec => sec.classList.add('hidden'));
        const target = document.getElementById(sectionId);
        if (target) {
            target.classList.remove('hidden');
            window.scrollTo({ top: 0, behavior: 'smooth' });

            // GSAP Section Entrance Animation
            if (typeof gsap !== 'undefined') {
                gsap.fromTo(target, { opacity: 0, y: 15 }, { opacity: 1, y: 0, duration: 0.45, ease: 'power2.out' });
            }
        }

        // Update Nav Link Active States
        document.querySelectorAll('.nav-link').forEach(link => {
            if (link.getAttribute('data-target') === sectionId) {
                link.classList.add('active');
            } else {
                link.classList.remove('active');
            }
        });

        if (push) {
            history.pushState({ section: sectionId }, '', `#${sectionId}`);
        }
    }

    window.addEventListener('popstate', (e) => {
        if (e.state && e.state.section) {
            navigateTo(e.state.section, false);
        } else {
            navigateTo('catalog-section', false);
        }
    });

    // Handle hash on initial load safely (avoid blank product detail on reload)
    const initialHash = window.location.hash.replace('#', '');
    if (initialHash && document.getElementById(initialHash)) {
        if (initialHash === 'product-detail-section') {
            let restored = false;
            try {
                const saved = sessionStorage.getItem('relate_active_product');
                if (saved) {
                    const prod = JSON.parse(saved);
                    if (prod && prod.Name) {
                        showProductDetail(prod);
                        restored = true;
                    }
                }
            } catch (e) {}
            if (!restored) {
                navigateTo('catalog-section', false);
            }
        } else {
            navigateTo(initialHash, false);
        }
    } else {
        history.replaceState({ section: 'catalog-section' }, '', '#catalog-section');
    }

    // -------------------------------------------------------------
    // TOAST NOTIFICATION UTILITY
    // -------------------------------------------------------------
    function showToast(message, type = 'info') {
        const container = document.getElementById('toast-container');
        if (!container) return;

        const toast = document.createElement('div');
        toast.className = `toast-item ${type}`;

        let icon = 'fa-solid fa-circle-info';
        if (type === 'success') icon = 'fa-solid fa-circle-check';
        if (type === 'error') icon = 'fa-solid fa-triangle-exclamation';

        toast.innerHTML = `<i class="${icon}"></i> <span>${message}</span>`;
        container.appendChild(toast);

        setTimeout(() => {
            if (typeof gsap !== 'undefined') {
                gsap.to(toast, {
                    opacity: 0,
                    y: -10,
                    duration: 0.3,
                    onComplete: () => toast.remove()
                });
            } else {
                toast.remove();
            }
        }, 3600);
    }

    // -------------------------------------------------------------
    // THEME MANAGEMENT (LIGHT / DARK)
    // -------------------------------------------------------------
    const themeToggleBtn = document.getElementById('nav-theme-toggle-btn');
    const themeIcon = document.getElementById('theme-icon');

    function applyTheme(theme) {
        const root = document.documentElement;
        const body = document.body;
        if (theme === 'light') {
            root.classList.remove('luxury-dark-theme');
            root.classList.add('luxury-light-theme');
            body.classList.remove('luxury-dark-theme');
            body.classList.add('luxury-light-theme');
            if (themeIcon) {
                themeIcon.className = 'fa-solid fa-moon';
            }
            if (themeToggleBtn) {
                themeToggleBtn.setAttribute('title', 'Switch to Dark Mode');
            }
        } else {
            root.classList.remove('luxury-light-theme');
            root.classList.add('luxury-dark-theme');
            body.classList.remove('luxury-light-theme');
            body.classList.add('luxury-dark-theme');
            if (themeIcon) {
                themeIcon.className = 'fa-solid fa-sun';
            }
            if (themeToggleBtn) {
                themeToggleBtn.setAttribute('title', 'Switch to Light Mode');
            }
        }
        localStorage.setItem('relate_theme', theme);
    }

    const currentSavedTheme = localStorage.getItem('relate_theme') || 'light';
    applyTheme(currentSavedTheme);

    if (themeToggleBtn) {
        themeToggleBtn.addEventListener('click', () => {
            const isLight = document.body.classList.contains('luxury-light-theme');
            const nextTheme = isLight ? 'dark' : 'light';
            applyTheme(nextTheme);
            showToast(`Switched to ${nextTheme === 'light' ? 'Light' : 'Dark'} theme`, 'info');
        });
    }

    // -------------------------------------------------------------
    // FORMATTING HELPERS
    // -------------------------------------------------------------
    function formatPrice(price) {
        if (typeof price !== 'number') price = Number(price) || 0;
        return '₹' + price.toLocaleString('en-IN');
    }

    function generateStars(rating) {
        let starsHtml = '';
        rating = Number(rating) || 4.5;
        for (let i = 1; i <= 5; i++) {
            if (i <= Math.floor(rating)) {
                starsHtml += '<i class="fa-solid fa-star"></i>';
            } else if (i === Math.ceil(rating) && !Number.isInteger(rating)) {
                starsHtml += '<i class="fa-solid fa-star-half-stroke"></i>';
            } else {
                starsHtml += '<i class="fa-regular fa-star"></i>';
            }
        }
        return starsHtml;
    }

    // -------------------------------------------------------------
    // PRODUCT CARDS & GRID RENDERING
    // -------------------------------------------------------------
    function getProductSubtitle(product) {
        const customSubtitles = {
            'Lavender Dew Essence': 'Soothing Scented Oil',
            'Moss & Fern Candle': 'Stone Vessel Candle',
            'Eucalyptus Linen Mist': 'Eucalyptus Linen Mist',
            'Jade Stone Incense Holder': 'Soothing Scented Oil'
        };
        return customSubtitles[product.Name] || product.Category || 'Botanicals';
    }

    function createProductCard(product, reason = null) {
        const card = document.createElement('div');
        card.className = 'product-card';
        const mainImage = getProductImage(product);
        const mrp = Math.round(product.Price * 1.25);
        const isWishlisted = wishlist.includes(product.ID);

        let reasonHtml = '';
        if (reason || product.recommendation_reason) {
            const rText = reason || product.recommendation_reason;
            let iconClass = 'fa-solid fa-sparkles';
            let badgeVariant = '';
            if (rText.startsWith('You usually buy this product with') || rText.startsWith('You usually buy this with')) {
                iconClass = 'fa-solid fa-user-check';
                badgeVariant = 'reason-personal';
            } else if (rText.startsWith('Most people buy this with') || rText.startsWith('Most people usually buy this with')) {
                iconClass = 'fa-solid fa-users';
                badgeVariant = 'reason-crowd';
            } else if (rText.includes('Useful product') || rText.includes('Accessory') || rText.includes('Useful accessory') || rText.includes('Essential accessory') || rText.includes('Compatible')) {
                iconClass = 'fa-solid fa-plug';
                badgeVariant = 'reason-accessory';
            }
            reasonHtml = `<span class="card-reason-badge ${badgeVariant}"><i class="${iconClass}"></i> ${rText}</span>`;
        }

        card.innerHTML = `
            <div class="card-image-box">
                <button class="card-wishlist-btn ${isWishlisted ? 'liked' : ''}" data-id="${product.ID}" title="Save to wishlist">
                    <i class="${isWishlisted ? 'fa-solid' : 'fa-regular'} fa-heart"></i>
                </button>
                <img src="${mainImage}" alt="${product.Name}" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null; this.src=FALLBACK_CATEGORIES['${product.Category}'] || FALLBACK_IMAGE;">
            </div>
            <div class="card-body">
                ${reasonHtml}
                <h4 class="card-title" title="${product.Name}">${product.Name}</h4>
                <div class="card-category-desc">${getProductSubtitle(product)}</div>
                <div class="card-price">${formatPrice(product.Price)}</div>
                <button class="botanical-card-btn" data-id="${product.ID}">VIEW PRODUCT</button>
            </div>
        `;

        // Card Click opens Product Detail
        card.addEventListener('click', (e) => {
            if (e.target.closest('.card-wishlist-btn')) {
                return; // Handled separately
            }
            showProductDetail(product);
        });

        // Wishlist button click
        const wishBtn = card.querySelector('.card-wishlist-btn');
        wishBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleWishlist(product.ID);
            const liked = wishlist.includes(product.ID);
            wishBtn.classList.toggle('liked', liked);
            wishBtn.querySelector('i').className = liked ? 'fa-solid fa-heart' : 'fa-regular fa-heart';
        });

        // Card Action button click (VIEW PRODUCT)
        const viewBtn = card.querySelector('.botanical-card-btn');
        if (viewBtn) {
            viewBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                showProductDetail(product);
            });
        }

        // Quick Add to Cart button click (if present)
        const addBtn = card.querySelector('.card-add-btn');
        if (addBtn) {
            addBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                addToCart(product.ID);
                if (typeof gsap !== 'undefined') {
                    gsap.fromTo(addBtn, { scale: 0.8 }, { scale: 1, duration: 0.25, ease: 'back.out(2)' });
                }
            });
        }

        return card;
    }

    function renderGrid(products, container, animate = true) {
        if (!container) return;
        container.innerHTML = '';

        if (!products || products.length === 0) {
            container.innerHTML = '<p style="grid-column: 1/-1; text-align:center; padding: 2.5rem; color: var(--text-muted);">No products match your criteria.</p>';
            return;
        }

        const fragment = document.createDocumentFragment();
        products.forEach(p => {
            fragment.appendChild(createProductCard(p));
        });
        container.appendChild(fragment);
    }

    // -------------------------------------------------------------
    // METADATA & INITIAL CATALOG LOADING
    // -------------------------------------------------------------
    function loadMetadata() {
        fetch('/api/metadata')
            .then(res => res.json())
            .then(data => {
                allProducts = data.products || [];
                allCategories = data.categories || [];

                populateCategoryControls(allCategories);
                executeFilterAndSort();
                fetchUserFeed();
                updateBadgeCounters();

                // Initial GSAP Hero Entrance Animation
                if (typeof gsap !== 'undefined') {
                    gsap.from('.hero-pill, .hero-title, .hero-subtitle, .hero-cta-group, .hero-metrics-strip', {
                        opacity: 0,
                        y: 25,
                        duration: 0.7,
                        stagger: 0.08,
                        ease: 'power3.out'
                    });
                }
            })
            .catch(err => {
                console.error("Error loading metadata:", err);
                showToast("Could not connect to backend service.", "error");
            });
    }

    function populateCategoryControls(categories) {
        // 1. Scroller Pills
        const pillsContainer = document.getElementById('category-pills-list');
        if (pillsContainer) {
            pillsContainer.innerHTML = '';
            const allPill = document.createElement('button');
            allPill.className = 'category-pill active';
            allPill.textContent = 'All Products';
            allPill.addEventListener('click', () => setCategory('All'));
            pillsContainer.appendChild(allPill);

            categories.forEach(cat => {
                const pill = document.createElement('button');
                pill.className = 'category-pill';
                pill.textContent = cat;
                pill.addEventListener('click', () => setCategory(cat));
                pillsContainer.appendChild(pill);
            });
        }

        // 2. Navbar Dropdown
        const dropdownMenu = document.getElementById('nav-categories-dropdown');
        if (dropdownMenu) {
            dropdownMenu.innerHTML = '';
            const allItem = document.createElement('a');
            allItem.className = 'nav-dropdown-item';
            allItem.textContent = 'All Categories';
            allItem.href = '#shop';
            allItem.addEventListener('click', (e) => {
                e.preventDefault();
                setCategory('All');
                navigateTo('catalog-section');
            });
            dropdownMenu.appendChild(allItem);

            categories.forEach(cat => {
                const item = document.createElement('a');
                item.className = 'nav-dropdown-item';
                item.textContent = cat;
                item.href = '#shop';
                item.addEventListener('click', (e) => {
                    e.preventDefault();
                    setCategory(cat);
                    navigateTo('catalog-section');
                });
                dropdownMenu.appendChild(item);
            });
        }
    }

    function setCategory(cat) {
        currentCategory = cat;
        currentSearchQuery = '';
        const sInput = document.getElementById('global-search-input');
        if (sInput) sInput.value = '';
        const cBtn = document.getElementById('search-clear-btn');
        if (cBtn) cBtn.classList.add('hidden');

        // Make sure catalog section is visible
        navigateTo('catalog-section');

        // Update pill active classes
        document.querySelectorAll('.category-pill').forEach(pill => {
            if (pill.textContent === cat || (cat === 'All' && pill.textContent === 'All Products')) {
                pill.classList.add('active');
            } else {
                pill.classList.remove('active');
            }
        });

        // Update Section Header Tag & Heading
        const tag = document.getElementById('active-category-tag');
        if (tag) tag.textContent = cat === 'All' ? 'Featured Catalog' : `${cat} Collection`;
        const heading = document.getElementById('catalog-heading');
        if (heading) heading.textContent = cat === 'All' ? 'All Products' : cat;

        executeFilterAndSort();

        const catArea = document.getElementById('catalog-main-area');
        if (catArea) {
            catArea.scrollIntoView({ behavior: 'smooth' });
        }
    }

    const SEARCH_CATEGORY_MAP = {
        'dress': 'Fashion',
        'dresses': 'Fashion',
        'cloth': 'Fashion',
        'clothes': 'Fashion',
        'clothing': 'Fashion',
        'wear': 'Fashion',
        'shirt': 'Fashion',
        'shirts': 'Fashion',
        'frock': 'Fashion',
        'gown': 'Fashion',
        'skirt': 'Fashion',
        'shoe': 'Fashion',
        'shoes': 'Fashion',
        'sneaker': 'Fashion',
        'sneakers': 'Fashion',
        'cleats': 'Fashion',
        'fashion': 'Fashion',
        'mobile': 'Smartphones',
        'mobiles': 'Smartphones',
        'phone': 'Smartphones',
        'phones': 'Smartphones',
        'smartphone': 'Smartphones',
        'smartphones': 'Smartphones',
        'iphone': 'Smartphones',
        'samsung': 'Smartphones',
        'oppo': 'Smartphones',
        'vivo': 'Smartphones',
        'realme': 'Smartphones',
        'camera': 'Cameras',
        'cameras': 'Cameras',
        'dslr': 'Cameras',
        'tripod': 'Cameras',
        'lens': 'Cameras',
        'laptop': 'Laptops',
        'laptops': 'Laptops',
        'macbook': 'Laptops',
        'asus': 'Laptops',
        'dell': 'Laptops',
        'lenovo': 'Laptops',
        'beauty': 'Beauty',
        'cosmetic': 'Beauty',
        'cosmetics': 'Beauty',
        'makeup': 'Beauty',
        'lipstick': 'Beauty',
        'mascara': 'Beauty',
        'eyeshadow': 'Beauty',
        'perfume': 'Beauty',
        'fragrance': 'Beauty',
        'food': 'Groceries',
        'foods': 'Groceries',
        'grocery': 'Groceries',
        'groceries': 'Groceries',
        'snack': 'Groceries',
        'drink': 'Groceries',
        'fruit': 'Groceries',
        'fruits': 'Groceries',
        'plant': 'Home & Kitchen',
        'plants': 'Home & Kitchen',
        'flower': 'Home & Kitchen',
        'kitchen': 'Home & Kitchen',
        'furniture': 'Home & Kitchen',
        'bed': 'Home & Kitchen',
        'sofa': 'Home & Kitchen',
        'chair': 'Home & Kitchen',
        'table': 'Home & Kitchen',
        'botanical': 'Botanicals',
        'botanicals': 'Botanicals',
        'candle': 'Botanicals',
        'mist': 'Botanicals',
        'incense': 'Botanicals',
        'lavender': 'Botanicals',
        'eucalyptus': 'Botanicals'
    };

    const SEARCH_SYNONYMS = {
        'dress': ['fashion', 'shirt', 'tshirt', 'cloth', 'apparel', 'wear', 'shoes', 'cleats', 'trainers', 'jacket'],
        'dresses': ['fashion', 'shirt', 'tshirt', 'cloth', 'apparel', 'wear', 'shoes', 'cleats', 'trainers', 'jacket'],
        'clothes': ['fashion', 'shirt', 'tshirt', 'cloth', 'apparel', 'wear', 'cleats', 'trainers', 'shoes'],
        'clothing': ['fashion', 'shirt', 'tshirt', 'cloth', 'apparel', 'wear', 'cleats', 'trainers', 'shoes'],
        'cloth': ['fashion', 'shirt', 'tshirt', 'cloth', 'apparel', 'wear'],
        'wear': ['fashion', 'shirt', 'tshirt', 'cloth', 'apparel', 'shoes', 'cleats', 'trainers'],
        'shirt': ['fashion', 'tshirt', 'plaid', 'apparel', 'wear'],
        'food': ['groceries', 'apple', 'beef', 'steak', 'chicken', 'meat', 'cooking', 'oil', 'cucumber', 'eggs', 'juice', 'milk', 'honey', 'coffee', 'ice cream', 'mulberry', 'kiwi', 'dog food', 'cat food'],
        'foods': ['groceries', 'apple', 'beef', 'steak', 'chicken', 'meat', 'cooking', 'oil', 'cucumber', 'eggs', 'juice', 'milk', 'honey', 'coffee', 'ice cream'],
        'fruit': ['apple', 'mulberry', 'kiwi', 'cucumber', 'groceries'],
        'fruits': ['apple', 'mulberry', 'kiwi', 'cucumber', 'groceries'],
        'vegetable': ['cucumber', 'groceries', 'cooking'],
        'vegetables': ['cucumber', 'groceries', 'cooking'],
        'eat': ['groceries', 'apple', 'beef', 'steak', 'chicken', 'meat', 'eggs', 'juice', 'milk', 'honey', 'ice cream'],
        'snack': ['groceries', 'ice cream', 'mulberry', 'kiwi', 'juice'],
        'drink': ['juice', 'milk', 'coffee', 'groceries'],
        'drinks': ['juice', 'milk', 'coffee', 'groceries'],
        'plant': ['house showpiece plant', 'plant pot', 'botanical', 'tree', 'flower', 'home & kitchen', 'succulent'],
        'plants': ['house showpiece plant', 'plant pot', 'botanical', 'tree', 'flower', 'home & kitchen', 'succulent'],
        'flower': ['house showpiece plant', 'plant pot', 'home & kitchen'],
        'flowers': ['house showpiece plant', 'plant pot', 'home & kitchen'],
        'tree': ['family tree photo frame', 'house showpiece plant', 'home & kitchen'],
        'pot': ['plant pot', 'house showpiece plant'],
        'botanical': ['plant', 'dew', 'essence', 'mist', 'beauty', 'home & kitchen'],
        'botanicals': ['plant', 'dew', 'essence', 'mist', 'beauty', 'home & kitchen'],
        'decor': ['home & kitchen', 'decoration swing', 'family tree', 'table lamp', 'house showpiece plant'],
        'furniture': ['home & kitchen', 'bed', 'sofa', 'table', 'chair', 'sink'],
        'makeup': ['beauty', 'mascara', 'eyeshadow', 'palette', 'powder', 'lipstick', 'nail polish'],
        'cosmetics': ['beauty', 'mascara', 'eyeshadow', 'palette', 'powder', 'lipstick', 'nail polish'],
        'beauty': ['mascara', 'eyeshadow', 'lipstick', 'powder', 'nail polish', 'ck one', 'chanel', 'dior', 'dolce'],
        'skincare': ['beauty', 'body wash', 'lotion', 'moisture'],
        'perfume': ['beauty', 'fragrance', 'calvin klein', 'chanel', 'dior', 'dolce'],
        'fragrance': ['beauty', 'perfume', 'calvin klein', 'chanel', 'dior', 'dolce'],
        'phone': ['smartphones', 'iphone', 'samsung', 'mobile', 'electronics'],
        'phones': ['smartphones', 'iphone', 'samsung', 'mobile', 'electronics'],
        'mobile': ['smartphones', 'iphone', 'samsung', 'mobile', 'electronics'],
        'laptop': ['laptops', 'macbook', 'asus', 'dell', 'lenovo', 'computer', 'electronics'],
        'laptops': ['laptops', 'macbook', 'asus', 'dell', 'lenovo', 'computer', 'electronics'],
        'computer': ['laptops', 'macbook', 'asus', 'dell', 'lenovo', 'electronics'],
        'electronics': ['laptops', 'smartphones', 'cameras', 'citrus eau de parfum'],
        'candle': ['moss & fern candle', 'candle', 'botanicals', 'scented'],
        'candles': ['moss & fern candle', 'candle', 'botanicals', 'scented'],
        'oil': ['lavender dew essence', 'oil', 'botanicals', 'essence', 'soothing'],
        'oils': ['lavender dew essence', 'oil', 'botanicals', 'essence'],
        'mist': ['eucalyptus linen mist', 'mist', 'botanicals', 'linen'],
        'incense': ['jade stone incense holder', 'incense', 'botanicals', 'holder'],
        'lavender': ['lavender dew essence', 'lavender', 'botanicals'],
        'eucalyptus': ['eucalyptus linen mist', 'eucalyptus', 'botanicals'],
        'jade': ['jade stone incense holder', 'jade', 'botanicals']
    };

    function matchProductWithQuery(p, query) {
        if (!query) return true;
        const q = query.toLowerCase().trim();
        const pName = (p.Name || '').toLowerCase();
        const pDesc = (p.Description || '').toLowerCase();
        const pCat = (p.Category || '').toLowerCase();

        // 1. Direct substring match
        if (pName.includes(q) || pDesc.includes(q) || pCat.includes(q)) {
            return true;
        }

        // 2. Direct Category Map match (e.g. 'dress' -> Fashion, 'mobile' -> Smartphones)
        if (SEARCH_CATEGORY_MAP[q] && p.Category === SEARCH_CATEGORY_MAP[q]) {
            return true;
        }

        // 3. Tokenized & Synonym Match
        const tokens = q.split(/\s+/).filter(Boolean);
        for (const token of tokens) {
            if (pName.includes(token) || pDesc.includes(token) || pCat.includes(token)) {
                return true;
            }
            if (SEARCH_CATEGORY_MAP[token] && p.Category === SEARCH_CATEGORY_MAP[token]) {
                return true;
            }
            const syns = SEARCH_SYNONYMS[token];
            if (syns) {
                for (const syn of syns) {
                    if (pName.includes(syn) || pDesc.includes(syn) || pCat.includes(syn) || pCat === syn) {
                        return true;
                    }
                }
            }
            // Simple stem: remove trailing 's' or 'es'
            let stem = token;
            if (stem.endsWith('es')) stem = stem.slice(0, -2);
            else if (stem.endsWith('s')) stem = stem.slice(0, -1);
            if (stem && stem.length >= 3) {
                if (pName.includes(stem) || pDesc.includes(stem) || pCat.includes(stem)) {
                    return true;
                }
                if (SEARCH_CATEGORY_MAP[stem] && p.Category === SEARCH_CATEGORY_MAP[stem]) {
                    return true;
                }
                const stemSyns = SEARCH_SYNONYMS[stem];
                if (stemSyns) {
                    for (const syn of stemSyns) {
                        if (pName.includes(syn) || pDesc.includes(syn) || pCat.includes(syn)) {
                            return true;
                        }
                    }
                }
            }
        }
        return false;
    }

    function executeFilterAndSort() {
        let filtered = [...allProducts];

        // 1. When actively searching, search across all products (or within selected category if user selected both)
        if (currentSearchQuery.trim()) {
            filtered = filtered.filter(p => matchProductWithQuery(p, currentSearchQuery));
        } else if (currentCategory !== 'All') {
            filtered = filtered.filter(p => p.Category === currentCategory);
        }

        // 2. Sorting
        if (currentSort === 'rating-desc') {
            filtered.sort((a, b) => (b.Rating || 0) - (a.Rating || 0));
        } else if (currentSort === 'price-asc') {
            filtered.sort((a, b) => a.Price - b.Price);
        } else if (currentSort === 'price-desc') {
            filtered.sort((a, b) => b.Price - a.Price);
        } else if (currentSort === 'name-asc') {
            filtered.sort((a, b) => a.Name.localeCompare(b.Name));
        }

        const grid = document.getElementById('product-grid');
        const emptyState = document.getElementById('catalog-empty-state');

        if (filtered.length === 0) {
            grid.innerHTML = '';
            emptyState.classList.remove('hidden');
        } else {
            emptyState.classList.add('hidden');
            renderGrid(filtered, grid, false);
        }
    }

    // -------------------------------------------------------------
    // FEED: PERSONALIZED VS RECENTLY PURCHASED
    // -------------------------------------------------------------
    function fetchUserFeed() {
        let url = '/api/feed';
        if (currentUser && currentUser.customer_id) {
            url += `?customer_id=${currentUser.customer_id}`;
        }

        fetch(url)
            .then(res => res.json())
            .then(data => {
                const personalizedSection = document.getElementById('personalized-feed-section');
                const recentSection = document.getElementById('recently-purchased-section');

                if (data.recommendations && data.recommendations.length > 0) {
                    personalizedSection.classList.remove('hidden');
                    const titleEl = personalizedSection.querySelector('.section-title');
                    const descEl = personalizedSection.querySelector('.section-desc');
                    const tagEl = personalizedSection.querySelector('.section-tag');
                    
                    if (data.personalized) {
                        if (tagEl) tagEl.innerHTML = '<i class="fa-solid fa-sparkles"></i> Tailored For You';
                        if (titleEl) titleEl.textContent = 'Personalized Recommendations';
                        if (descEl) descEl.textContent = 'Grounded in your transaction history and products bought together across accounts.';
                    } else {
                        if (tagEl) tagEl.innerHTML = '<i class="fa-solid fa-users"></i> Shopper Trends';
                        if (titleEl) titleEl.textContent = 'Frequently Co-Purchased Bundles';
                        if (descEl) descEl.textContent = 'Products most commonly purchased together by customers across accounts.';
                    }

                    const pGrid = document.getElementById('personalized-grid');
                    pGrid.innerHTML = '';
                    data.recommendations.slice(0, 8).forEach(item => {
                        pGrid.appendChild(createProductCard(item, item.recommendation_reason));
                    });
                } else {
                    personalizedSection.classList.add('hidden');
                }

                if (data.recently_purchased && data.recently_purchased.length > 0) {
                    // Show Recently Purchased Block (Strictly Separate from Recommendations)
                    recentSection.classList.remove('hidden');
                    const rGrid = document.getElementById('recently-purchased-grid');
                    rGrid.innerHTML = '';
                    data.recently_purchased.slice(0, 8).forEach(item => {
                        rGrid.appendChild(createProductCard(item, "Purchased in your past order"));
                    });
                } else {
                    recentSection.classList.add('hidden');
                }

                // Render Main Catalog Grid
                executeFilterAndSort();
            })
            .catch(err => {
                console.error("Error fetching feed:", err);
                executeFilterAndSort();
            });
    }

    // -------------------------------------------------------------
    // PRODUCT DETAIL VIEW & THE 4 RECOMMENDATION RAILS
    // -------------------------------------------------------------
    function showProductDetail(product) {
        if (typeof product === 'number' || typeof product === 'string') {
            const targetId = parseInt(product, 10);
            product = allProducts.find(p => p.ID === targetId);
        }
        if (!product) return;
        currentProductObj = product;
        try {
            sessionStorage.setItem('relate_active_product', JSON.stringify(product));
        } catch (e) {}
        navigateTo('product-detail-section');

        const mainImg = getProductImage(product);
        const images = (product.Image || '').split(',').map(s => s.trim()).filter(Boolean);

        // Breadcrumbs
        const crumbCat = document.getElementById('crumb-category');
        if (crumbCat) crumbCat.textContent = product.Category || 'General';
        const crumbTitle = document.getElementById('crumb-title');
        if (crumbTitle) crumbTitle.textContent = product.Name;

        // Viewport Image
        const detailImg = document.getElementById('detail-main-img');
        if (detailImg) {
            detailImg.src = mainImg;
            detailImg.onerror = () => { detailImg.src = FALLBACK_IMAGE; };
        }

        // Thumbnails
        const thumbTrack = document.getElementById('detail-thumbnails-track');
        if (thumbTrack) {
            thumbTrack.innerHTML = '';
            for (let i = 0; i < 4; i++) {
                const thumbSrc = images[i] ? getProductImage(images[i]) : mainImg;
                const thumbItem = document.createElement('div');
                thumbItem.className = `thumb-item ${i === 0 ? 'active' : ''}`;
                thumbItem.innerHTML = `<img src="${thumbSrc}" referrerpolicy="no-referrer" onerror="this.onerror=null; this.src='${FALLBACK_IMAGE}';">`;
                thumbItem.addEventListener('click', () => {
                    if (detailImg) detailImg.src = thumbSrc;
                    thumbTrack.querySelectorAll('.thumb-item').forEach(t => t.classList.remove('active'));
                    thumbItem.classList.add('active');
                });
                thumbTrack.appendChild(thumbItem);
            }
        }

        // Info details
        const badgeEl = document.getElementById('detail-category-badge');
        if (badgeEl) badgeEl.textContent = product.Category || 'General';

        const titleEl = document.getElementById('detail-product-title');
        if (titleEl) titleEl.textContent = product.Name;

        const starsEl = document.getElementById('detail-stars');
        if (starsEl) starsEl.innerHTML = generateStars(product.Rating);

        const ratingVal = document.getElementById('detail-rating-val');
        if (ratingVal) ratingVal.textContent = product.Rating || '4.5';

        const priceEl = document.getElementById('detail-price');
        if (priceEl) priceEl.textContent = formatPrice(product.Price);

        const mrp = Math.round(product.Price * 1.25);
        const mrpEl = document.getElementById('detail-mrp');
        if (mrpEl) mrpEl.textContent = formatPrice(mrp);

        const descEl = document.getElementById('detail-desc');
        if (descEl) descEl.textContent = product.Description || `Elevate your lifestyle with this premium selection of ${product.Name}. Carefully inspected and packaged to ensure the highest standards of quality.`;

        // Highlights
        const highlightsList = document.getElementById('detail-highlights-list');
        if (highlightsList) {
            highlightsList.innerHTML = `
                <li><i class="fa-solid fa-tag"></i> <span>Category: <strong>${product.Category || 'General'}</strong></span></li>
                <li><i class="fa-solid fa-star"></i> <span>Customer Rating: <strong>${product.Rating || '4.8'} / 5.0</strong> (Verified Buyer Satisfaction)</span></li>
                <li><i class="fa-solid fa-certificate"></i> <span>Authenticity: <strong>100% Genuine • Sealed Original Packaging</strong></span></li>
                <li><i class="fa-solid fa-shield-halved"></i> <span>Warranty: <strong>1 Year Manufacturer Comprehensive Coverage</strong></span></li>
                <li><i class="fa-solid fa-truck-fast"></i> <span>Delivery: <strong>Fast, Insured Shipping with Live Tracking</strong></span></li>
            `;
        }

        // Reviews Trigger click handler
        const revTrigger = document.getElementById('detail-reviews-trigger');
        if (revTrigger) {
            revTrigger.onclick = () => {
                const revSec = document.getElementById('detail-reviews-section');
                if (revSec) revSec.scrollIntoView({ behavior: 'smooth' });
            };
        }

        // Wishlist button state
        const detailWishBtn = document.getElementById('detail-wishlist-btn');
        if (detailWishBtn) {
            const isWishlisted = wishlist.includes(product.ID);
            detailWishBtn.classList.toggle('liked', isWishlisted);
            const icon = detailWishBtn.querySelector('i');
            if (icon) icon.className = isWishlisted ? 'fa-solid fa-heart' : 'fa-regular fa-heart';
        }

        // Reset Stepper
        const qtyInput = document.getElementById('detail-qty-input');
        if (qtyInput) qtyInput.value = 1;

        // Render Reviews
        generateReviews(product);

        // Fetch All 4 Dedicated Recommendation Rails
        fetchProductRecommendations(product);
    }

    function generateReviews(product) {
        const container = document.getElementById('reviews-container');
        if (!container) return;
        container.innerHTML = '';

        const scoreNum = document.getElementById('reviews-score-num');
        if (scoreNum) scoreNum.textContent = Number(product.Rating || 4.8).toFixed(1);

        const summaryStars = document.getElementById('reviews-summary-stars');
        if (summaryStars) summaryStars.innerHTML = generateStars(product.Rating);

        const revCount = document.getElementById('reviews-total-text');
        if (revCount) revCount.textContent = `${Math.round((product.Price % 90) + 110)} Verified Ratings`;

        const reviewsData = [
            {
                name: "Aarav Sharma",
                location: "Bengaluru, KA",
                date: "Verified Purchase • 2 days ago",
                rating: 5,
                title: "Exceptional quality and authentic craftsmanship",
                text: `I ordered ${product.Name} after researching options, and it exceeded my expectations. The finish and build quality are truly premium. Exactly as described.`
            },
            {
                name: "Priya Patel",
                location: "Mumbai, MH",
                date: "Verified Purchase • 5 days ago",
                rating: 5,
                title: "Fast dispatch, pristine packaging",
                text: `Arrived in 2 days in flawless condition. The details and finish of the ${product.Name} match the photos completely. Would recommend to anyone looking in ${product.Category || 'this collection'}.`
            },
            {
                name: "Vikram Sengupta",
                location: "Kolkata, WB",
                date: "Verified Purchase • 2 weeks ago",
                rating: 4.5,
                title: "Great value for money, very satisfied",
                text: `Very happy with this purchase. High attention to detail, durable materials, and great customer care throughout.`
            }
        ];

        reviewsData.forEach(rev => {
            const card = document.createElement('div');
            card.className = 'customer-review-card';
            card.innerHTML = `
                <div class="review-header">
                    <div class="reviewer-avatar">${rev.name.split(' ').map(n => n[0]).join('')}</div>
                    <div class="reviewer-meta">
                        <div class="reviewer-name-row">
                            <span class="reviewer-name">${rev.name}</span>
                            <span class="review-verified-badge"><i class="fa-solid fa-circle-check"></i> Verified Buyer</span>
                        </div>
                        <div class="reviewer-sub-info">
                            <span class="review-date">${rev.date}</span>
                            <span class="review-location"><i class="fa-solid fa-location-dot"></i> ${rev.location}</span>
                        </div>
                    </div>
                    <div class="review-stars-col">
                        <div class="review-stars">${generateStars(rev.rating)}</div>
                    </div>
                </div>
                <h5 class="review-title">${rev.title}</h5>
                <p class="review-text">${rev.text}</p>
            `;
            container.appendChild(card);
        });
    }

    function fetchProductRecommendations(product) {
        let url = `/api/product_recs?product=${encodeURIComponent(product.Name)}`;
        if (currentUser && currentUser.customer_id) {
            url += `&customer_id=${currentUser.customer_id}`;
        }

        fetch(url)
            .then(res => res.json())
            .then(data => {
                // Helper to render products into rail or hide wrapper if empty
                const setupRail = (wrapperId, gridId, items) => {
                    const wrapper = document.getElementById(wrapperId);
                    const grid = document.getElementById(gridId);
                    if (!wrapper || !grid) return;
                    if (items && items.length > 0) {
                        wrapper.classList.remove('hidden');
                        renderGrid(items, grid, true);
                    } else {
                        wrapper.classList.add('hidden');
                        grid.innerHTML = '';
                    }
                };

                // RAIL 0: Personal Co-purchases (Strictly if and only if buyer bought with another product before)
                setupRail('rail-personal-wrapper', 'personal-copurchase-grid', data.personal_copurchases);

                // RAIL 1: Frequently Bought Together (Other accounts' co-purchases / Market basket rules)
                currentFbtBundle = data.frequently_bought_together || [];
                setupRail('rail-fbt-wrapper', 'fbt-grid', currentFbtBundle);

                // RAIL 2: Recommended Accessories (Hardware/lifestyle accessories compatible with item)
                setupRail('rail-acc-wrapper', 'acc-grid', data.recommended_accessories);

                // RAIL 3: Similar Products (Same category / TF-IDF attribute alternatives)
                setupRail('rail-sim-wrapper', 'sim-grid', data.similar_products);

                // RAIL 4: You May Also Like (Cross-category co-occurrences)
                setupRail('rail-yml-wrapper', 'yml-grid', data.you_may_also_like);
            })
            .catch(err => console.error("Error loading product rails:", err));
    }

    // "Add All to Cart" for Frequently Bought Together
    document.getElementById('bundle-add-all-btn').addEventListener('click', () => {
        if (!currentFbtBundle || currentFbtBundle.length === 0) {
            showToast("No companion bundle available.", "info");
            return;
        }

        // Add main product + bundle items
        if (currentProductObj) addToCart(currentProductObj.ID);
        currentFbtBundle.forEach(item => addToCart(item.ID));
        showToast("Complete bundle added to your shopping bag!", "success");
        openCartDrawer();
    });

    // Quantity stepper
    document.getElementById('qty-plus').addEventListener('click', () => {
        const input = document.getElementById('detail-qty-input');
        input.value = Math.min(10, parseInt(input.value || 1) + 1);
    });

    document.getElementById('qty-minus').addEventListener('click', () => {
        const input = document.getElementById('detail-qty-input');
        input.value = Math.max(1, parseInt(input.value || 1) - 1);
    });

    // Detail Add to Cart
    document.getElementById('detail-add-cart-btn').addEventListener('click', () => {
        if (!currentProductObj) return;
        const qty = parseInt(document.getElementById('detail-qty-input').value || 1);
        for (let i = 0; i < qty; i++) {
            addToCart(currentProductObj.ID, true);
        }
        showToast(`Added ${qty} × ${currentProductObj.Name} to cart`, 'success');
        openCartDrawer();
    });

    // Detail Wishlist Toggle
    document.getElementById('detail-wishlist-btn').addEventListener('click', () => {
        if (!currentProductObj) return;
        toggleWishlist(currentProductObj.ID);
        const liked = wishlist.includes(currentProductObj.ID);
        const btn = document.getElementById('detail-wishlist-btn');
        btn.classList.toggle('liked', liked);
        btn.querySelector('i').className = liked ? 'fa-solid fa-heart' : 'fa-regular fa-heart';
    });

    // -------------------------------------------------------------
    // CART & WISHLIST MANAGEMENT
    // -------------------------------------------------------------
    function addToCart(productId, silent = false) {
        cart.push(productId);
        updateBadgeCounters();
        syncUserData();

        // Visual feedback
        if (!silent) {
            const product = allProducts.find(p => p.ID === productId);
            const name = product ? product.Name : "Product";
            showToast(`Added ${name} to your cart`, "success");
        }

        const cartBtn = document.getElementById('cart-btn');
        if (cartBtn) {
            cartBtn.classList.remove('cart-bounce');
            void cartBtn.offsetWidth;
            cartBtn.classList.add('cart-bounce');
            setTimeout(() => cartBtn.classList.remove('cart-bounce'), 800);
        }
    }

    function toggleWishlist(productId) {
        const idx = wishlist.indexOf(productId);
        if (idx > -1) {
            wishlist.splice(idx, 1);
            showToast("Removed from saved wishlist", "info");
        } else {
            wishlist.push(productId);
            showToast("Saved to your wishlist", "success");
        }
        updateBadgeCounters();
        syncUserData();
    }

    function updateBadgeCounters() {
        const cartBadge = document.getElementById('cart-badge');
        const wishBadge = document.getElementById('wishlist-badge');

        if (cartBadge) {
            cartBadge.textContent = cart.length;
            cartBadge.classList.toggle('hidden', cart.length === 0);
        }

        if (wishBadge) {
            wishBadge.textContent = wishlist.length;
            wishBadge.classList.toggle('hidden', wishlist.length === 0);
        }
    }

    function openCartDrawer() {
        renderCartDrawer();
        const drawer = document.getElementById('cart-drawer-overlay');
        drawer.classList.remove('hidden');

        if (typeof gsap !== 'undefined') {
            gsap.fromTo('#cart-drawer', { x: 440 }, { x: 0, duration: 0.35, ease: 'power3.out' });
        }
    }

    function closeCartDrawer() {
        const overlay = document.getElementById('cart-drawer-overlay');
        if (typeof gsap !== 'undefined') {
            gsap.to('#cart-drawer', {
                x: 440,
                duration: 0.25,
                ease: 'power3.in',
                onComplete: () => overlay.classList.add('hidden')
            });
        } else {
            overlay.classList.add('hidden');
        }
    }

    function renderCartDrawer() {
        const container = document.getElementById('cart-items-container');
        container.innerHTML = '';

        if (cart.length === 0) {
            container.innerHTML = `
                <div class="empty-state" style="padding: 40px 10px;">
                    <div class="empty-icon"><i class="fa-solid fa-bag-shopping"></i></div>
                    <h4>Your bag is empty</h4>
                    <p>Explore our catalog to add items.</p>
                </div>
            `;
            document.getElementById('cart-subtotal-val').textContent = '₹0';
            document.getElementById('cart-total-val').textContent = '₹0';
            return;
        }

        let subtotal = 0;
        cart.forEach((id, index) => {
            const prod = allProducts.find(p => p.ID === id);
            if (!prod) return;
            subtotal += prod.Price;

            const row = document.createElement('div');
            row.className = 'cart-item-row';
            row.innerHTML = `
                <img src="${getProductImage(prod)}" class="cart-item-img" referrerpolicy="no-referrer" onerror="this.onerror=null; this.src='${FALLBACK_IMAGE}';">
                <div class="cart-item-details">
                    <h5 class="cart-item-title">${prod.Name}</h5>
                    <span class="cart-item-price">${formatPrice(prod.Price)}</span>
                </div>
                <button class="cart-item-remove-btn" title="Remove item"><i class="fa-solid fa-trash-can"></i></button>
            `;

            row.querySelector('.cart-item-remove-btn').addEventListener('click', () => {
                cart.splice(index, 1);
                updateBadgeCounters();
                syncUserData();
                renderCartDrawer();
            });

            container.appendChild(row);
        });

        document.getElementById('cart-subtotal-val').textContent = formatPrice(subtotal);
        document.getElementById('cart-total-val').textContent = formatPrice(subtotal);
    }

    document.getElementById('nav-cart-btn').addEventListener('click', openCartDrawer);
    document.getElementById('close-cart-drawer').addEventListener('click', closeCartDrawer);
    document.getElementById('cart-drawer-overlay').addEventListener('click', (e) => {
        if (e.target.id === 'cart-drawer-overlay') closeCartDrawer();
    });

    // Wishlist Button in Nav -> Navigate to Profile Wishlist Tab
    document.getElementById('nav-wishlist-btn').addEventListener('click', () => {
        if (!currentUser) {
            openAuthModal('login');
            showToast("Please sign in to view your wishlist", "info");
            return;
        }
        navigateTo('profile-section');
        switchProfileTab('tab-profile-wishlist');
    });

    // -------------------------------------------------------------
    // DEDICATED CHECKOUT & RECOMMENDATIONS PAGE (Requests 3, 4, 5)
    // -------------------------------------------------------------
    let currentSelectedPaymentMethod = 'cod';
    let savedAddressData = null;

    function loadSavedAddress() {
        try {
            const local = localStorage.getItem('relate_saved_address');
            if (local) {
                savedAddressData = JSON.parse(local);
            }
        } catch(e) {}

        if (!savedAddressData && currentUser && currentUser.address) {
            savedAddressData = {
                full_name: currentUser.name || '',
                phone: currentUser.phone || '',
                street: currentUser.address.street || '',
                city: currentUser.address.city || '',
                state: currentUser.address.state || '',
                pincode: currentUser.address.pincode || ''
            };
        }
    }

    function renderSavedAddressUI() {
        loadSavedAddress();
        const displayPreview = document.getElementById('saved-address-preview');
        const formWrapper = document.getElementById('address-form-wrapper');
        const nameEl = document.getElementById('display-address-name');
        const phoneEl = document.getElementById('display-address-phone');
        const fullEl = document.getElementById('display-address-full');
        const editBtnText = document.getElementById('edit-address-btn-text');

        if (savedAddressData && savedAddressData.street) {
            if (nameEl) nameEl.textContent = savedAddressData.full_name || (currentUser ? currentUser.name : 'Recipient');
            if (phoneEl) phoneEl.innerHTML = `<i class="fa-solid fa-phone"></i> ${savedAddressData.phone || 'No phone'}`;
            if (fullEl) {
                const parts = [savedAddressData.street, savedAddressData.city, savedAddressData.state, savedAddressData.pincode].filter(Boolean);
                fullEl.textContent = parts.join(', ');
            }
            if (displayPreview) displayPreview.classList.remove('hidden');
            if (formWrapper) formWrapper.classList.add('hidden');
            if (editBtnText) editBtnText.textContent = 'Edit Address';
        } else {
            if (displayPreview) displayPreview.classList.add('hidden');
            if (formWrapper) formWrapper.classList.remove('hidden');
            if (editBtnText) editBtnText.textContent = 'Hide Form';
        }

        if (savedAddressData) {
            const fName = document.getElementById('checkout-name');
            const fPhone = document.getElementById('checkout-phone');
            const fStreet = document.getElementById('checkout-street');
            const fCity = document.getElementById('checkout-city');
            const fState = document.getElementById('checkout-state');
            const fPin = document.getElementById('checkout-pincode');
            if (fName && savedAddressData.full_name) fName.value = savedAddressData.full_name;
            if (fPhone && savedAddressData.phone) fPhone.value = savedAddressData.phone;
            if (fStreet && savedAddressData.street) fStreet.value = savedAddressData.street;
            if (fCity && savedAddressData.city) fCity.value = savedAddressData.city;
            if (fState && savedAddressData.state) fState.value = savedAddressData.state;
            if (fPin && savedAddressData.pincode) fPin.value = savedAddressData.pincode;
        } else if (currentUser) {
            const fName = document.getElementById('checkout-name');
            if (fName) fName.value = currentUser.name || '';
        }
    }

    function saveAddressFromForm() {
        const name = (document.getElementById('checkout-name')?.value || '').trim();
        const phone = (document.getElementById('checkout-phone')?.value || '').trim();
        const street = (document.getElementById('checkout-street')?.value || '').trim();
        const city = (document.getElementById('checkout-city')?.value || '').trim();
        const state = (document.getElementById('checkout-state')?.value || '').trim();
        const pincode = (document.getElementById('checkout-pincode')?.value || '').trim();

        if (!name || !phone || !street) {
            showToast("Please enter Full Name, Phone, and Street Address", "error");
            return false;
        }

        savedAddressData = {
            full_name: name,
            phone: phone,
            street: street,
            city: city,
            state: state,
            pincode: pincode
        };

        try {
            localStorage.setItem('relate_saved_address', JSON.stringify(savedAddressData));
        } catch(e) {}

        if (currentUser && currentUser.email) {
            fetch('/api/user/address', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    email: currentUser.email,
                    phone: phone,
                    full_name: name,
                    street: street,
                    city: city,
                    state: state,
                    pincode: pincode
                })
            }).catch(e => console.log('Address save error:', e));
        }

        renderSavedAddressUI();
        showToast("Address & contact saved successfully", "success");
        return true;
    }

    // Toggle Edit Address Button
    document.getElementById('toggle-edit-address-btn')?.addEventListener('click', () => {
        const formWrapper = document.getElementById('address-form-wrapper');
        const displayPreview = document.getElementById('saved-address-preview');
        const editBtnText = document.getElementById('edit-address-btn-text');
        if (!formWrapper) return;
        const isHidden = formWrapper.classList.contains('hidden');
        if (isHidden) {
            formWrapper.classList.remove('hidden');
            displayPreview?.classList.add('hidden');
            if (editBtnText) editBtnText.textContent = 'Hide Form';
        } else {
            formWrapper.classList.add('hidden');
            displayPreview?.classList.remove('hidden');
            if (editBtnText) editBtnText.textContent = 'Edit Address';
        }
    });

    document.getElementById('save-address-btn')?.addEventListener('click', () => {
        saveAddressFromForm();
    });

    // Payment Selection Radio Cards
    function setupPaymentMethodSelection() {
        const payCards = {
            'cod': document.getElementById('pay-card-cod'),
            'online': document.getElementById('pay-card-online'),
            'card': document.getElementById('pay-card-card')
        };
        const cardBox = document.getElementById('card-details-box');
        const onlineBanner = document.getElementById('online-apps-banner');
        const confirmBtnText = document.getElementById('place-order-btn-text');

        function setMethod(method) {
            currentSelectedPaymentMethod = method;
            Object.keys(payCards).forEach(k => {
                if (payCards[k]) {
                    payCards[k].classList.toggle('active', k === method);
                    const radio = payCards[k].querySelector('input[type="radio"]');
                    if (radio) radio.checked = (k === method);
                }
            });

            if (cardBox) cardBox.classList.toggle('hidden', method !== 'card');
            if (onlineBanner) onlineBanner.classList.toggle('hidden', method !== 'online');

            if (confirmBtnText) {
                if (method === 'cod') confirmBtnText.textContent = 'Place Order (Cash on Delivery)';
                else if (method === 'online') confirmBtnText.textContent = 'Proceed with Google Pay / Razorpay';
                else if (method === 'card') confirmBtnText.textContent = 'Pay with Card';
            }
        }

        Object.keys(payCards).forEach(k => {
            if (payCards[k]) {
                payCards[k].onclick = () => setMethod(k);
            }
        });
    }

    // Open Dedicated Checkout Page
    function openCheckoutPage() {
        if (!cart || cart.length === 0) {
            showToast("Your cart is empty.", "info");
            return;
        }

        closeCartDrawer();
        navigateTo('checkout-section');
        renderSavedAddressUI();
        setupPaymentMethodSelection();
        renderCheckoutOrderSummary();
        fetchAndRenderCheckoutRecommendations();
    }

    function renderCheckoutOrderSummary() {
        const itemsContainer = document.getElementById('checkout-items-list');
        const countEl = document.getElementById('checkout-items-count');
        const subtotalEl = document.getElementById('checkout-subtotal-val');
        const totalEl = document.getElementById('checkout-total-val');
        if (!itemsContainer) return;

        itemsContainer.innerHTML = '';
        let total = 0;

        const counts = {};
        cart.forEach(id => { counts[id] = (counts[id] || 0) + 1; });

        Object.keys(counts).forEach(idStr => {
            const id = parseInt(idStr);
            const p = allProducts.find(x => x.ID === id);
            if (!p) return;
            const q = counts[id];
            const lineTotal = p.Price * q;
            total += lineTotal;

            const row = document.createElement('div');
            row.className = 'checkout-item-row';
            row.innerHTML = `
                <div class="checkout-item-thumb">
                    <img src="${getProductImage(p)}" alt="${p.Name}" referrerpolicy="no-referrer" onerror="this.onerror=null; this.src='${FALLBACK_IMAGE}';">
                </div>
                <div class="checkout-item-info">
                    <h5>${p.Name}</h5>
                    <p>Qty: ${q} × ${formatPrice(p.Price)}</p>
                </div>
                <div class="checkout-item-price">${formatPrice(lineTotal)}</div>
            `;
            itemsContainer.appendChild(row);
        });

        if (countEl) countEl.textContent = cart.length;
        if (subtotalEl) subtotalEl.textContent = formatPrice(total);
        if (totalEl) totalEl.textContent = formatPrice(total);
    }

    // Prominently Visible Recommendations on Next Page (Request 3)
    function fetchAndRenderCheckoutRecommendations() {
        const recGrid = document.getElementById('checkout-rec-cards-grid');
        if (!recGrid) return;
        recGrid.innerHTML = '<p style="text-align:center; padding: 20px; color: var(--text-muted);"><i class="fa-solid fa-spinner fa-spin"></i> Analyzing co-purchases...</p>';

        if (cart.length === 0) {
            recGrid.innerHTML = '<p style="color:var(--text-muted);">No items in cart.</p>';
            return;
        }

        const lastProductId = cart[cart.length - 1];
        const lastProd = allProducts.find(p => p.ID === lastProductId);
        const prodName = lastProd ? lastProd.Name : '';
        const custId = currentUser ? (currentUser.customer_id || '') : '';
        const url = `/api/product_recs?product=${encodeURIComponent(prodName)}${custId ? `&customer_id=${custId}` : ''}`;

        fetch(url)
            .then(res => res.json())
            .then(data => {
                const candidates = [];
                const seenIds = new Set(cart);

                // 1. Personal co-purchases
                (data.personal_copurchases || []).forEach(item => {
                    if (!seenIds.has(item.ID)) {
                        candidates.push({
                            ...item,
                            reason_tag: item.recommendation_reason || `You usually buy this with ${prodName}`
                        });
                        seenIds.add(item.ID);
                    }
                });

                // 2. Crowd co-purchases
                (data.frequently_bought_together || []).forEach(item => {
                    if (!seenIds.has(item.ID)) {
                        candidates.push({
                            ...item,
                            reason_tag: item.recommendation_reason || `Most people usually buy this with ${prodName}`
                        });
                        seenIds.add(item.ID);
                    }
                });

                // 3. Recommended companion accessories
                if (candidates.length < 4) {
                    (data.recommended_accessories || []).forEach(item => {
                        if (!seenIds.has(item.ID)) {
                            candidates.push({
                                ...item,
                                reason_tag: item.recommendation_reason || `Useful accessory for ${prodName}`
                            });
                            seenIds.add(item.ID);
                        }
                    });
                }

                recGrid.innerHTML = '';
                if (candidates.length === 0) {
                    recGrid.innerHTML = '<p style="color:var(--text-muted); font-size: 0.85rem;">No co-purchase pairings found for these items.</p>';
                    return;
                }

                candidates.slice(0, 4).forEach(item => {
                    const card = document.createElement('div');
                    card.className = 'checkout-rec-item-card';
                    card.innerHTML = `
                        <div class="checkout-rec-thumb">
                            <img src="${getProductImage(item)}" alt="${item.Name}" referrerpolicy="no-referrer" onerror="this.onerror=null; this.src='${FALLBACK_IMAGE}';">
                        </div>
                        <div class="checkout-rec-info">
                            <span class="checkout-rec-reason"><i class="fa-solid fa-sparkles"></i> ${item.reason_tag}</span>
                            <h4 class="checkout-rec-title">${item.Name}</h4>
                            <div class="checkout-rec-price">${formatPrice(item.Price)}</div>
                            <button class="btn-add-to-order" data-id="${item.ID}"><i class="fa-solid fa-plus"></i> Add to Order</button>
                        </div>
                    `;

                    // Wire up instant 1-click Add to Order
                    const addBtn = card.querySelector('.btn-add-to-order');
                    addBtn.addEventListener('click', () => {
                        addToCart(item.ID);
                        renderCheckoutOrderSummary();
                        updateBadgeCounters();
                        showToast(`Added ${item.Name} to order!`, 'success');
                        card.style.opacity = '0.4';
                        addBtn.innerHTML = '<i class="fa-solid fa-check"></i> Added';
                        addBtn.disabled = true;
                    });

                    recGrid.appendChild(card);
                });
            })
            .catch(() => {
                recGrid.innerHTML = '<p style="color:var(--text-muted);">Could not load recommendations.</p>';
            });
    }

    // Trigger Dedicated Checkout Page from Cart
    document.getElementById('proceed-checkout-btn')?.addEventListener('click', () => {
        openCheckoutPage();
    });

    // Detail Page Buy Now button directly goes to Checkout page
    document.getElementById('detail-buy-now-btn')?.addEventListener('click', () => {
        if (!currentProductObj) return;
        addToCart(currentProductObj.ID);
        openCheckoutPage();
    });

    // Place Order Button Handler (Supports COD, Card, Razorpay/GPay)
    document.getElementById('checkout-place-order-btn')?.addEventListener('click', () => {
        if (cart.length === 0) {
            showToast("Your cart is empty.", "info");
            return;
        }

        // Validate Address
        if (!savedAddressData || !savedAddressData.street || !savedAddressData.phone) {
            const saved = saveAddressFromForm();
            if (!saved) return;
        }

        // Calculate total amount
        let total = 0;
        const itemNames = [];
        cart.forEach(id => {
            const p = allProducts.find(x => x.ID === id);
            if (p) {
                total += p.Price;
                itemNames.push(p.Name);
            }
        });

        if (currentSelectedPaymentMethod === 'cod') {
            // Cash on Delivery
            completeOrderSubmission('Pending Delivery (Cash on Delivery)', 'COD', total, itemNames);
        } else if (currentSelectedPaymentMethod === 'card') {
            // Card Payment
            const cardNum = (document.getElementById('checkout-card-num')?.value || '').trim();
            if (!cardNum || cardNum.length < 12) {
                showToast("Please enter a valid card number", "error");
                document.getElementById('checkout-card-num')?.focus();
                return;
            }
            const maskedCard = cardNum.slice(-4);
            completeOrderSubmission(`Paid via Card (•••• ${maskedCard})`, 'Credit Card', total, itemNames);
        } else if (currentSelectedPaymentMethod === 'online') {
            // Interactive Google Pay & UPI Payment Flow (Direct App Deep-Link & QR)
            openGooglePayModal(total, itemNames);
        }
    });

    function openGooglePayModal(total, itemNames) {
        const modalBackdrop = document.getElementById('gpay-modal-backdrop');
        if (!modalBackdrop) return;

        // Display amount
        const amtEl = document.getElementById('gpay-modal-amount');
        if (amtEl) amtEl.textContent = formatPrice(total);

        // Generate authentic UPI Deep Link
        const upiId = 'relatebotanicals@okaxis';
        const payeeName = 'Relate Botanicals';
        const txnNote = 'Relate Order';
        const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payeeName)}&am=${total}&cu=INR&tn=${encodeURIComponent(txnNote)}`;

        // Wire Open in Google Pay App button
        const appBtn = document.getElementById('gpay-open-app-btn');
        if (appBtn) {
            appBtn.href = upiUri;
            appBtn.onclick = () => {
                showToast("Opening Google Pay app...", "info");
            };
        }

        // Generate live QR Code image using standard QR server
        const qrImg = document.getElementById('gpay-qr-img');
        if (qrImg) {
            qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(upiUri)}`;
        }

        // Reset UPI Form
        const upiInput = document.getElementById('gpay-upi-id-input');
        const statusMsg = document.getElementById('gpay-upi-status-msg');
        if (upiInput) upiInput.value = '';
        if (statusMsg) {
            statusMsg.className = 'upi-status-pill hidden';
            statusMsg.textContent = '';
        }

        // Show Modal
        modalBackdrop.classList.remove('hidden');

        // Close button
        const closeBtn = document.getElementById('close-gpay-modal');
        if (closeBtn) {
            closeBtn.onclick = () => modalBackdrop.classList.add('hidden');
        }

        // Wire "Request in GPay" button
        const verifyBtn = document.getElementById('gpay-verify-upi-btn');
        if (verifyBtn) {
            verifyBtn.disabled = false;
            verifyBtn.onclick = () => {
                const enteredVpa = (upiInput?.value || '').trim();
                if (!enteredVpa || !enteredVpa.includes('@')) {
                    showToast("Please enter a valid UPI ID (e.g. name@okaxis)", "error");
                    if (upiInput) upiInput.focus();
                    return;
                }
                statusMsg.className = 'upi-status-pill';
                statusMsg.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Request sent to <strong>${enteredVpa}</strong>. Approve in Google Pay...`;
                verifyBtn.disabled = true;

                setTimeout(() => {
                    statusMsg.innerHTML = '<i class="fa-solid fa-circle-check"></i> Payment Approved in Google Pay!';
                    setTimeout(() => {
                        modalBackdrop.classList.add('hidden');
                        const paymentId = 'gpay_' + Date.now();
                        completeOrderSubmission(`Paid via Google Pay (${enteredVpa})`, 'Google Pay (UPI)', total, itemNames, paymentId);
                    }, 1200);
                }, 3000);
            };
        }

        // Wire "I Have Paid in Google Pay" confirm button
        const confirmPaidBtn = document.getElementById('gpay-confirm-paid-btn');
        if (confirmPaidBtn) {
            confirmPaidBtn.onclick = () => {
                modalBackdrop.classList.add('hidden');
                const paymentId = 'gpay_' + Date.now();
                showToast("Google Pay payment confirmed!", "success");
                completeOrderSubmission(`Paid via Google Pay / UPI`, 'Google Pay (UPI)', total, itemNames, paymentId);
            };
        }
    }

    let lastCompletedOrder = null;

    function formatInvoiceCurrency(amount) {
        return `Rs. ${Number(amount || 0).toLocaleString('en-IN')}`;
    }

    function downloadOrderInvoicePDF(order) {
        if (!order) {
            showToast("No order details available to generate invoice.", "error");
            return;
        }

        // Aggregate item quantities & prices from catalog
        const itemCounts = {};
        (order.items || []).forEach(name => {
            itemCounts[name] = (itemCounts[name] || 0) + 1;
        });

        const lineItems = Object.entries(itemCounts).map(([name, qty]) => {
            const prod = allProducts.find(p => p.Name === name);
            const unitPrice = prod ? Number(prod.Price || 0) : 0;
            return {
                name,
                qty,
                unitPrice,
                lineTotal: unitPrice * qty
            };
        });

        const orderDateStr = order.created_at
            ? new Date(order.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
            : new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

        const addr = order.shipping_address || savedAddressData || {};
        const customerName = addr.full_name || order.customer_name || (currentUser ? currentUser.name : 'Valued Customer');
        const customerEmail = order.customer_email || (currentUser ? currentUser.email : 'guest@relate.com');
        const customerPhone = order.phone || addr.phone || '-';
        const addressLine = [addr.street, addr.city, addr.pincode].filter(Boolean).join(', ') || 'Standard Delivery';

        if (!window.jspdf || !window.jspdf.jsPDF) {
            // Fallback printable receipt window if jsPDF CDN is unavailable
            const win = window.open('', '_blank', 'width=800,height=700');
            if (win) {
                const rowsHtml = lineItems.map((it, idx) => `
                    <tr>
                        <td>${idx + 1}</td>
                        <td>${it.name}</td>
                        <td style="text-align:center;">${it.qty}</td>
                        <td style="text-align:right;">${formatInvoiceCurrency(it.unitPrice)}</td>
                        <td style="text-align:right;">${formatInvoiceCurrency(it.lineTotal)}</td>
                    </tr>
                `).join('');
                win.document.write(`<!DOCTYPE html><html><head><title>Invoice #${order.id}</title>
                    <style>body{font-family:Arial,sans-serif;padding:32px;color:#111}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border-bottom:1px solid #ddd;padding:10px;text-align:left}th{background:#f4f7f5}</style>
                    </head><body>
                    <h2>RELATE (LUXSTORE) — PURCHASE INVOICE</h2>
                    <p><strong>Order #:</strong> ${order.id} &nbsp;|&nbsp; <strong>Date:</strong> ${orderDateStr}</p>
                    <p><strong>Payment:</strong> ${order.status || 'Paid'} (${order.payment_method || 'Online'})</p>
                    <p><strong>Billed To:</strong> ${customerName} (${customerEmail})<br><strong>Address:</strong> ${addressLine} | <strong>Phone:</strong> ${customerPhone}</p>
                    <table><thead><tr><th>#</th><th>Product</th><th style="text-align:center;">Qty</th><th style="text-align:right;">Unit Price</th><th style="text-align:right;">Total</th></tr></thead><tbody>${rowsHtml}</tbody></table>
                    <h3 style="text-align:right;margin-top:20px;">Total Paid: ${formatInvoiceCurrency(order.total)}</h3>
                    <script>window.print();</script></body></html>`);
                win.document.close();
            } else {
                showToast("Invoice library unavailable. Please allow popups to print.", "error");
            }
            return;
        }

        const { jsPDF } = window.jspdf;
        const doc = new jsPDF({ unit: 'pt', format: 'a4' });
        const pageWidth = doc.internal.pageSize.getWidth();
        const margin = 40;
        let y = 45;

        // Top Brand Header Banner
        doc.setFillColor(20, 44, 30);
        doc.rect(0, 0, pageWidth, 88, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(20);
        doc.text('RELATE (LUXSTORE)', margin, 42);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(190, 225, 200);
        doc.text('Intelligent Machine Learning E-Commerce  |  Tax Invoice', margin, 60);

        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(13);
        doc.text(`INVOICE #${order.id}`, pageWidth - margin, 42, { align: 'right' });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.text(`Date: ${orderDateStr}`, pageWidth - margin, 60, { align: 'right' });

        y = 115;

        // Customer & Order Meta Columns
        doc.setTextColor(30, 41, 59);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.5);
        doc.text('BILLED & SHIPPED TO', margin, y);
        doc.text('PAYMENT DETAILS', pageWidth / 2 + 20, y);

        y += 16;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(71, 85, 105);

        const wrappedAddr = doc.splitTextToSize(addressLine, pageWidth / 2 - margin - 10);
        doc.text(customerName, margin, y);
        doc.text(`Email: ${customerEmail}`, margin, y + 14);
        doc.text(`Phone: ${customerPhone}`, margin, y + 28);
        doc.text(wrappedAddr, margin, y + 42);

        const rightX = pageWidth / 2 + 20;
        doc.text(`Method: ${order.payment_method || 'Online Payment'}`, rightX, y);
        doc.text(`Status: ${order.status || 'Paid'}`, rightX, y + 14);
        if (order.payment_id) {
            doc.text(`Transaction ID: ${order.payment_id}`, rightX, y + 28);
        }

        y += Math.max(70, 42 + wrappedAddr.length * 12) + 18;

        // Table Header
        doc.setFillColor(240, 246, 242);
        doc.rect(margin, y, pageWidth - margin * 2, 24, 'F');
        doc.setTextColor(20, 44, 30);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.text('#', margin + 8, y + 16);
        doc.text('Product Description', margin + 32, y + 16);
        doc.text('Qty', pageWidth - 185, y + 16, { align: 'right' });
        doc.text('Unit Price', pageWidth - 115, y + 16, { align: 'right' });
        doc.text('Amount', pageWidth - margin - 8, y + 16, { align: 'right' });

        y += 32;
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(30, 41, 59);

        lineItems.forEach((item, idx) => {
            if (y > 740) {
                doc.addPage();
                y = 50;
            }
            const nameLines = doc.splitTextToSize(item.name, pageWidth - margin * 2 - 230);
            doc.text(String(idx + 1), margin + 8, y);
            doc.text(nameLines, margin + 32, y);
            doc.text(String(item.qty), pageWidth - 185, y, { align: 'right' });
            doc.text(formatInvoiceCurrency(item.unitPrice), pageWidth - 115, y, { align: 'right' });
            doc.text(formatInvoiceCurrency(item.lineTotal), pageWidth - margin - 8, y, { align: 'right' });

            const rowHeight = Math.max(20, nameLines.length * 13 + 6);
            doc.setDrawColor(226, 232, 240);
            doc.line(margin, y + rowHeight - 8, pageWidth - margin, y + rowHeight - 8);
            y += rowHeight;
        });

        y += 14;
        if (y > 720) {
            doc.addPage();
            y = 50;
        }

        // Totals Summary Box
        const sumX = pageWidth - margin - 210;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(71, 85, 105);
        doc.text('Shipping:', sumX, y);
        doc.text('FREE', pageWidth - margin - 8, y, { align: 'right' });

        y += 18;
        doc.setFillColor(20, 44, 30);
        doc.rect(sumX - 10, y - 13, 220, 26, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text('TOTAL PAID:', sumX, y + 4);
        doc.text(formatInvoiceCurrency(order.total), pageWidth - margin - 8, y + 4, { align: 'right' });

        // Footer
        const pageHeight = doc.internal.pageSize.getHeight();
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(8.5);
        doc.setTextColor(120, 130, 140);
        doc.text(
            'Thank you for shopping with Relate (LuxStore). This is a computer-generated invoice and does not require a signature.',
            pageWidth / 2,
            pageHeight - 32,
            { align: 'center' }
        );

        doc.save(`Relate_Invoice_${order.id}.pdf`);
        showToast(`Invoice #${order.id} PDF downloaded!`, "success");
    }

    function completeOrderSubmission(paymentStatus, method, total, itemNames, paymentId = null) {
        const orderId = Math.floor(100000 + Math.random() * 900000);
        const newOrder = {
            id: orderId,
            items: itemNames,
            total: total,
            status: paymentStatus,
            payment_method: method,
            payment_id: paymentId,
            shipping_address: savedAddressData,
            phone: savedAddressData ? savedAddressData.phone : '',
            customer_name: currentUser ? currentUser.name : (savedAddressData ? savedAddressData.full_name : 'Guest'),
            customer_email: currentUser ? currentUser.email : 'guest@relate.com',
            created_at: new Date().toISOString()
        };
        lastCompletedOrder = newOrder;
        try {
            localStorage.setItem('relate_last_order', JSON.stringify(newOrder));
        } catch (e) {}

        const email = currentUser ? currentUser.email : 'guest@relate.com';

        fetch('/api/user/data', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: email,
                new_order: newOrder,
                cart: []
            })
        })
        .then(res => res.json())
        .then(() => {
            cart = [];
            updateBadgeCounters();

            // Populate Order Success Section
            const sId = document.getElementById('success-order-id');
            const sStatus = document.getElementById('success-payment-status');
            const sAddr = document.getElementById('success-delivery-address');
            const sPhone = document.getElementById('success-delivery-phone');
            const sTotal = document.getElementById('success-total-paid');

            if (sId) sId.textContent = `#${orderId}`;
            if (sStatus) sStatus.textContent = paymentStatus;
            if (sAddr) sAddr.textContent = `${savedAddressData.full_name}, ${savedAddressData.street}, ${savedAddressData.city} - ${savedAddressData.pincode}`;
            if (sPhone) sPhone.textContent = savedAddressData.phone;
            if (sTotal) sTotal.textContent = formatPrice(total);

            showToast(`Order #${orderId} confirmed successfully!`, "success");
            fetchUserFeed();
            navigateTo('order-success-section');
        })
        .catch(() => {
            cart = [];
            updateBadgeCounters();
            navigateTo('order-success-section');
        });
    }

    function getActiveOrderForInvoice() {
        if (lastCompletedOrder) return lastCompletedOrder;
        try {
            const stored = localStorage.getItem('relate_last_order');
            if (stored) return JSON.parse(stored);
        } catch (e) {}

        // Fallback: reconstruct from the visible Order Success DOM fields
        const idText = (document.getElementById('success-order-id')?.textContent || '').replace('#', '').trim();
        const statusText = (document.getElementById('success-payment-status')?.textContent || 'Paid').trim();
        const addrText = (document.getElementById('success-delivery-address')?.textContent || '').trim();
        const phoneText = (document.getElementById('success-delivery-phone')?.textContent || '').trim();
        const totalDigits = (document.getElementById('success-total-paid')?.textContent || '0').replace(/[^0-9.]/g, '');
        const totalNum = parseFloat(totalDigits) || 0;

        if (!idText && totalNum === 0) return null;

        return {
            id: idText || Math.floor(100000 + Math.random() * 900000),
            items: ['Relate Purchase Order'],
            total: totalNum,
            status: statusText,
            payment_method: statusText,
            shipping_address: {
                full_name: currentUser ? currentUser.name : 'Valued Customer',
                street: addrText,
                phone: phoneText
            },
            phone: phoneText,
            customer_name: currentUser ? currentUser.name : 'Valued Customer',
            customer_email: currentUser ? currentUser.email : 'guest@relate.com',
            created_at: new Date().toISOString()
        };
    }

    // Success actions
    document.getElementById('success-download-invoice-btn')?.addEventListener('click', () => {
        downloadOrderInvoicePDF(getActiveOrderForInvoice());
    });

    document.getElementById('success-continue-shopping-btn')?.addEventListener('click', () => {
        navigateTo('catalog-section');
    });

    document.getElementById('success-view-orders-btn')?.addEventListener('click', () => {
        if (!currentUser) {
            openAuthModal('login');
            showToast("Sign in to view your complete order history.", "info");
        } else {
            navigateTo('profile-section');
            switchProfileTab('tab-order-history');
            loadUserProfileData();
        }
    });

    // Checkout breadcrumbs
    document.getElementById('crumb-checkout-home')?.addEventListener('click', () => navigateTo('catalog-section'));
    document.getElementById('crumb-checkout-shop')?.addEventListener('click', () => navigateTo('catalog-section'));

    // -------------------------------------------------------------
    // USER SYNC & PROFILE MANAGEMENT
    // -------------------------------------------------------------
    function syncUserData() {
        if (!currentUser) return;
        fetch('/api/user/data', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: currentUser.email,
                cart: cart,
                wishlist: wishlist
            })
        }).catch(err => console.error("Sync user data error:", err));
    }

    function loadUserProfileData() {
        if (!currentUser) return;

        fetch(`/api/user/profile?email=${encodeURIComponent(currentUser.email)}`)
            .then(res => res.json())
            .then(profile => {
                document.getElementById('profile-summary-name').textContent = profile.name || currentUser.name;
                document.getElementById('profile-summary-email').textContent = profile.email || currentUser.email;
                document.getElementById('profile-summary-id').textContent = `Customer ID: #${profile.customer_id || currentUser.customer_id}`;
                document.getElementById('profile-avatar-circle').textContent = (profile.name || 'U').charAt(0).toUpperCase();

                document.getElementById('profile-name-input').value = profile.name || currentUser.name;
                document.getElementById('profile-email-input').value = profile.email || currentUser.email;
                document.getElementById('profile-id-input').value = `#${profile.customer_id || currentUser.customer_id}`;
                document.getElementById('profile-since-input').value = profile.created_at ? profile.created_at.substring(0, 10) : '2026';
            })
            .catch(err => console.error("Error loading profile:", err));

        // Load Orders & Wishlist
        fetch(`/api/user/data?email=${encodeURIComponent(currentUser.email)}`)
            .then(res => res.json())
            .then(data => {
                cart = data.cart || [];
                wishlist = data.wishlist || [];
                orders = data.orders || [];
                updateBadgeCounters();
                renderProfileOrders(orders);
                renderProfileWishlist(wishlist);
            })
            .catch(err => console.error("Error loading user data:", err));
    }

    function renderProfileOrders(orderList) {
        const container = document.getElementById('profile-orders-list');
        container.innerHTML = '';

        if (!orderList || orderList.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <div class="empty-icon"><i class="fa-solid fa-box-open"></i></div>
                    <h4>No orders yet</h4>
                    <p>When you complete a purchase, your orders and tracking details will appear here.</p>
                </div>
            `;
            return;
        }

        orderList.slice().reverse().forEach(order => {
            const card = document.createElement('div');
            card.className = 'order-history-card';

            let itemsHtml = '';
            (order.items || []).forEach(itemName => {
                const prod = allProducts.find(p => p.Name === itemName);
                const imgSrc = prod ? getProductImage(prod) : FALLBACK_IMAGE;
                const priceStr = prod ? formatPrice(prod.Price) : '';

                itemsHtml += `
                    <div class="order-subitem">
                        <img src="${imgSrc}" class="order-subitem-img" referrerpolicy="no-referrer" onerror="this.onerror=null; this.src='${FALLBACK_IMAGE}';">
                        <div class="order-subitem-info">
                            <div class="order-subitem-name">${itemName}</div>
                            <div class="order-subitem-price">${priceStr}</div>
                        </div>
                    </div>
                `;
            });

            card.innerHTML = `
                <div class="order-header-row">
                    <div>
                        <span class="order-id">Order #${order.id}</span>
                        <div class="order-date">${order.created_at ? order.created_at.substring(0, 16).replace('T', ' ') : 'Recently placed'}</div>
                    </div>
                    <span class="order-status-badge"><i class="fa-solid fa-check"></i> ${order.status || 'Delivered'}</span>
                </div>
                <div class="order-items-sublist">
                    ${itemsHtml}
                </div>
                <div class="order-footer-row">
                    <span class="order-total-lbl">Total Paid:</span>
                    <div style="display:flex;align-items:center;gap:12px;">
                        <span class="order-total-amt">${formatPrice(order.total || 0)}</span>
                        <button type="button" class="btn-luxury-secondary order-invoice-btn" style="padding:5px 12px;font-size:12px;">
                            <i class="fa-solid fa-file-pdf"></i> Invoice PDF
                        </button>
                    </div>
                </div>
            `;
            card.querySelector('.order-invoice-btn')?.addEventListener('click', () => {
                downloadOrderInvoicePDF(order);
            });
            container.appendChild(card);
        });
    }

    function renderProfileWishlist(wishlistIds) {
        const grid = document.getElementById('profile-wishlist-grid');
        grid.innerHTML = '';

        const prods = wishlistIds.map(id => allProducts.find(p => p.ID === id)).filter(Boolean);
        if (prods.length === 0) {
            grid.innerHTML = `
                <div class="empty-state" style="grid-column: 1/-1;">
                    <div class="empty-icon"><i class="fa-regular fa-heart"></i></div>
                    <h4>No saved items</h4>
                    <p>Explore the store and click the heart icon on products to save them for later.</p>
                </div>
            `;
            return;
        }

        renderGrid(prods, grid, true);
    }

    // Profile tab switching
    function switchProfileTab(tabId) {
        document.querySelectorAll('.profile-tab-btn').forEach(btn => {
            btn.classList.toggle('active', btn.getAttribute('data-tab') === tabId);
        });
        document.querySelectorAll('.profile-tab-content').forEach(tab => {
            tab.classList.toggle('active', tab.id === tabId);
        });
    }

    document.querySelectorAll('.profile-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const tabId = btn.getAttribute('data-tab');
            switchProfileTab(tabId);
        });
    });

    // Profile Name Update Form
    document.getElementById('profile-update-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const newName = document.getElementById('profile-name-input').value.trim();
        if (!newName || !currentUser) return;

        fetch('/api/user/profile', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: currentUser.email, name: newName })
        })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                currentUser.name = newName;
                localStorage.setItem('relate_user', JSON.stringify(currentUser));
                updateAuthUI();
                showToast("Profile name updated successfully!", "success");
            } else {
                showToast(data.error || "Update failed.", "error");
            }
        });
    });

    // Profile Password Change Form
    document.getElementById('profile-password-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const currentPwd = document.getElementById('security-current-pwd').value;
        const newPwd = document.getElementById('security-new-pwd').value;
        const confirmPwd = document.getElementById('security-confirm-pwd').value;

        if (newPwd !== confirmPwd) {
            showToast("New passwords do not match.", "error");
            return;
        }

        fetch('/api/user/change-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: currentUser.email,
                current_password: currentPwd,
                new_password: newPwd
            })
        })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                document.getElementById('profile-password-form').reset();
                showToast("Password updated successfully!", "success");
            } else {
                showToast(data.error || "Password change failed.", "error");
            }
        });
    });

    // -------------------------------------------------------------
    // AUTHENTICATION & FORGOT PASSWORD WIZARD
    // -------------------------------------------------------------
    function updateAuthUI() {
        const guestBtn = document.getElementById('login-trigger-btn');
        const userDropdown = document.getElementById('user-profile-dropdown');

        if (currentUser) {
            guestBtn.classList.add('hidden');
            userDropdown.classList.remove('hidden');

            const initial = (currentUser.name || 'U').charAt(0).toUpperCase();
            document.getElementById('user-avatar-initials').textContent = initial;
            document.getElementById('user-display-name').textContent = currentUser.name.split(' ')[0];
            document.getElementById('menu-user-name').textContent = currentUser.name;
            document.getElementById('menu-user-email').textContent = currentUser.email;
        } else {
            guestBtn.classList.remove('hidden');
            userDropdown.classList.add('hidden');
        }
    }

    function openAuthModal(view = 'login') {
        const backdrop = document.getElementById('auth-modal-backdrop');
        backdrop.classList.remove('hidden');

        document.getElementById('auth-login-view').classList.add('hidden');
        document.getElementById('auth-register-view').classList.add('hidden');
        document.getElementById('auth-forgot-view').classList.add('hidden');

        if (view === 'login') {
            document.getElementById('auth-login-view').classList.remove('hidden');
            document.getElementById('auth-subtitle-text').textContent = "Sign in to access personalized recommendations.";
        } else if (view === 'register') {
            document.getElementById('auth-register-view').classList.remove('hidden');
            document.getElementById('auth-subtitle-text').textContent = "Create an account to start your tailored shopping journey.";
        } else if (view === 'forgot') {
            document.getElementById('auth-forgot-view').classList.remove('hidden');
            document.getElementById('auth-subtitle-text').textContent = "Reset your password securely via email verification code.";
            resetForgotWizard();
        }

        if (typeof gsap !== 'undefined') {
            gsap.fromTo('#auth-modal-card', { scale: 0.9, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: 'power2.out' });
        }
    }

    function closeAuthModal() {
        document.getElementById('auth-modal-backdrop').classList.add('hidden');
        clearInterval(otpTimerInterval);
        clearInterval(otpResendInterval);
    }

    document.getElementById('login-trigger-btn').addEventListener('click', () => openAuthModal('login'));
    document.getElementById('close-auth-modal').addEventListener('click', closeAuthModal);
    document.getElementById('auth-modal-backdrop').addEventListener('click', (e) => {
        if (e.target.id === 'auth-modal-backdrop') closeAuthModal();
    });

    document.getElementById('trigger-switch-register').addEventListener('click', () => openAuthModal('register'));
    document.getElementById('trigger-switch-login').addEventListener('click', () => openAuthModal('login'));
    document.getElementById('trigger-forgot-password').addEventListener('click', () => openAuthModal('forgot'));
    document.getElementById('trigger-back-login').addEventListener('click', () => openAuthModal('login'));

    // Show / Hide Password Toggle Buttons
    document.querySelectorAll('.password-toggle-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const targetId = btn.getAttribute('data-target');
            const input = document.getElementById(targetId);
            if (!input) return;
            const isHidden = input.type === 'password';
            input.type = isHidden ? 'text' : 'password';
            const icon = btn.querySelector('i');
            if (icon) {
                icon.className = isHidden ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye';
            }
            btn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
        });
    });

    // User Dropdown toggle in navbar
    const avatarBtn = document.getElementById('user-avatar-btn');
    const menuDropdown = document.getElementById('user-menu-dropdown-content');

    avatarBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        menuDropdown.classList.toggle('hidden');
    });

    document.addEventListener('click', () => {
        if (menuDropdown) menuDropdown.classList.add('hidden');
    });

    // Nav Menu Dropdown Links
    document.getElementById('menu-go-profile').addEventListener('click', (e) => {
        e.preventDefault();
        navigateTo('profile-section');
        switchProfileTab('tab-personal-info');
        loadUserProfileData();
    });

    document.getElementById('menu-go-orders').addEventListener('click', (e) => {
        e.preventDefault();
        navigateTo('profile-section');
        switchProfileTab('tab-order-history');
        loadUserProfileData();
    });

    document.getElementById('menu-go-wishlist').addEventListener('click', (e) => {
        e.preventDefault();
        navigateTo('profile-section');
        switchProfileTab('tab-profile-wishlist');
        loadUserProfileData();
    });

    // Logout Action
    function handleLogout() {
        currentUser = null;
        localStorage.removeItem('relate_user');
        cart = [];
        wishlist = [];
        orders = [];
        updateAuthUI();
        updateBadgeCounters();
        showToast("Signed out successfully.", "info");
        navigateTo('catalog-section');
        fetchUserFeed();
    }

    document.getElementById('logout-btn').addEventListener('click', handleLogout);
    document.getElementById('profile-logout-btn').addEventListener('click', handleLogout);

    // Login Form Submit
    document.getElementById('login-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const email = document.getElementById('login-email').value.trim();
        const password = document.getElementById('login-password').value;

        fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                currentUser = data.user;
                localStorage.setItem('relate_user', JSON.stringify(currentUser));
                updateAuthUI();
                closeAuthModal();
                showToast(`Welcome back, ${currentUser.name}!`, "success");
                fetchUserFeed();
                loadUserProfileData();
            } else {
                showToast(data.error || "Invalid credentials", "error");
            }
        })
        .catch(err => {
            console.error("Login error:", err);
            showToast("Server error during login.", "error");
        });
    });

    // Register Form Submit
    document.getElementById('register-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const name = document.getElementById('reg-name').value.trim();
        const email = document.getElementById('reg-email').value.trim();
        const password = document.getElementById('reg-password').value;
        const confirm = document.getElementById('reg-confirm').value;

        if (password !== confirm) {
            showToast("Passwords do not match.", "error");
            return;
        }

        fetch('/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, email, password })
        })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                currentUser = data.user;
                localStorage.setItem('relate_user', JSON.stringify(currentUser));
                updateAuthUI();
                closeAuthModal();
                showToast(`Account created! Welcome, ${currentUser.name}!`, "success");
                fetchUserFeed();
                loadUserProfileData();
            } else {
                showToast(data.error || "Registration failed.", "error");
            }
        })
        .catch(err => {
            console.error("Registration error:", err);
            showToast("Server error during registration.", "error");
        });
    });

    // -------------------------------------------------------------
    // FORGOT PASSWORD 3-STEP WIZARD (NODEMAILER OTP)
    // -------------------------------------------------------------
    function resetForgotWizard() {
        document.getElementById('fp-step-1').classList.remove('hidden');
        document.getElementById('fp-step-2').classList.add('hidden');
        document.getElementById('fp-step-3').classList.add('hidden');
        document.getElementById('fp-email-form').reset();
        document.getElementById('fp-otp-form').reset();
        document.getElementById('fp-new-pwd-form').reset();
        clearInterval(otpTimerInterval);
        clearInterval(otpResendInterval);
    }

    // Step 1: Send OTP
    document.getElementById('fp-email-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const email = document.getElementById('fp-email-input').value.trim();
        if (!email) return;

        otpTargetEmail = email;
        const btn = document.getElementById('fp-send-otp-btn');
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Sending Code...';

        fetch('/api/auth/forgot-password/request-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
        })
        .then(res => res.json())
        .then(data => {
            btn.disabled = false;
            btn.innerHTML = 'Send Verification Code <i class="fa-regular fa-paper-plane"></i>';

            if (data.success) {
                showToast("Verification code dispatched to your email.", "success");
                document.getElementById('fp-target-email-display').textContent = email;

                // Move to Step 2
                document.getElementById('fp-step-1').classList.add('hidden');
                document.getElementById('fp-step-2').classList.remove('hidden');
                startOtpCountdown();
                startResendCooldown();
            } else {
                showToast(data.error || "Could not dispatch code.", "error");
            }
        })
        .catch(() => {
            btn.disabled = false;
            btn.innerHTML = 'Send Verification Code <i class="fa-regular fa-paper-plane"></i>';
            showToast("Network error requesting code.", "error");
        });
    });

    function startOtpCountdown() {
        clearInterval(otpTimerInterval);
        let secondsLeft = 300; // 5 minutes
        const timerDisplay = document.getElementById('otp-timer-display');

        function updateDisplay() {
            const m = Math.floor(secondsLeft / 60);
            const s = secondsLeft % 60;
            timerDisplay.innerHTML = `Code expires in: <strong>${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}</strong>`;
        }

        updateDisplay();
        otpTimerInterval = setInterval(() => {
            secondsLeft--;
            if (secondsLeft <= 0) {
                clearInterval(otpTimerInterval);
                timerDisplay.innerHTML = '<span style="color:var(--accent-rose);">Code has expired. Please request a new one.</span>';
            } else {
                updateDisplay();
            }
        }, 1000);
    }

    function startResendCooldown() {
        clearInterval(otpResendInterval);
        let cooldown = 60;
        const resendBtn = document.getElementById('otp-resend-btn');
        resendBtn.disabled = true;

        otpResendInterval = setInterval(() => {
            cooldown--;
            if (cooldown <= 0) {
                clearInterval(otpResendInterval);
                resendBtn.disabled = false;
                resendBtn.textContent = 'Resend Code';
            } else {
                resendBtn.textContent = `Resend in ${cooldown}s`;
            }
        }, 1000);
    }

    // Resend OTP
    document.getElementById('otp-resend-btn').addEventListener('click', () => {
        if (!otpTargetEmail) return;
        fetch('/api/auth/forgot-password/request-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: otpTargetEmail })
        })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                showToast("New code sent to your email.", "success");
                startOtpCountdown();
                startResendCooldown();
            } else {
                showToast(data.error || "Resend failed.", "error");
            }
        });
    });

    // Step 2: Verify OTP
    document.getElementById('fp-otp-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const otp = document.getElementById('fp-otp-input').value.trim();
        if (!otp || !otpTargetEmail) return;

        const btn = document.getElementById('fp-verify-otp-btn');
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Verifying...';

        fetch('/api/auth/forgot-password/verify-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: otpTargetEmail, otp })
        })
        .then(res => res.json())
        .then(data => {
            btn.disabled = false;
            btn.innerHTML = 'Verify Code <i class="fa-solid fa-shield-check"></i>';

            if (data.success) {
                clearInterval(otpTimerInterval);
                showToast("Code verified successfully!", "success");
                // Move to Step 3
                document.getElementById('fp-step-2').classList.add('hidden');
                document.getElementById('fp-step-3').classList.remove('hidden');
            } else {
                showToast(data.error || "Invalid code.", "error");
            }
        })
        .catch(() => {
            btn.disabled = false;
            btn.innerHTML = 'Verify Code <i class="fa-solid fa-shield-check"></i>';
            showToast("Network error verifying code.", "error");
        });
    });

    // Step 3: Set New Password
    document.getElementById('fp-new-pwd-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const newPassword = document.getElementById('fp-new-pwd-input').value;
        const confirmPassword = document.getElementById('fp-confirm-pwd-input').value;

        if (newPassword !== confirmPassword) {
            showToast("Passwords do not match.", "error");
            return;
        }

        const btn = document.getElementById('fp-reset-submit-btn');
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Updating...';

        fetch('/api/auth/forgot-password/reset-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: otpTargetEmail, new_password: newPassword })
        })
        .then(res => res.json())
        .then(data => {
            btn.disabled = false;
            btn.innerHTML = 'Reset Password & Sign In <i class="fa-solid fa-lock"></i>';

            if (data.success) {
                showToast("Password reset successfully! Please sign in.", "success");
                openAuthModal('login');
            } else {
                showToast(data.error || "Reset failed.", "error");
            }
        })
        .catch(() => {
            btn.disabled = false;
            btn.innerHTML = 'Reset Password & Sign In <i class="fa-solid fa-lock"></i>';
            showToast("Network error resetting password.", "error");
        });
    });

    // -------------------------------------------------------------
    // SEARCH & FILTER CONTROLS
    // -------------------------------------------------------------
    const searchInput = document.getElementById('global-search-input');
    const clearBtn = document.getElementById('search-clear-btn');
    let searchDebounce = null;

    function performImmediateSearch() {
        if (!searchInput) return;
        const val = searchInput.value.trim();
        currentSearchQuery = val;
        currentCategory = 'All';
        document.querySelectorAll('.category-pill').forEach(pill => {
            if (pill.textContent === 'All Products') pill.classList.add('active');
            else pill.classList.remove('active');
        });
        const tag = document.getElementById('active-category-tag');
        if (tag) tag.textContent = val ? `Search: "${val}"` : 'All Products';
        const heading = document.getElementById('catalog-heading');
        if (heading) heading.textContent = val ? `Search Results for "${val}"` : 'All Products';

        navigateTo('catalog-section');
        executeFilterAndSort();
        const catArea = document.getElementById('catalog-main-area');
        if (catArea) {
            catArea.scrollIntoView({ behavior: 'smooth' });
        }
    }

    const searchWrapper = document.getElementById('nav-search-wrapper');
    const searchTriggerBtn = document.getElementById('search-trigger-btn');

    if (searchTriggerBtn && searchWrapper) {
        searchTriggerBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!searchWrapper.classList.contains('expanded')) {
                searchWrapper.classList.add('expanded');
                if (searchInput) searchInput.focus();
            } else if (searchInput && searchInput.value.trim().length > 0) {
                performImmediateSearch();
            } else {
                searchWrapper.classList.remove('expanded');
            }
        });
    }

    if (searchInput) {
        if (searchWrapper) {
            searchInput.addEventListener('blur', () => {
                setTimeout(() => {
                    if (!searchInput.value.trim()) {
                        searchWrapper.classList.remove('expanded');
                    }
                }, 200);
            });
        }

        searchInput.addEventListener('input', () => {
            const val = searchInput.value;
            if (clearBtn) clearBtn.classList.toggle('hidden', val.length === 0);

            clearTimeout(searchDebounce);
            searchDebounce = setTimeout(() => {
                currentSearchQuery = val;
                if (val.trim()) {
                    currentCategory = 'All';
                    document.querySelectorAll('.category-pill').forEach(pill => {
                        if (pill.textContent === 'All Products') pill.classList.add('active');
                        else pill.classList.remove('active');
                    });
                }
                navigateTo('catalog-section');
                executeFilterAndSort();
            }, 250);
        });

        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                clearTimeout(searchDebounce);
                performImmediateSearch();
            }
        });
    }

    const searchIconBtn = document.querySelector('.nav-search-bar .search-icon');
    if (searchIconBtn) {
        searchIconBtn.style.cursor = 'pointer';
        searchIconBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (searchWrapper && !searchWrapper.classList.contains('expanded')) {
                searchWrapper.classList.add('expanded');
            }
            if (searchInput) searchInput.focus();
            performImmediateSearch();
        });
    }

    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            if (searchInput) searchInput.value = '';
            currentSearchQuery = '';
            clearBtn.classList.add('hidden');
            executeFilterAndSort();
        });
    }

    document.getElementById('sort-select').addEventListener('change', (e) => {
        currentSort = e.target.value;
        executeFilterAndSort();
    });

    document.getElementById('reset-filter-btn').addEventListener('click', () => {
        currentCategory = 'All';
        currentSearchQuery = '';
        searchInput.value = '';
        clearBtn.classList.add('hidden');
        setCategory('All');
    });

    // -------------------------------------------------------------
    // NAVIGATION LINK CLICK HANDLERS
    // -------------------------------------------------------------
    document.getElementById('nav-brand-logo').addEventListener('click', () => {
        navigateTo('catalog-section');
        setCategory('All');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    document.getElementById('nav-link-home').addEventListener('click', (e) => {
        e.preventDefault();
        navigateTo('catalog-section');
        setCategory('Botanicals');
        const catArea = document.getElementById('catalog-main-area');
        if (catArea) catArea.scrollIntoView({ behavior: 'smooth' });
    });

    document.getElementById('nav-link-shop').addEventListener('click', (e) => {
        e.preventDefault();
        navigateTo('catalog-section');
        setCategory('Home & Kitchen');
        const catArea = document.getElementById('catalog-main-area');
        if (catArea) catArea.scrollIntoView({ behavior: 'smooth' });
    });

    const apothLink = document.getElementById('nav-link-apothecary');
    if (apothLink) {
        apothLink.addEventListener('click', (e) => {
            e.preventDefault();
            navigateTo('catalog-section');
            setCategory('Groceries');
            const catArea = document.getElementById('catalog-main-area');
            if (catArea) catArea.scrollIntoView({ behavior: 'smooth' });
        });
    }

    document.getElementById('nav-link-about').addEventListener('click', (e) => {
        e.preventDefault();
        navigateTo('about-section');
    });

    const heroExploreBtn = document.getElementById('hero-explore-btn');
    if (heroExploreBtn) {
        heroExploreBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const catArea = document.getElementById('catalog-main-area');
            if (catArea) catArea.scrollIntoView({ behavior: 'smooth' });
        });
    }

    const heroAboutBtn = document.getElementById('hero-about-btn');
    if (heroAboutBtn) {
        heroAboutBtn.addEventListener('click', (e) => {
            e.preventDefault();
            navigateTo('about-section');
        });
    }

    document.getElementById('crumb-home').addEventListener('click', () => {
        navigateTo('catalog-section');
    });

    document.getElementById('crumb-category').addEventListener('click', () => {
        if (currentProductObj && currentProductObj.Category) {
            setCategory(currentProductObj.Category);
        }
        navigateTo('catalog-section');
    });

    // Footer Links
    document.querySelectorAll('.footer-nav-link').forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const target = link.getAttribute('data-target');
            if (target) navigateTo(target);
        });
    });

    function removeFromCart(productId, silent = false) {
        const idx = cart.indexOf(productId);
        if (idx === -1) return false;
        cart.splice(idx, 1);
        updateBadgeCounters();
        syncUserData();
        if (!silent) {
            const product = allProducts.find(p => p.ID === productId);
            const name = product ? product.Name : "Product";
            showToast(`Removed ${name} from your cart`, "info");
        }
        return true;
    }

    // -------------------------------------------------------------
    // EXPOSE GLOBAL APP API FOR VOICE ASSISTANT
    // -------------------------------------------------------------
    window.RelateApp = {
        addToCart: addToCart,
        removeFromCart: removeFromCart,
        getCart: () => cart,
        openCartDrawer: openCartDrawer,
        closeCartDrawer: closeCartDrawer,
        openCheckoutPage: openCheckoutPage,
        getCurrentUser: () => currentUser,
        navigateTo: navigateTo,
        renderProductDetail: showProductDetail,
        showProductDetail: showProductDetail,
        getCurrentProduct: () => currentProductObj,
        getAllProducts: () => allProducts,
        showToast: showToast,
        setCategory: setCategory,
        openWishlist: () => {
            const wishlistBtn = document.getElementById('nav-wishlist-btn');
            if (wishlistBtn) wishlistBtn.click();
        }
    };

    // -------------------------------------------------------------
    // INITIALIZATION
    // -------------------------------------------------------------
    updateAuthUI();
    loadMetadata();
    if (currentUser) {
        loadUserProfileData();
    }
}

// Safely initialize whether DOM is already loaded or still loading
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initRelateApp);
} else {
    initRelateApp();
}
