
/* ==========================================
   PLATEPROOF - NEW APPLICATION
   USER SIDE + HOTEL SIDE + MAP + HYPE
========================================== */

// 1. NEW DEMONSTRATION RESTAURANT DATA

let restaurants = [];

// LOAD RESTAURANTS FROM MYSQL DATABASE
async function loadRestaurants() {
    try {
        const response = await fetch("http://localhost:5000/api/restaurants");

        if (!response.ok) {
            throw new Error("Failed to load restaurants");
        }

        restaurants = await response.json();

        console.log("Restaurants loaded from MySQL:", restaurants);

        renderRestaurants();

        // LOAD RESTAURANTS INTO MENU DROPDOWN
        const menuRestaurant = document.getElementById("menuRestaurant");

        if (menuRestaurant) {
            menuRestaurant.innerHTML =
                '<option value="">Select a restaurant</option>';

            restaurants.forEach(restaurant => {
                const option = document.createElement("option");

                option.value = restaurant.id;
                option.textContent = restaurant.name;

                menuRestaurant.appendChild(option);
            });
        }

    } catch (error) {
        console.error("Restaurant loading error:", error);
        alert("Unable to load restaurants. Please check the backend server.");
    }
}


// 2. APPLICATION STATE

let activeRole = "user";
let activeHype = "all";
let savedRestaurants = new Set();
let selectedRestaurant = null;
let userPosition = null;

let menuItems = [
    {
        id: 1,
        name: "Signature House Special",
        price: 280,
        category: "Main course",
        availability: "Available"
    },
    {
        id: 2,
        name: "Seasonal Dessert",
        price: 150,
        category: "Dessert",
        availability: "Available"
    }
];


// 3. HELPER FUNCTIONS

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

function money(value) {
    return "₹" + Number(value).toLocaleString("en-IN");
}

function distanceBetween(lat1, lon1, lat2, lon2) {
    const R = 6371;

    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;

    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1 * Math.PI / 180) *
        Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) ** 2;

    return 2 * R * Math.atan2(
        Math.sqrt(a),
        Math.sqrt(1 - a)
    );
}

function notify(message) {
    const toast = document.createElement("div");

    toast.textContent = message;
    toast.style.cssText = `
        position:fixed;
        bottom:25px;
        left:50%;
        transform:translateX(-50%);
        background:#171713;
        color:white;
        padding:13px 20px;
        border-radius:7px;
        font-size:11px;
        z-index:2000;
        box-shadow:0 5px 20px #0003;
    `;

    document.body.appendChild(toast);

    setTimeout(() => toast.remove(), 2200);
}


// 4. SWITCH BETWEEN USER AND HOTEL

document.querySelectorAll(".role-btn").forEach(button => {

    button.addEventListener("click", () => {

        activeRole = button.dataset.role;

        document.querySelectorAll(".role-btn").forEach(btn => {
            btn.classList.toggle("active", btn === button);
        });

        document.getElementById("userView").hidden =
            activeRole !== "user";

        document.getElementById("hotelView").hidden =
            activeRole !== "hotel";

        if (activeRole === "user") {
            setTimeout(() => map.invalidateSize(), 150);
        }

        window.scrollTo({
            top: 0,
            behavior: "smooth"
        });

    });

});


// 5. INITIALISE THE MAP

const map = L.map("map").setView(
    [12.9716, 77.5946],
    12
);

L.tileLayer(
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }
).addTo(map);

const markerLayer = L.layerGroup().addTo(map);

const markers = new Map();

