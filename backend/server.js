const express = require("express");
const cors = require("cors");
const db = require("./db");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const path = require("path");
const crypto = require("crypto");
const axios = require("axios");

const app = express();

app.use(cors());
app.use(express.json());

// MAKE UPLOADS FOLDER ACCESSIBLE
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// IMAGE STORAGE SETTINGS
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, path.join(__dirname, "uploads"));
    },

    filename: (req, file, cb) => {
        const uniqueName = Date.now() + "-" + crypto.randomBytes(8).toString("hex");
        const extension = path.extname(file.originalname).toLowerCase();

        cb(null, uniqueName + extension);
    }
});

// ALLOW ONLY JPG, PNG AND WEBP
const upload = multer({
    storage: storage,

    limits: {
        fileSize: 5 * 1024 * 1024
    },

    fileFilter: (req, file, cb) => {
        const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

        if (allowedTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error("Only JPG, PNG and WEBP images are allowed."));
        }
    }
});

// JWT AUTHENTICATION MIDDLEWARE
function authenticateToken(req, res, next) {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.split(" ")[1];

    if (!token) {
        return res.status(401).json({
            message: "Access token required"
        });
    }

    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
        if (err) {
            return res.status(403).json({
                message: "Invalid or expired token"
            });
        }

        req.user = user;
        next();
    });
}

// VERIFY USER TOKEN
function verifyToken(req, res, next) {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({
            message: "Access denied. Please login."
        });
    }

    const token = authHeader.split(" ")[1];

    try {
        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        req.user = decoded;
        next();

    } catch (error) {
        return res.status(401).json({
            message: "Invalid or expired token."
        });
    }
}

// OWNER-ONLY ACCESS
function verifyOwner(req, res, next) {
    if (req.user.role !== "owner") {
        return res.status(403).json({
            message: "Owner access required."
        });
    }

    next();
}

app.get("/", (req, res) => {
    res.send("Plateproof Backend is Running!");
});

app.get("/test-db", async (req, res) => {
    try {
        const [rows] = await db.query("SELECT 1 AS connected");

        res.json({
            message: "MySQL Connected Successfully!",
            result: rows
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Database connection failed"
        });
    }
});

// GET ALL RESTAURANTS
app.get("/api/restaurants", async (req, res) => {
    try {
        const [rows] = await db.query(
            "SELECT * FROM restaurants ORDER BY id DESC"
        );

        const restaurants = rows.map(item => ({
            id: item.id,
            name: item.name,
            cuisine: item.cuisine,
            address: item.address,
            price: Number(item.price),
            rating: Number(item.rating),
            hype: item.hype,
            type: item.type,
            open: Boolean(item.is_open),
            lat: Number(item.latitude),
            lng: Number(item.longitude),
            image: item.image_url,
            description: item.description,

            // PUBLIC CONTACT DETAILS
            contact_number: item.show_phone
                ? item.contact_number
                : null,

            official_email: item.show_email
                ? item.official_email
                : null,

            show_phone: Boolean(item.show_phone),
            show_email: Boolean(item.show_email)
        }));

        res.json(restaurants);

    } catch (error) {
        console.error("Restaurant API Error:", error);

        res.status(500).json({
            message: "Unable to fetch restaurants"
        });
    }
});

