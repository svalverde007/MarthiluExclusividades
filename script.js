const SHEET_CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vShGJ3eJN5tpmt4EgjK-fLy40ybjkE_d4fs2MfOhKJFRRpYg0TbA4g5MI_T7NrOWHaw6baAG-IQhHFA/pub?output=csv";
const BACKUP_CSV_URL = "productos-respaldo.csv";
let products = [];

function parseCSV(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(cell); cell = ""; }
    else if (char === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (char !== "\r") cell += char;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function rowsToProducts(rows) {
  const clean = value => String(value || "").replace(/[<>"]/g, "").trim();
  const header = rows[0].map(name => clean(name).replace(/^\uFEFF/, "").toLowerCase());
  return rows.slice(1).map(cells => {
    const row = Object.fromEntries(header.map((name, index) => [name, cells[index]]));
    const rawPrice = clean(row.precio).replace("$", "").replace(",", ".");
    const extras = clean(row.fotos_extra).split("|").map(item => item.trim()).filter(Boolean);
    const product = {
      id: clean(row.codigo),
      name: clean(row.nombre),
      category: clean(row.categoria),
      price: rawPrice !== "" && !Number.isNaN(Number(rawPrice)) ? Number(rawPrice) : null,
      image: clean(row.foto),
      soldOut: ["si", "sí", "x", "1", "true"].includes(clean(row.agotado).toLowerCase())
    };
    if (extras.length) product.gallery = [product.image, ...extras];
    return product;
  }).filter(product => product.id && product.name && product.category && product.image && !product.soldOut);
}

async function fetchProducts(url) {
  const response = await fetch(url, { cache: "no-cache" });
  if (!response.ok) throw new Error(`Error ${response.status}`);
  const loaded = rowsToProducts(parseCSV(await response.text()));
  if (loaded.length === 0) throw new Error("La hoja no tiene productos");
  return loaded;
}

async function loadProducts() {
  try {
    return { items: await fetchProducts(SHEET_CSV_URL), backup: false };
  } catch (error) {
    console.warn("No se pudo leer la hoja de Google, se usa el respaldo.", error);
    return { items: await fetchProducts(BACKUP_CSV_URL), backup: true };
  }
}

const collections = [
  { name: "Regalos especiales", icon: "fa-gift", description: "Sorpresas pensadas para celebrar y compartir." },
  { name: "Hogar y decoración", icon: "fa-house", description: "Aromas y detalles para dar vida a tus espacios." },
  { name: "Accesorios", icon: "fa-gem", description: "Pequeños acentos para acompañar tu estilo." },
  { name: "Cuidado personal", icon: "fa-spa", description: "Un momento para consentirte o regalar bienestar." },
  { name: "Ropa", icon: "fa-shirt", description: "Blusas y prendas para completar tu estilo." },
  { name: "Carteras", icon: "fa-bag-shopping", description: "Carteras con detalles florales en varios estilos." },
  { name: "Tecnología", icon: "fa-microchip", description: "Audio, accesorios móviles, iluminación y gadgets." }
];

const productsGrid = document.getElementById("products-grid");
const collectionGrid = document.getElementById("collection-grid");
const productsSection = document.getElementById("products-section");
const productsHeading = document.getElementById("products-heading");
const catalogStatus = document.getElementById("catalog-status");
const searchInput = document.getElementById("search-input");
const sortSelect = document.getElementById("sort-select");
const cartModal = document.getElementById("cart-modal");
const cartCount = document.getElementById("cart-count");
const cartItemsContainer = document.getElementById("cart-items");
const cartTotalPrice = document.getElementById("cart-total-price");
const galleryModal = document.getElementById("gallery-modal");
const galleryMainImage = document.getElementById("gallery-main-image");
const galleryPosition = document.getElementById("gallery-position");
const galleryThumbnails = document.getElementById("gallery-thumbnails");

let activeCategory = null;
let showingProducts = false;
let cart = [];
let activeGallery = null;
let activeGalleryIndex = 0;

function restoreCart() {
  try {
    const savedCart = JSON.parse(localStorage.getItem("marthilu-cart") || "[]");
    if (Array.isArray(savedCart)) {
      cart = savedCart
        .filter(item => products.some(product => product.id === item.id) && Number(item.quantity) > 0)
        .map(item => ({ ...products.find(product => product.id === item.id), quantity: Number(item.quantity) }));
    }
  } catch {
    cart = [];
  }
}

function formatPrice(price) {
  return new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(price);
}

function renderCollections() {
  const availableCollections = [...collections];
  products.forEach(product => {
    if (!availableCollections.some(collection => collection.name === product.category)) {
      availableCollections.push({ name: product.category, icon: "fa-box-open", description: `Productos de ${product.category.toLocaleLowerCase("es")}.` });
    }
  });

  collectionGrid.innerHTML = availableCollections.filter(collection => products.some(product => product.category === collection.name)).map((collection, index) => {
    const count = products.filter(product => product.category === collection.name).length;
    const cover = products.find(product => product.category === collection.name);
    return `<button class="collection-card collection-card-${index + 1}" type="button" data-category="${collection.name}">
      <img class="collection-cover" src="${cover.image}" alt="" loading="lazy">
      <span class="collection-copy"><strong>${collection.name}</strong><span>${collection.description}</span></span>
      <span class="collection-meta"><span>${count} ${count === 1 ? "producto" : "productos"}</span><i class="fa-solid fa-arrow-right" aria-hidden="true"></i></span>
    </button>`;
  }).join("");
}

function renderGallery() {
  if (!activeGallery) return;
  document.getElementById("gallery-eyebrow").textContent = `COLECCIÓN ${activeGallery.category.toLocaleUpperCase("es")}`;
  document.getElementById("gallery-title").textContent = activeGallery.name;
  galleryMainImage.src = activeGallery.gallery[activeGalleryIndex];
  galleryMainImage.alt = `${activeGallery.name}, foto ${activeGalleryIndex + 1}`;
  galleryPosition.textContent = `${activeGalleryIndex + 1} / ${activeGallery.gallery.length}`;
  galleryThumbnails.innerHTML = activeGallery.gallery.map((image, index) => `<button class="gallery-thumbnail${index === activeGalleryIndex ? " is-active" : ""}" type="button" data-gallery-index="${index}" aria-label="Ver foto ${index + 1}" aria-current="${index === activeGalleryIndex ? "true" : "false"}">
    <img src="${image}" alt="" loading="lazy">
  </button>`).join("");
  galleryThumbnails.querySelector(".is-active")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function openGallery(productId) {
  activeGallery = products.find(product => product.id === productId && product.gallery);
  if (!activeGallery) return;
  activeGalleryIndex = 0;
  renderGallery();
  galleryModal.classList.add("active");
  galleryModal.removeAttribute("inert");
  galleryModal.setAttribute("aria-hidden", "false");
  document.getElementById("gallery-close").focus();
}

function closeGallery() {
  galleryModal.classList.remove("active");
  galleryModal.setAttribute("inert", "");
  galleryModal.setAttribute("aria-hidden", "true");
  activeGallery = null;
}

function moveGallery(direction) {
  if (!activeGallery) return;
  activeGalleryIndex = (activeGalleryIndex + direction + activeGallery.gallery.length) % activeGallery.gallery.length;
  renderGallery();
}

function getVisibleProducts() {
  const query = searchInput.value.trim().toLocaleLowerCase("es");
  const matches = products.filter(product => {
    const matchesCategory = !activeCategory || product.category === activeCategory;
    const matchesSearch = !query || `${product.name} ${product.category}`.toLocaleLowerCase("es").includes(query);
    return matchesCategory && matchesSearch;
  });

  if (sortSelect.value === "low-high") matches.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
  if (sortSelect.value === "high-low") matches.sort((a, b) => (b.price ?? -Infinity) - (a.price ?? -Infinity));
  if (sortSelect.value === "name") matches.sort((a, b) => a.name.localeCompare(b.name, "es"));
  return matches;
}

function renderProducts() {
  const visibleProducts = getVisibleProducts();
  productsGrid.innerHTML = visibleProducts.map(product => `<article class="product-card">
    ${product.gallery
      ? `<button class="product-image gallery-cover" type="button" data-open-gallery="${product.id}" aria-label="Ver las ${product.gallery.length} fotos de ${product.name}">
          <img src="${product.image}" alt="${product.name}" loading="lazy">
          <span class="gallery-count"><i class="fa-regular fa-images" aria-hidden="true"></i> ${product.gallery.length} fotos</span>
        </button>`
      : `<div class="product-image"><img src="${product.image}" alt="${product.name}" loading="lazy"></div>`}
    <p class="product-category">${product.category}</p>
    <h3>${product.name}</h3>
    <div class="product-card-bottom"><strong>${product.price == null ? "Consultar precio" : formatPrice(product.price)}</strong>
      ${product.price == null
        ? `<button class="inquire-product" type="button" data-inquire-product="${product.id}" aria-label="Consultar precio de ${product.name}"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i></button>`
        : `<button class="add-product" type="button" data-add-product="${product.id}" aria-label="Añadir ${product.name} al pedido"><i class="fa-solid fa-plus" aria-hidden="true"></i></button>`}
    </div>
  </article>`).join("");

  if (visibleProducts.length === 0) {
    productsGrid.innerHTML = `<p class="empty-results"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><strong>No encontramos productos</strong><span>Prueba con otro nombre o explora las colecciones.</span></p>`;
  }

  const query = searchInput.value.trim();
  productsHeading.textContent = activeCategory || (query ? `Resultados para “${query}”` : "Todos los productos");
  catalogStatus.textContent = query
    ? `${visibleProducts.length} ${visibleProducts.length === 1 ? "resultado" : "resultados"} en ${products.length} productos`
    : activeCategory
      ? `${visibleProducts.length} productos en esta colección`
      : `Explora ${new Set(products.map(product => product.category)).size} colecciones y ${products.length} productos`;
}

function updateView() {
  collectionGrid.hidden = showingProducts;
  productsSection.hidden = !showingProducts;
  document.getElementById("categories-tab").classList.toggle("is-active", !showingProducts);
  document.getElementById("all-products-tab").classList.toggle("is-active", showingProducts && !activeCategory);
  if (showingProducts) renderProducts();
  else catalogStatus.textContent = `Explora ${new Set(products.map(product => product.category)).size} colecciones y ${products.length} productos`;
}

function updateCart() {
  const itemCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  cartCount.textContent = itemCount;
  cartTotalPrice.textContent = formatPrice(total);
  localStorage.setItem("marthilu-cart", JSON.stringify(cart));

  if (cart.length === 0) {
    cartItemsContainer.innerHTML = `<p class="empty-cart"><i class="fa-solid fa-bag-shopping" aria-hidden="true"></i><span>Tu pedido está vacío.</span></p>`;
    return;
  }

  cartItemsContainer.innerHTML = cart.map(item => `<article class="cart-item">
    <div><h3>${item.name}</h3><p>
      <button type="button" data-change="-1" data-id="${item.id}" aria-label="Restar uno">−</button>
      ${item.quantity} × ${formatPrice(item.price)}
      <button type="button" data-change="1" data-id="${item.id}" aria-label="Sumar uno">+</button></p></div>
    <strong>${formatPrice(item.quantity * item.price)}</strong>
    <button class="remove-item" type="button" data-remove-product="${item.id}" aria-label="Quitar ${item.name}"><i class="fa-solid fa-trash-can" aria-hidden="true"></i></button>
  </article>`).join("");
}

function openCart() {
  cartModal.classList.add("active");
  cartModal.removeAttribute("inert");
  cartModal.setAttribute("aria-hidden", "false");
  document.getElementById("close-cart-btn").focus();
}

function closeCart() {
  cartModal.classList.remove("active");
  cartModal.setAttribute("inert", "");
  cartModal.setAttribute("aria-hidden", "true");
  document.getElementById("open-cart-btn").focus();
}

document.getElementById("categories-tab").addEventListener("click", () => {
  activeCategory = null;
  showingProducts = false;
  searchInput.value = "";
  updateView();
});

document.getElementById("all-products-tab").addEventListener("click", () => {
  activeCategory = null;
  showingProducts = true;
  searchInput.value = "";
  updateView();
});

document.getElementById("back-to-collections").addEventListener("click", () => {
  activeCategory = null;
  showingProducts = false;
  searchInput.value = "";
  updateView();
});

collectionGrid.addEventListener("click", event => {
  const card = event.target.closest("[data-category]");
  if (!card) return;
  activeCategory = card.dataset.category;
  showingProducts = true;
  updateView();
});

searchInput.addEventListener("input", () => {
  if (searchInput.value.trim()) {
    activeCategory = null;
    showingProducts = true;
  } else if (!activeCategory) {
    showingProducts = false;
  }
  updateView();
});

searchInput.addEventListener("keydown", event => {
  if (event.key === "Enter" && searchInput.value.trim()) {
    activeCategory = null;
    showingProducts = true;
    updateView();
    productsSection.scrollIntoView({ behavior: "smooth", block: "start" });
  }
});

document.addEventListener("keydown", event => {
  if (event.key === "/" && document.activeElement !== searchInput && !cartModal.classList.contains("active")) {
    event.preventDefault();
    searchInput.focus();
  }
  if (event.key === "Escape" && cartModal.classList.contains("active")) closeCart();
  if (event.key === "Escape" && galleryModal.classList.contains("active")) closeGallery();
});

sortSelect.addEventListener("change", renderProducts);
productsGrid.addEventListener("click", event => {
  const galleryButton = event.target.closest("[data-open-gallery]");
  if (galleryButton) {
    openGallery(galleryButton.dataset.openGallery);
    return;
  }
  const inquiryButton = event.target.closest("[data-inquire-product]");
  if (inquiryButton) {
    const product = products.find(item => item.id === inquiryButton.dataset.inquireProduct);
    if (product) {
      const message = `Hola Marthilu Exclusividades, quisiera consultar el precio de ${product.name}.`;
      window.open(`https://wa.me/593992301548?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
    }
    return;
  }
  const button = event.target.closest("[data-add-product]");
  if (!button) return;
  const product = products.find(item => item.id === button.dataset.addProduct);
  if (!product) return;
  const existingItem = cart.find(item => item.id === product.id);
  if (existingItem) existingItem.quantity += 1;
  else cart.push({ ...product, quantity: 1 });
  updateCart();
  openCart();
});

cartItemsContainer.addEventListener("click", event => {
  const change = event.target.closest("[data-change]");
  if (change) {
    const item = cart.find(product => product.id === change.dataset.id);
    if (item) item.quantity = Math.max(1, item.quantity + Number(change.dataset.change));
    updateCart();
    return;
  }
  const button = event.target.closest("[data-remove-product]");
  if (!button) return;
  cart = cart.filter(item => item.id !== button.dataset.removeProduct);
  updateCart();
});

document.getElementById("open-cart-btn").addEventListener("click", openCart);
document.getElementById("close-cart-btn").addEventListener("click", closeCart);
document.getElementById("cart-overlay").addEventListener("click", closeCart);
document.getElementById("gallery-close").addEventListener("click", closeGallery);
document.getElementById("gallery-overlay").addEventListener("click", closeGallery);
document.getElementById("gallery-previous").addEventListener("click", () => moveGallery(-1));
document.getElementById("gallery-next").addEventListener("click", () => moveGallery(1));
galleryThumbnails.addEventListener("click", event => {
  const thumbnail = event.target.closest("[data-gallery-index]");
  if (!thumbnail) return;
  activeGalleryIndex = Number(thumbnail.dataset.galleryIndex);
  renderGallery();
});
galleryModal.addEventListener("keydown", event => {
  if (event.key === "ArrowLeft") moveGallery(-1);
  if (event.key === "ArrowRight") moveGallery(1);
});
document.getElementById("checkout-btn").addEventListener("click", () => {
  if (cart.length === 0) {
    cartItemsContainer.innerHTML = `<p class="empty-cart"><i class="fa-solid fa-bag-shopping" aria-hidden="true"></i><span>Añade un producto antes de enviar tu pedido.</span></p>`;
    return;
  }

  const lines = cart.map(item => `• ${item.name} (x${item.quantity}) - ${formatPrice(item.price * item.quantity)}`);
  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const message = `Hola Marthilu Exclusividades, quisiera realizar este pedido:\n\n${lines.join("\n")}\n\nTotal estimado: ${formatPrice(total)}`;
  window.open(`https://wa.me/593992301548?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
});

async function startCatalog() {
  catalogStatus.textContent = "Cargando catálogo...";
  try {
    const { items, backup } = await loadProducts();
    products = items;
    restoreCart();
    renderCollections();
    updateCart();
    updateView();
    if (backup) catalogStatus.textContent += " (versión guardada: puede no estar actualizada)";
  } catch (error) {
    console.error(error);
    catalogStatus.textContent = "No pudimos cargar el catálogo. Escríbenos por WhatsApp y te ayudamos.";
  }
}

startCatalog();