function markerIcon(restaurant) {

    let markerClass = "custom-marker";

    if (restaurant.type === "hidden") {
        markerClass += " marker-hidden";
    } else if (restaurant.type === "budget") {
        markerClass += " marker-popular";
    }

    return L.divIcon({
        className: "",
        html: `
            <div class="${markerClass}">
                <span>${restaurant.hype}</span>
            </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 36]
    });

}


// 6. MAP MARKERS

function updateMap(items) {

    markerLayer.clearLayers();
    markers.clear();

    items.forEach(restaurant => {

        const marker = L.marker(
            [restaurant.lat, restaurant.lng],
            { icon: markerIcon(restaurant) }
        );

        marker.bindPopup(`
            <strong>${escapeHTML(restaurant.name)}</strong>
            <br>
            ${escapeHTML(restaurant.cuisine)}
            <br>
            <b>Hype: ${restaurant.hype}/100</b>
        `);

        marker.addTo(markerLayer);

        marker.on("click", () => {
            highlightRestaurant(restaurant.id);
        });

        markers.set(restaurant.id, marker);

    });

}

function highlightRestaurant(id) {

    document.querySelectorAll(".restaurant-card").forEach(card => {

        card.classList.toggle(
            "selected",
            Number(card.dataset.id) === id
        );

    });

}

function focusRestaurant(id) {

    const restaurant = restaurants.find(item => item.id === id);

    if (!restaurant) return;

    map.flyTo(
        [restaurant.lat, restaurant.lng],
        15,
        { duration: 0.8 }
    );

    const marker = markers.get(id);

    if (marker) {
        setTimeout(() => marker.openPopup(), 500);
    }

    highlightRestaurant(id);

}


// 7. FILTER RESTAURANTS

function getFilteredRestaurants() {

    const query = document.getElementById("searchInput")
        .value.trim().toLowerCase();

    const budget = document.getElementById("budgetFilter").value;

    const distance = document.getElementById("distanceFilter").value;

    const openOnly = document.getElementById("openFilter").checked;

    const savedOnly = document.getElementById("savedButton")
        .classList.contains("show-saved");

    let results = restaurants.filter(restaurant => {

        const matchesSearch = [
            restaurant.name,
            restaurant.cuisine,
            restaurant.address,
            restaurant.description
        ].join(" ").toLowerCase().includes(query);

        const matchesHype =
            activeHype === "all" ||
            (activeHype === "top" && restaurant.rating >= 4.7) ||
            (activeHype === "budget" && restaurant.price <= 300) ||
            restaurant.type === activeHype;

        let matchesBudget = true;

        if (budget === "low") {
            matchesBudget = restaurant.price < 300;
        }

        if (budget === "mid") {
            matchesBudget =
                restaurant.price >= 300 &&
                restaurant.price <= 700;
        }

        if (budget === "high") {
            matchesBudget = restaurant.price > 700;
        }

        const matchesOpen =
            !openOnly || restaurant.open;

        let matchesDistance = true;

        if (distance !== "all" && userPosition) {

            const km = distanceBetween(
                userPosition.lat,
                userPosition.lng,
                restaurant.lat,
                restaurant.lng
            );

            matchesDistance = km <= Number(distance);

        }

        const matchesSaved =
            !savedOnly || savedRestaurants.has(restaurant.id);

        return matchesSearch &&
            matchesHype &&
            matchesBudget &&
            matchesOpen &&
            matchesDistance &&
            matchesSaved;

    });

    const sort = document.getElementById("sortFilter").value;

    if (sort === "rating") {
        results.sort((a, b) => b.rating - a.rating);
    } else if (sort === "price") {
        results.sort((a, b) => a.price - b.price);
    } else {
        results.sort((a, b) => b.hype - a.hype);
    }

    return results;

}


// 8. DISPLAY RESTAURANTS

function renderRestaurants() {

    const results = getFilteredRestaurants();

    const list = document.getElementById("restaurantList");

    list.innerHTML = "";

    document.getElementById("noResults").hidden =
        results.length !== 0;

    results.forEach(restaurant => {

        const saved = savedRestaurants.has(restaurant.id);

        const card = document.createElement("article");

        card.className = "restaurant-card";
        card.dataset.id = restaurant.id;

        
        card.innerHTML = `

        <img
        src="${escapeHTML(
            restaurant.image
                ? (restaurant.image.startsWith("http")
                    ? restaurant.image
                    : `http://localhost:5000${restaurant.image.startsWith("/") ? "" : "/"}${restaurant.image}`)
                : ""
            )}"
        alt="${escapeHTML(restaurant.name)}"
        loading="lazy"
    >

        <div class="restaurant-info">

            <div class="restaurant-meta">

                <span class="restaurant-type">
                    ${escapeHTML(restaurant.cuisine.toUpperCase())}
                </span>

                <span class="restaurant-rating">
                    ★ ${restaurant.rating}
                </span>

            </div>

            <h3>${escapeHTML(restaurant.name)}</h3>

            <p>${escapeHTML(restaurant.address)}</p>

            <p>
                ${money(restaurant.price)} for two
                · ${restaurant.open ? "Open" : "Closed"}
            </p>

            <div class="restaurant-bottom">

                <span class="hype-score">
                    HYPE ${restaurant.hype}
                </span>

            </div>

            <div class="restaurant-actions">

                <button class="save-restaurant"
                    data-save="${restaurant.id}"
                    aria-label="Save restaurant">
                    ${saved ? "♥" : "♡"}
                </button>

                <button data-map="${restaurant.id}">
                    View map ↗
                </button>

                <button class="secondary-btn"
                    data-reviews="${restaurant.id}">
                    Reviews ↗
                </button>

                ${
                    restaurant.show_phone && restaurant.contact_number
                    ? `
                        <a
                            class="secondary-btn"
                            href="tel:${encodeURIComponent(restaurant.contact_number)}"
                        >
                            Call
                        </a>
                    `
                    : ""
                }

                ${
                    restaurant.show_email && restaurant.official_email
                    ? `
                        <a
                            class="secondary-btn"
                            href="mailto:${encodeURIComponent(restaurant.official_email)}"
                        >
                            Email
                        </a>
                    `
                    : ""
                }

                </div>

            </div>

        </div>
    `;

        list.appendChild(card);

    });

    updateMap(results);

}
// OPEN REVIEWS WITH CUSTOMER FOOD PHOTOS
async function openReviews(restaurantId) {

    const restaurant = restaurants.find(
        item => Number(item.id) === restaurantId
    );

    if (!restaurant) {
        notify("Restaurant not found.");
        return;
    }

    document.getElementById("reviewRestaurantName").textContent =
        restaurant.name + " - Reviews";

    document.getElementById("reviewRestaurantId").value =
        restaurantId;

    const reviewList = document.getElementById("customerReviewList");

    reviewList.innerHTML = "<p>Loading reviews...</p>";

    document.getElementById("reviewsDialog").showModal();

    try {

        const response = await fetch(
            `http://localhost:5000/api/reviews/${restaurantId}`
        );

        const reviews = await response.json();

        if (!response.ok) {
            throw new Error("Unable to load reviews");
        }

        if (reviews.length === 0) {
            reviewList.innerHTML = "<p>No reviews yet. Be the first!</p>";
            return;
        }

        reviewList.innerHTML = reviews.map(review => {

            const photosHTML = (review.photos || []).map(photo => `
                <img
                    src="http://localhost:5000${photo.image_path}"
                    alt="Customer food photo"
                    class="review-food-photo"
                    loading="lazy"
                >
            `).join("");

            return `
                <div class="customer-review">

                    <h4>${escapeHTML(review.customer_name)}</h4>

                    <p class="review-stars">
                        ${"★".repeat(Number(review.rating))}
                    </p>

                    <p>
                        ${escapeHTML(review.comment || "No comment provided.")}
                    </p>

                    <div class="review-photo-gallery">
                        ${photosHTML}
                    </div>

                </div>
            `;

        }).join("");

    } catch (error) {

        console.error("Review Loading Error:", error);

        reviewList.innerHTML = "<p>Unable to load reviews.</p>";

    }
}