// ADD NEW RESTAURANT WITH IMAGE UPLOAD
app.post(
    "/api/restaurants",
    authenticateToken,
    (req, res, next) => {
        if (!["customer", "owner"].includes(req.user.role)) {
            return res.status(403).json({
                message: "Only customers and restaurant owners can add listings."
            });
        }

        next();
    },
    upload.single("image"),
    async (req, res) => {
        try {
            const {
                name,
                cuisine,
                address,
                price,
                description,
                type,
                open,
                contact_number,
                official_email,
                show_phone,
                show_email
            } = req.body;

            if (!name || !cuisine || !address) {
                return res.status(400).json({
                    message: "Name, cuisine and address are required."
                });
            }

            // CHECK RESTAURANT IMAGE
            if (!req.file) {
                return res.status(400).json({
                    message: "Please upload a restaurant image."
                });
            }

            // CONTACT VISIBILITY SETTINGS
            const showPhone = show_phone === "true";
            const showEmail = show_email === "true";

            const phone = contact_number?.trim() || null;
            const email = official_email?.trim() || null;

            if (showPhone && !phone) {
                return res.status(400).json({
                    message: "Enter a phone number before making it public."
                });
            }

            if (showEmail && !email) {
                return res.status(400).json({
                    message: "Enter an email before making it public."
                });
            }

            // IMAGE PATH TO SAVE IN MYSQL
            const imagePath = "/uploads/" + req.file.filename;

            // FIND RESTAURANT LOCATION
            const locationResponse = await axios.get(
                "https://nominatim.openstreetmap.org/search",
                {
                    params: {
                        q: address + ", India",
                        format: "jsonv2",
                        limit: 1,
                        countrycodes: "in"
                    },
                    headers: {
                        "User-Agent": "PlateproofApp/1.0"
                    },
                    timeout: 10000
                }
            );

            if (!locationResponse.data.length) {
                return res.status(400).json({
                    message: "Location not found. Enter a complete address."
                });
            }

            const latitude = Number(locationResponse.data[0].lat);
            const longitude = Number(locationResponse.data[0].lon);

            // SAVE RESTAURANT DETAILS
            const sql = `
                INSERT INTO restaurants
                (
                    name, cuisine, address, price, description,
                    image_url, type, is_open, latitude, longitude,
                    contact_number, official_email,
                    show_phone, show_email, owner_id
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `;

            const values = [
                name.trim(),
                cuisine,
                address.trim(),
                price === "" || price == null ? null : Number(price),
                description || null,
                imagePath,
                type || null,
                open === "false" ? 0 : 1,
                latitude,
                longitude,
                phone,
                email,
                showPhone && phone ? 1 : 0,
                showEmail && email ? 1 : 0,
                req.user.id
            ];

            const [result] = await db.query(sql, values);

            res.status(201).json({
                message: "Restaurant added successfully!",
                restaurantId: result.insertId,
                image: imagePath
            });

        } catch (error) {
            console.error("Add Restaurant Error:", error);

            res.status(500).json({
                message: "Unable to add restaurant. Please try again."
            });
        }
    }
);

// GET RESTAURANTS BELONGING TO LOGGED-IN USER
app.get(
    "/api/my-restaurants",
    verifyToken,
    async (req, res) => {
        try {
            const [restaurants] = await db.query(
                `SELECT *
                 FROM restaurants
                 WHERE owner_id = ?
                 ORDER BY id DESC`,
                [req.user.id]
            );

            res.json(restaurants);

        } catch (error) {
            console.error("My Restaurants Error:", error);

            res.status(500).json({
                message: "Unable to fetch your restaurants."
            });
        }
    }
);

// ADD NEW MENU ITEM
app.post("/api/menus", async (req, res) => {
    try {
        const {
            restaurant_id,
            name,
            price,
            category,
            availability
        } = req.body;

        if (!restaurant_id || !name || !price || Number(price) <= 0) {
            return res.status(400).json({
                message: "Please provide valid menu details"
            });
        }

        const sql = `
            INSERT INTO menus
            (restaurant_id, name, price, category, availability)
            VALUES (?, ?, ?, ?, ?)
        `;

        const values = [
            restaurant_id,
            name,
            Number(price),
            category || null,
            availability === "Available" ? 1 : 0
        ];

        const [result] = await db.query(sql, values);

        res.status(201).json({
            message: "Menu item added successfully!",
            menuId: result.insertId
        });

    } catch (error) {
        console.error("Menu API Error:", error);

        res.status(500).json({
            message: "Unable to add menu item"
        });
    }
});

// GET MENU ITEMS FROM DATABASE
app.get("/api/menus/:restaurant_id", async (req, res) => {
    try {
        const restaurantId = Number(req.params.restaurant_id);

        if (!Number.isInteger(restaurantId) || restaurantId <= 0) {
            return res.status(400).json({
                message: "Invalid restaurant ID"
            });
        }

        const [rows] = await db.query(
            "SELECT * FROM menus WHERE restaurant_id = ? ORDER BY id DESC",
            [restaurantId]
        );

        res.json(rows);

    } catch (error) {
        console.error("Fetch Menu Error:", error);

        res.status(500).json({
            message: "Unable to fetch menu items"
        });
    }
});

// DELETE MENU ITEM
app.delete("/api/menus/:id", async (req, res) => {
    try {
        const menuId = Number(req.params.id);

        if (!Number.isInteger(menuId) || menuId <= 0) {
            return res.status(400).json({
                message: "Invalid menu ID"
            });
        }

        const [result] = await db.query(
            "DELETE FROM menus WHERE id = ?",
            [menuId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Menu item not found"
            });
        }

        res.json({
            message: "Menu item deleted successfully!"
        });

    } catch (error) {
        console.error("Delete Menu Error:", error);

        res.status(500).json({
            message: "Unable to delete menu item"
        });
    }
});