// LOAD SAVED RESTAURANTS FROM MYSQL
async function loadFavorites() {
    const token = sessionStorage.getItem("plateproofToken");

    if (!token) {
        savedRestaurants.clear();
        renderRestaurants();
        return;
    }

    try {
        const response = await fetch(
            "http://localhost:5000/api/favorites",
            {
                method: "GET",
                headers: {
                    "Authorization": `Bearer ${token}`
                }
            }
        );

        if (!response.ok) {
            throw new Error("Unable to load saved restaurants");
        }

        const favorites = await response.json();

        savedRestaurants = new Set(
            favorites.map(restaurant => Number(restaurant.id))
        );

        renderRestaurants();

        console.log("Favorites loaded from MySQL:", favorites);

    } catch (error) {
        console.error("Load Favorites Error:", error);
        notify("Unable to load saved restaurants.");
    }
}

// 9. HYPE FILTER BUTTONS

document.querySelectorAll(".hype-chip").forEach(button => {

    button.addEventListener("click", () => {

        document.querySelectorAll(".hype-chip").forEach(btn => {
            btn.classList.remove("active");
        });

        button.classList.add("active");

        activeHype = button.dataset.hype;

        renderRestaurants();

    });

});


// 10. SEARCH AND FILTER EVENTS

document.getElementById("searchBtn").addEventListener(
    "click",
    renderRestaurants
);

document.getElementById("searchInput").addEventListener(
    "input",
    renderRestaurants
);

document.getElementById("budgetFilter").addEventListener(
    "change",
    renderRestaurants
);

document.getElementById("distanceFilter").addEventListener(
    "change",
    renderRestaurants
);

document.getElementById("openFilter").addEventListener(
    "change",
    renderRestaurants
);

document.getElementById("sortFilter").addEventListener(
    "change",
    renderRestaurants
);


// 11. RESTAURANT CARD ACTIONS

document.getElementById("restaurantList").addEventListener(
    "click",
    async event => {

        const saveButton = event.target.closest("[data-save]");

        const mapButton = event.target.closest("[data-map]");
        const reviewsButton = event.target.closest("[data-reviews]");

        if (reviewsButton) {
            const restaurantId = Number(reviewsButton.dataset.reviews);
                openReviews(restaurantId);
        return;
        }

       if (saveButton) {

        const id = Number(saveButton.dataset.save);

        const token = sessionStorage.getItem("plateproofToken");

        if (!token) {
            notify("Please login to save restaurants.");
            loginDialog.showModal();
        return;
        }

        const isSaved = savedRestaurants.has(id);

        try {

        const response = await fetch(
            `http://localhost:5000/api/favorites/${id}`,
            {
                method: isSaved ? "DELETE" : "POST",
                headers: {
                    "Authorization": `Bearer ${token}`
                }
            }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Unable to update favorites");
        }

        if (isSaved) {
            savedRestaurants.delete(id);
            notify("Removed from saved places");
        } else {
            savedRestaurants.add(id);
            notify("Restaurant saved ♥");
        }

        renderRestaurants();

        } catch (error) {
        console.error("Favorite Error:", error);
        notify(error.message);
        }

        return;
        }
        if (mapButton) {

            focusRestaurant(Number(mapButton.dataset.map));

            return;

        }

        const card = event.target.closest(".restaurant-card");

        if (card) {
            focusRestaurant(Number(card.dataset.id));
        }

    }
);


// 12. SAVED RESTAURANTS

document.getElementById("savedButton").addEventListener(
    "click",
    event => {

        const button = event.currentTarget;

        button.classList.toggle("show-saved");

        notify(
            button.classList.contains("show-saved")
                ? "Showing saved restaurants"
                : "Showing all restaurants"
        );

        renderRestaurants();

    }
);


// 13. RESET FILTERS

document.getElementById("resetFilters").addEventListener(
    "click",
    () => {

        document.getElementById("searchInput").value = "";
        document.getElementById("budgetFilter").value = "all";
        document.getElementById("distanceFilter").value = "all";
        document.getElementById("openFilter").checked = false;
        document.getElementById("savedButton")
            .classList.remove("show-saved");

        activeHype = "all";

        document.querySelectorAll(".hype-chip").forEach(button => {
            button.classList.toggle(
                "active",
                button.dataset.hype === "all"
            );
        });

        renderRestaurants();

    }
);


// 14. USER LOCATION

document.getElementById("locateButton").addEventListener(
    "click",
    () => {

        if (!navigator.geolocation) {
            notify("Location is not supported by this browser.");
            return;
        }

        notify("Requesting your location...");

        navigator.geolocation.getCurrentPosition(

            position => {

                userPosition = {
                    lat: position.coords.latitude,
                    lng: position.coords.longitude
                };

                map.flyTo(
                    [userPosition.lat, userPosition.lng],
                    14
                );

                L.circleMarker(
                    [userPosition.lat, userPosition.lng],
                    {
                        radius: 9,
                        color: "#7956e8",
                        fillColor: "#7956e8",
                        fillOpacity: 0.8
                    }
                ).addTo(map)
                 .bindPopup("Your current location");

                renderRestaurants();

                notify("Your location is updated.");

            },

            () => {
                notify("Location unavailable. Check browser permission.");
            },

            { enableHighAccuracy: true, timeout: 10000 }
        );

    }
);