// UPDATE MENU ITEM
app.put("/api/menus/:id", async (req, res) => {
    try {
        const menuId = Number(req.params.id);

        const {
            name,
            price,
            category,
            availability
        } = req.body;

        if (!Number.isInteger(menuId) || menuId <= 0 ||
            !name || !Number.isFinite(Number(price)) || Number(price) <= 0) {
            return res.status(400).json({
                message: "Please provide valid menu details"
            });
        }

        const sql = `
            UPDATE menus
            SET name = ?, price = ?, category = ?, availability = ?
            WHERE id = ?
        `;

        const values = [
            name.trim(),
            Number(price),
            category || null,
            availability === "Available" ? 1 : 0,
            menuId
        ];

        const [result] = await db.query(sql, values);

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Menu item not found"
            });
        }

        res.json({
            message: "Menu item updated successfully!"
        });

    } catch (error) {
        console.error("Update Menu Error:", error);

        res.status(500).json({
            message: "Unable to update menu item"
        });
    }
});
// USER REGISTRATION API
app.post("/api/register", async (req, res) => {
    try {
        const { name, email, password, role } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({
                message: "Please fill in all required fields."
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                message: "Password must contain at least 8 characters."
            });
        }

        const userRole = role || "customer";

        if (!["customer", "owner"].includes(userRole)) {
            return res.status(400).json({
                message: "Invalid account role."
            });
        }

        const [existingUsers] = await db.query(
            "SELECT id FROM users WHERE email = ?",
            [email.trim().toLowerCase()]
        );

        if (existingUsers.length > 0) {
            return res.status(409).json({
                message: "Email is already registered."
            });
        }

        const hashedPassword = await bcrypt.hash(password, 12);

        const [result] = await db.query(
            `INSERT INTO users (name, email, password, role)
             VALUES (?, ?, ?, ?)`,
            [
                name.trim(),
                email.trim().toLowerCase(),
                hashedPassword,
                userRole
            ]
        );

        res.status(201).json({
            message: "Registration successful!",
            userId: result.insertId
        });

    } catch (error) {
        console.error("Registration Error:", error);

        res.status(500).json({
            message: "Unable to register user."
        });
    }
});


// USER LOGIN API
app.post("/api/login", async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                message: "Please enter email and password."
            });
        }

        const [users] = await db.query(
            "SELECT * FROM users WHERE email = ?",
            [email.trim().toLowerCase()]
        );

        if (users.length === 0) {
            return res.status(401).json({
                message: "Invalid email or password."
            });
        }

        const user = users[0];

        const passwordMatch = await bcrypt.compare(
            password,
            user.password
        );

        if (!passwordMatch) {
            return res.status(401).json({
                message: "Invalid email or password."
            });
        }

        const token = jwt.sign(
            {
                id: user.id,
                role: user.role
            },
            process.env.JWT_SECRET,
            {
                expiresIn: "1d"
            }
        );

        res.json({
            message: "Login successful!",
            token: token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role
            }
        });

    } catch (error) {
        console.error("Login Error:", error);

        res.status(500).json({
            message: "Unable to login."
        });
    }
});


// GET SAVED RESTAURANTS
app.get("/api/favorites", authenticateToken, async (req, res) => {
    try {
        const userId = req.user.id;

        const [favorites] = await db.query(
            `SELECT restaurants.*
             FROM favorites
             JOIN restaurants
             ON favorites.restaurant_id = restaurants.id
             WHERE favorites.user_id = ?`,
            [userId]
        );

        res.json(favorites);

    } catch (error) {
        console.error("Get Favorites Error:", error);

        res.status(500).json({
            message: "Unable to fetch saved restaurants"
        });
    }
});


// SAVE A RESTAURANT TO FAVORITES
app.post("/api/favorites/:restaurantId", authenticateToken, async (req, res) => {
    try {
        const userId = req.user.id;
        const restaurantId = Number(req.params.restaurantId);

        if (!Number.isInteger(restaurantId) || restaurantId <= 0) {
            return res.status(400).json({
                message: "Invalid restaurant ID"
            });
        }

        const [restaurants] = await db.query(
            "SELECT id FROM restaurants WHERE id = ?",
            [restaurantId]
        );

        if (restaurants.length === 0) {
            return res.status(404).json({
                message: "Restaurant not found"
            });
        }

        await db.query(
            "INSERT INTO favorites (user_id, restaurant_id) VALUES (?, ?)",
            [userId, restaurantId]
        );

        res.status(201).json({
            message: "Restaurant saved successfully!"
        });

    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                message: "Restaurant is already saved"
            });
        }

        console.error("Save Favorite Error:", error);

        res.status(500).json({
            message: "Unable to save restaurant"
        });
    }
});