// 15. HOTEL DASHBOARD NAVIGATION

function openOwnerPanel(panel) {

    document.querySelectorAll(".owner-panel").forEach(section => {

        section.hidden = section.id !== `panel-${panel}`;

    });

    document.querySelectorAll(".owner-nav").forEach(button => {

        button.classList.toggle(
            "active",
            button.dataset.panel === panel
        );

    });

    const titles = {
        overview: "Overview",
        listing: "My listing",
        menu: "Menu manager",
        reviews: "Customer reviews",
        performance: "Performance"
    };

    document.getElementById("ownerTitle").textContent =
        titles[panel] || "Overview";

}

document.querySelectorAll(".owner-nav").forEach(button => {

    button.addEventListener("click", () => {
        openOwnerPanel(button.dataset.panel);
    });

});

document.querySelectorAll("[data-go]").forEach(button => {

    button.addEventListener("click", () => {
        openOwnerPanel(button.dataset.go);
    });

});


// 16. RESTAURANT DETAILS FORM

document.getElementById("restaurantForm").addEventListener(
    "submit",
    event => {

        event.preventDefault();

        const form = new FormData(event.currentTarget);

        const name = form.get("name").trim();
        const cuisine = form.get("cuisine");
        const address = form.get("address").trim();
        const price = Number(form.get("price"));
        const lat = Number(form.get("lat"));
        const lng = Number(form.get("lng"));

        if (!name || !cuisine || !address || price <= 0) {
            notify("Please enter valid restaurant details.");
            return;
        }

        if (!Number.isFinite(lat) || !Number.isFinite(lng) ||
            lat < -90 || lat > 90 || lng < -180 || lng > 180) {
            notify("Please enter valid map coordinates.");
            return;
        }

        notify("Restaurant details updated in this demo.");

    }
);


// 17. ADD RESTAURANT DIALOG

const dialog = document.getElementById("addRestaurantDialog");

document.getElementById("addRestaurantButton").addEventListener(
    "click",
    () => dialog.showModal()
);

document.getElementById("closeDialog").addEventListener(
    "click",
    () => dialog.close()
);
// CREATE RESTAURANT WITH IMAGE UPLOAD
const newRestaurantForm = document.getElementById("newRestaurantForm");
console.log("Restaurant form found:", newRestaurantForm);

newRestaurantForm.addEventListener("submit", async event => {
    console.log("CREATE RESTAURANT SUBMIT EVENT FIRED");
    event.preventDefault();

    const token = sessionStorage.getItem("plateproofToken");
    const savedUser = sessionStorage.getItem("plateproofUser");
    console.log("TOKEN:", token);
    console.log("SAVED USER:", savedUser);

    if (!token || !savedUser) {
        notify("Please login as a restaurant owner.");
        dialog.close();
        loginDialog.showModal();
        return;
    }

    const user = JSON.parse(savedUser);
    console.log("USER ROLE:", user.role);

    if (!["customer", "owner"].includes(user.role)) {
    notify("Your account cannot create restaurant listings.");
    return;
    }

    const submitButton = newRestaurantForm.querySelector(
        'button[type="submit"]'
    );

    if (submitButton.disabled) return;

    const formData = new FormData(newRestaurantForm);

    const name = formData.get("name")?.trim();
    const cuisine = formData.get("cuisine");
    const address = formData.get("address")?.trim();
    const price = Number(formData.get("price"));
    const imageFile = newRestaurantForm.elements.image.files[0];

    if (!name || !cuisine || !address || !price || price <= 0) {
        notify("Please enter valid restaurant details.");
        return;
    }

    if (!imageFile) {
        notify("Please select a restaurant image.");
        return;
    }

    // SEND CHECKBOX VALUES IN THE FORMAT EXPECTED BY BACKEND
    formData.set(
        "show_phone",
        newRestaurantForm.elements.show_phone.checked ? "true" : "false"
    );

    formData.set(
        "show_email",
        newRestaurantForm.elements.show_email.checked ? "true" : "false"
    );

    submitButton.disabled = true;
    submitButton.textContent = "Creating...";

    try {
        const response = await fetch(
            "http://localhost:5000/api/restaurants",
            {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${token}`
                },
                body: formData
            }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.message || "Unable to create restaurant."
            );
        }

        newRestaurantForm.reset();
        dialog.close();

        await loadRestaurants();

        notify("Restaurant created successfully! 💜");

    } catch (error) {
        console.error("Create Restaurant Error:", error);
        notify(error.message);

    } finally {
        submitButton.disabled = false;
        submitButton.textContent = "Create listing";
    }
});
// LOAD MENU ITEMS FROM MYSQL DATABASE
async function loadMenuItems(restaurantId) {
    try {
        const response = await fetch(
            `http://localhost:5000/api/menus/${restaurantId}`
        );

        if (!response.ok) {
            throw new Error("Failed to load menu items");
        }

        const rows = await response.json();

        menuItems = rows.map(item => ({
            id: item.id,
            restaurant_id: item.restaurant_id,
            name: item.name,
            price: Number(item.price),
            category: item.category,
            availability: item.availability
                ? "Available"
                : "Unavailable"
        }));

        renderMenu();

    } catch (error) {
        console.error("Load Menu Error:", error);
        notify("Unable to load menu items.");
    }
}

// 18. MENU MANAGER

function renderMenu() {

    const list = document.getElementById("menuList");

    list.innerHTML = "";

    if (menuItems.length === 0) {
        list.innerHTML = "<p>No menu items added yet.</p>";
        return;
    }

    menuItems.forEach(item => {

        const row = document.createElement("div");

        row.className = "menu-item";

        row.innerHTML = `

            <div>
                <strong>${escapeHTML(item.name)}</strong>
                <small>
                    ${escapeHTML(item.category)}
                    · ${escapeHTML(item.availability)}
                    · ${money(item.price)}
                </small>
            </div>

            <div>
                <button data-edit-menu="${item.id}">
                    Edit
                </button>

                <button data-delete-menu="${item.id}">
                    Remove
                </button>
            </div>

        `;

        list.appendChild(row);

    });

}


// ADD MENU ITEM

document.getElementById("menuForm").addEventListener(
    "submit",
    async event => {

        event.preventDefault();

        const form = new FormData(event.currentTarget);
        const menuForm = event.currentTarget;

        const restaurantId = document.getElementById("menuRestaurant").value;
        const name = form.get("dish").trim();
        const price = Number(form.get("price"));
        const category = form.get("category");
        const availability = form.get("availability");

        if (!restaurantId) {
            notify("Please select a restaurant.");
            return;
        }

        if (!name || price <= 0) {
            notify("Enter a valid dish and price.");
            return;
        }

        const newMenuItem = {
            restaurant_id: Number(restaurantId),
            name: name,
            price: price,
            category: category,
            availability: availability
        };

        try {

            const response = await fetch("http://localhost:5000/api/menus", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(newMenuItem)
            });

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.message || "Unable to add menu item");
            }

            menuForm.reset();

            notify("Menu item saved successfully!");

        } catch (error) {

            console.error("Add Menu Error:", error);

            notify("Unable to save menu item.");

        }

    }
);

// LOAD MENU WHEN RESTAURANT IS SELECTED
document.getElementById("menuRestaurant").addEventListener(
    "change",
    event => {
        const restaurantId = event.target.value;

        if (restaurantId) {
            loadMenuItems(restaurantId);
        } else {
            menuItems = [];
            renderMenu();
        }
    }
);

// DELETE MENU ITEM