// REMOVE A RESTAURANT FROM FAVORITES
app.delete("/api/favorites/:restaurantId", authenticateToken, async (req, res) => {
    try {
        const userId = req.user.id;
        const restaurantId = Number(req.params.restaurantId);

        if (!Number.isInteger(restaurantId) || restaurantId <= 0) {
            return res.status(400).json({
                message: "Invalid restaurant ID"
            });
        }

        const [result] = await db.query(
            "DELETE FROM favorites WHERE user_id = ? AND restaurant_id = ?",
            [userId, restaurantId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Saved restaurant not found"
            });
        }

        res.json({
            message: "Restaurant removed from favorites!"
        });

    } catch (error) {
        console.error("Remove Favorite Error:", error);

        res.status(500).json({
            message: "Unable to remove restaurant"
        });
    }
});


// ======================================
// CUSTOMER REVIEWS API
// ======================================

// CUSTOMER REVIEW WITH PHOTO UPLOAD
app.post(
    "/api/reviews",
    authenticateToken,
    upload.array("photos", 4),
    async (req, res) => {
        let connection;

        try {
            const { restaurant_id, rating, comment } = req.body;

            if (!restaurant_id || !rating) {
                return res.status(400).json({
                    message: "Restaurant ID and rating are required"
                });
            }

            if (
                !Number.isFinite(Number(rating)) ||
                Number(rating) < 1 ||
                Number(rating) > 5
            ) {
                return res.status(400).json({
                    message: "Rating must be between 1 and 5"
                });
            }

            if (req.user.role !== "customer") {
                return res.status(403).json({
                    message: "Only customers can submit reviews"
                });
            }

            connection = await db.getConnection();
            await connection.beginTransaction();

            const [result] = await connection.query(
                `INSERT INTO reviews
                (user_id, restaurant_id, rating, comment)
                VALUES (?, ?, ?, ?)`,
                [
                    req.user.id,
                    restaurant_id,
                    rating,
                    comment || null
                ]
            );

            const reviewId = result.insertId;

            // SAVE PHOTO PATHS IN MYSQL
            for (const file of req.files || []) {
                const imagePath = "/uploads/" + file.filename;

                await connection.query(
                    `INSERT INTO review_photos
                    (review_id, image_path)
                    VALUES (?, ?)`,
                    [reviewId, imagePath]
                );
            }

            await connection.commit();

            res.status(201).json({
                message: "Review and photos submitted successfully!",
                reviewId: reviewId,
                photoCount: (req.files || []).length
            });

        } catch (error) {
            if (connection) {
                await connection.rollback();
            }

            console.error("Add Review Error:", error);

            if (error.code === "ER_DUP_ENTRY") {
                return res.status(409).json({
                    message: "You have already reviewed this restaurant"
                });
            }

            res.status(500).json({
                message: "Unable to submit review"
            });

        } finally {
            if (connection) {
                connection.release();
            }
        }
    }
);


// GET REVIEWS WITH CUSTOMER PHOTOS
app.get("/api/reviews/:restaurantId", async (req, res) => {
    try {
        const restaurantId = Number(req.params.restaurantId);

        if (!Number.isInteger(restaurantId) || restaurantId <= 0) {
            return res.status(400).json({
                message: "Invalid restaurant ID"
            });
        }

        const [reviews] = await db.query(
            `SELECT
                reviews.id,
                reviews.rating,
                reviews.comment,
                reviews.created_at,
                users.name AS customer_name
            FROM reviews
            JOIN users ON reviews.user_id = users.id
            WHERE reviews.restaurant_id = ?
            ORDER BY reviews.created_at DESC`,
            [restaurantId]
        );

        // LOAD PHOTOS FOR EACH REVIEW
        for (const review of reviews) {
            const [photos] = await db.query(
                `SELECT id, image_path
                 FROM review_photos
                 WHERE review_id = ?`,
                [review.id]
            );

            review.photos = photos;
        }

        res.json(reviews);

    } catch (error) {
        console.error("Get Reviews Error:", error);

        res.status(500).json({
            message: "Unable to load reviews"
        });
    }
});
// SERVER START
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
    console.log(`Plateproof server running on port ${PORT}`);
});