document.getElementById("menuList").addEventListener(
    "click",
    async event => {

        const button = event.target.closest("[data-delete-menu]");

        if (!button) return;

        const id = Number(button.dataset.deleteMenu);

        try {

            const response = await fetch(
                `http://localhost:5000/api/menus/${id}`,
                {
                    method: "DELETE"
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.message || "Unable to delete menu item");
            }

            const restaurantId = document.getElementById("menuRestaurant").value;

            await loadMenuItems(restaurantId);

            notify("Menu item removed successfully!");

        } catch (error) {

            console.error("Delete Menu Error:", error);

            notify("Unable to remove menu item.");

        }

    }
);

// EDIT MENU ITEM
document.getElementById("menuList").addEventListener(
    "click",
    async event => {

        const button = event.target.closest("[data-edit-menu]");

        if (!button) return;

        const id = Number(button.dataset.editMenu);

        const item = menuItems.find(menu => menu.id === id);

        if (!item) return;

        const name = prompt("Enter dish name:", item.name);
        if (name === null) return;

        const price = prompt("Enter price:", item.price);
        if (price === null) return;

        const category = prompt("Enter category:", item.category);
        if (category === null) return;

        const availability = prompt(
            "Enter Available or Unavailable:",
            item.availability
        );
        if (availability === null) return;

        if (!name.trim() || !Number.isFinite(Number(price)) || Number(price) <= 0) {
            notify("Please enter valid menu details.");
            return;
        }

        if (!["Available", "Unavailable"].includes(availability.trim())) {
            notify("Availability must be Available or Unavailable.");
            return;
        }

        try {
            const response = await fetch(
                `http://localhost:5000/api/menus/${id}`,
                {
                    method: "PUT",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        name: name.trim(),
                        price: Number(price),
                        category: category.trim(),
                        availability: availability.trim()
                    })
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.message || "Unable to update menu item");
            }

            const restaurantId = document.getElementById("menuRestaurant").value;

            await loadMenuItems(restaurantId);

            notify("Menu item updated successfully!");

        } catch (error) {
            console.error("Edit Menu Error:", error);
            notify("Unable to update menu item.");
        }
    }
);


// 19. INITIALISE APP

loadRestaurants();
loadFavorites();
renderMenu();

console.log("Plateproof new application started.");

// 20. LOGIN AND REGISTER FUNCTIONALITY

const loginDialog = document.getElementById("loginDialog");
const registerDialog = document.getElementById("registerDialog");

// OPEN LOGIN
document.getElementById("loginOpenButton").addEventListener("click", () => {
    loginDialog.showModal();
});

// OPEN REGISTER
document.getElementById("registerOpenButton").addEventListener("click", () => {
    registerDialog.showModal();
});

// CLOSE DIALOGS
document.getElementById("closeLogin").addEventListener("click", () => {
    loginDialog.close();
});

document.getElementById("closeRegister").addEventListener("click", () => {
    registerDialog.close();
});

// SWITCH BETWEEN LOGIN AND REGISTER
document.getElementById("switchToRegister").addEventListener("click", () => {
    loginDialog.close();
    registerDialog.showModal();
});

document.getElementById("switchToLogin").addEventListener("click", () => {
    registerDialog.close();
    loginDialog.showModal();
});

// REGISTER ACCOUNT
document.getElementById("registerForm").addEventListener("submit", async event => {
    event.preventDefault();

    const registerForm = event.currentTarget;

    const name = document.getElementById("registerName").value.trim();
    const email = document.getElementById("registerEmail").value.trim();
    const password = document.getElementById("registerPassword").value;
    const role = document.getElementById("registerRole").value;

    const message = document.getElementById("registerMessage");

    try {
        const response = await fetch("http://localhost:5000/api/register", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ name, email, password, role })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Registration failed");
        }

        registerForm.reset();

        message.textContent = "Account created successfully! Please login.";
        message.style.color = "green";

    } catch (error) {
        message.textContent = error.message;
        message.style.color = "red";
    }
});

// LOGIN ACCOUNT
document.getElementById("loginForm").addEventListener("submit", async event => {
    event.preventDefault();

    const loginForm = event.currentTarget;

    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;

    const message = document.getElementById("loginMessage");

    try {
        const response = await fetch("http://localhost:5000/api/login", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ email, password })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Login failed");
        }

        sessionStorage.setItem("plateproofToken", result.token);
        sessionStorage.setItem("plateproofUser", JSON.stringify(result.user));
        updateProfileUI();

        loginForm.reset();

        message.textContent = "Login successful!";
        message.style.color = "green";

        loginDialog.close();

        notify("Welcome to Plateproof, " + result.user.name + "!");

        const role = result.user.role === "owner" ? "hotel" : "user";

        document.querySelector(`.role-btn[data-role="${role}"]`).click();

    } catch (error) {
        message.textContent = error.message;
        message.style.color = "red";
    }
});

// SHOW / HIDE PASSWORD

document.getElementById("showRegisterPassword").addEventListener("change", event => {
    document.getElementById("registerPassword").type =
        event.target.checked ? "text" : "password";
});

document.getElementById("showLoginPassword").addEventListener("change", event => {
    document.getElementById("loginPassword").type =
        event.target.checked ? "text" : "password";
});

// 21. USER PROFILE AND LOGOUT

const profileDialog = document.getElementById("profileDialog");
const profileButton = document.getElementById("profileButton");

function updateProfileUI() {

    const savedUser = sessionStorage.getItem("plateproofUser");

    if (savedUser) {
        const user = JSON.parse(savedUser);

        profileButton.textContent = user.name.charAt(0).toUpperCase();

        document.getElementById("profileName").textContent =
            user.name;

        document.getElementById("profileRole").textContent =
            user.role === "owner"
                ? "Restaurant Owner"
                : "Customer";

    } else {

        profileButton.textContent = "V";

        document.getElementById("profileName").textContent =
            "Guest";

        document.getElementById("profileRole").textContent =
            "Not logged in";
    }
}

// OPEN PROFILE
profileButton.addEventListener("click", () => {
    updateProfileUI();
    profileDialog.showModal();
});

// CLOSE PROFILE
document.getElementById("closeProfile").addEventListener("click", () => {
    profileDialog.close();
});

// LOGOUT
document.getElementById("logoutButton").addEventListener("click", () => {

    sessionStorage.removeItem("plateproofToken");
    sessionStorage.removeItem("plateproofUser");

    profileDialog.close();

    updateProfileUI();

    document.querySelector('.role-btn[data-role="user"]').click();

    notify("You have logged out successfully!");
});

// LOAD PROFILE WHEN APPLICATION STARTS
updateProfileUI();
// CLOSE REVIEWS DIALOG
document.getElementById("closeReviews").addEventListener("click", () => {
    document.getElementById("reviewsDialog").close();
});


// SUBMIT CUSTOMER REVIEW WITH PHOTOS
document.getElementById("customerReviewForm").addEventListener(
    "submit",
    async event => {

        event.preventDefault();

        const token = sessionStorage.getItem("plateproofToken");

        if (!token) {
            notify("Please login to submit a review.");
            document.getElementById("reviewsDialog").close();
            loginDialog.showModal();
            return;
        }

        const restaurantId = Number(
            document.getElementById("reviewRestaurantId").value
        );

        const rating = Number(
            document.getElementById("reviewRating").value
        );

        const comment = document.getElementById("reviewComment").value.trim();

        const photoInput = document.getElementById("reviewPhotos");
        const photos = photoInput.files;

        if (!rating) {
            notify("Please select a rating.");
            return;
        }

        if (photos.length > 4) {
            notify("You can upload a maximum of 4 photos.");
            return;
        }

        try {

            const formData = new FormData();

            formData.append("restaurant_id", restaurantId);
            formData.append("rating", rating);
            formData.append("comment", comment);

            for (const photo of photos) {
                formData.append("photos", photo);
            }

            const response = await fetch(
                "http://localhost:5000/api/reviews",
                {
                    method: "POST",
                    headers: {
                        "Authorization": `Bearer ${token}`
                    },
                    body: formData
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.message || "Unable to submit review");
            }

            const successMessage = document.getElementById("reviewSuccessMessage");

                successMessage.textContent =
                "✓ Your review and photos were submitted successfully! 💜";

                successMessage.style.display = "block";

            event.currentTarget.reset();

            await openReviews(restaurantId);

        } catch (error) {

            console.error("Review Submission Error:", error);

            notify(error.message);

        }

    }
);