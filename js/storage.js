/**
 * storage.js — Data layer
 * All localStorage reads and writes go through here.
 * The rest of the app never calls localStorage directly.
 *
 * Responsibilities:
 *   - Reviews  (CRUD)
 *   - Auth     (multi-user store, session management)
 *   - Watchlist (per-user)
 *   - Poster cache
 */

// ─────────────────────────────────────────────
// STORAGE KEYS
// ─────────────────────────────────────────────
var STORAGE = {
  USERS:        "mv_users",          // array of user objects
  SESSION:      "mv_session",        // { id, name, email } of current user
  REVIEWS:      REVIEWS_KEY,         // defined in data.js
  WATCHLIST:    WATCHLIST_KEY,        // defined in data.js
  POSTER_CACHE: "mv_poster_cache_v5",
};

// ─────────────────────────────────────────────
// GENERIC HELPERS
// ─────────────────────────────────────────────

function storageGet(key, fallback) {
  try {
    var raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

function storageSet(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (_) {
    return false;
  }
}

function storageRemove(key) {
  try { localStorage.removeItem(key); } catch (_) {}
}


// ─────────────────────────────────────────────
// AUTH — multi-user system
// ─────────────────────────────────────────────

var Auth = {

  /** Return all registered users */
  getUsers: function () {
    return storageGet(STORAGE.USERS, []);
  },

  /** Return the currently logged-in user, or null */
  getSession: function () {
    return storageGet(STORAGE.SESSION, null);
  },

  /** True if someone is logged in */
  isLoggedIn: function () {
    return Auth.getSession() !== null;
  },

  /**
   * Register a new user.
   * Returns { ok: true } or { ok: false, error: "message" }
   */
  signup: function (name, email, password) {
    if (!name || !email || !password) {
      return { ok: false, error: "All fields are required." };
    }

    var emailLower = email.toLowerCase().trim();

    // Validate email format
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) {
      return { ok: false, error: "Please enter a valid email address." };
    }

    // Validate password strength
    var pwCheck = Auth._checkPasswordStrength(password);
    if (!pwCheck.ok) return pwCheck;

    var users = Auth.getUsers();

    // Check duplicate email
    if (users.some(function (u) { return u.email === emailLower; })) {
      return { ok: false, error: "An account with this email already exists." };
    }

    var newUser = {
      id:           "u_" + Date.now(),
      name:         name.trim(),
      email:        emailLower,
      passwordHash: Auth._simpleHash(password),
      createdAt:    new Date().toISOString(),
    };

    users.push(newUser);
    storageSet(STORAGE.USERS, users);

    // Auto-login after signup
    var session = { id: newUser.id, name: newUser.name, email: newUser.email };
    storageSet(STORAGE.SESSION, session);

    return { ok: true, user: session };
  },

  /**
   * Log in with email + password.
   * Returns { ok: true, user } or { ok: false, error }
   */
  login: function (email, password) {
    if (!email || !password) {
      return { ok: false, error: "Please enter your email and password." };
    }

    var emailLower = email.toLowerCase().trim();
    var users      = Auth.getUsers();
    var match      = users.find(function (u) { return u.email === emailLower; });

    if (!match) {
      return { ok: false, error: "No account found with that email." };
    }

    if (match.passwordHash !== Auth._simpleHash(password)) {
      return { ok: false, error: "Incorrect password." };
    }

    var session = { id: match.id, name: match.name, email: match.email };
    storageSet(STORAGE.SESSION, session);
    return { ok: true, user: session };
  },

  /** End the current session */
  logout: function () {
    storageRemove(STORAGE.SESSION);
  },

  /** Redirect to login page if not logged in (call from protected pages) */
  requireLogin: function (redirectTo) {
    if (!Auth.isLoggedIn()) {
      window.location.href = redirectTo || "login.html";
    }
  },

  /**
   * Minimal password strength check.
   * Returns { ok: true } or { ok: false, error, strength: 0-4 }
   */
  _checkPasswordStrength: function (pw) {
    if (pw.length < 8) {
      return { ok: false, error: "Password must be at least 8 characters.", strength: 0 };
    }
    var score = 0;
    if (/[A-Z]/.test(pw)) score++;
    if (/[a-z]/.test(pw)) score++;
    if (/[0-9]/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw)) score++;

    if (score < 2) {
      return { ok: false, error: "Password needs uppercase, lowercase, a number, and a special character.", strength: score };
    }
    return { ok: true, strength: score };
  },

  /**
   * djb2 hash — not cryptographically secure, but good enough for a
   * localStorage-only portfolio project where no real data is at stake.
   * (Real apps use bcrypt/scrypt on a server.)
   */
  _simpleHash: function (str) {
    var hash = 5381;
    for (var i = 0; i < str.length; i++) {
      hash = ((hash << 5) + hash) + str.charCodeAt(i);
      hash = hash & hash; // convert to 32-bit integer
    }
    return hash.toString(16);
  },

  /** Derive the strength label from a score (0-4) */
  strengthLabel: function (score) {
    return ["", "Weak", "Fair", "Good", "Strong"][score] || "";
  },
};


// ─────────────────────────────────────────────
// REVIEWS
// ─────────────────────────────────────────────

var Reviews = {

  getAll: function () {
    return storageGet(STORAGE.REVIEWS, []);
  },

  /** All reviews for a specific movie name (case-insensitive) */
  getForMovie: function (movieName) {
    var lower = movieName.toLowerCase();
    return Reviews.getAll().filter(function (r) {
      return r.movieName.toLowerCase() === lower;
    });
  },

  add: function (reviewData) {
    var session = Auth.getSession();
    var list    = Reviews.getAll();
    var review  = Object.assign({}, reviewData, {
      id:        "r_" + Date.now(),
      createdAt: new Date().toISOString(),
      userId:    session ? session.id   : "anon",
      user:      session ? session.name : "Anonymous",
      likes:     0,
    });
    list.unshift(review);
    storageSet(STORAGE.REVIEWS, list);
    return review;
  },

  delete: function (reviewId) {
    var list = Reviews.getAll().filter(function (r) { return r.id !== reviewId; });
    storageSet(STORAGE.REVIEWS, list);
  },

  edit: function (reviewId, updates) {
    var list = Reviews.getAll().map(function (r) {
      if (r.id !== reviewId) return r;
      return Object.assign({}, r, updates, { editedAt: new Date().toISOString() });
    });
    storageSet(STORAGE.REVIEWS, list);
  },

  like: function (reviewId) {
    var liked = storageGet("mv_liked_reviews", []);
    if (liked.indexOf(reviewId) !== -1) return; // already liked
    var list = Reviews.getAll().map(function (r) {
      if (r.id !== reviewId) return r;
      return Object.assign({}, r, { likes: (r.likes || 0) + 1 });
    });
    liked.push(reviewId);
    storageSet("mv_liked_reviews", liked);
    storageSet(STORAGE.REVIEWS, list);
  },

  isLiked: function (reviewId) {
    return storageGet("mv_liked_reviews", []).indexOf(reviewId) !== -1;
  },

  /** Average rating for a movie, or null if no reviews */
  avgRating: function (movieName) {
    var reviews = Reviews.getForMovie(movieName);
    if (!reviews.length) return null;
    var sum = reviews.reduce(function (t, r) { return t + Number(r.rating); }, 0);
    return parseFloat((sum / reviews.length).toFixed(1));
  },

  exportCSV: function () {
    var reviews = Reviews.getAll();
    if (!reviews.length) { alert("No reviews to export!"); return; }

    var rows = [["Movie", "Genre", "Rating", "Review", "User", "Date"]];
    reviews.forEach(function (r) {
      rows.push([
        '"' + (r.movieName  || "").replace(/"/g, '""') + '"',
        r.genre    || "",
        r.rating   || "",
        '"' + (r.reviewText || "").replace(/"/g, '""') + '"',
        r.user     || "Anonymous",
        new Date(r.createdAt).toLocaleDateString(),
      ]);
    });

    var csv = rows.map(function (row) { return row.join(","); }).join("\n");
    var a   = document.createElement("a");
    a.href     = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "movieverse_reviews.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  },
};


// ─────────────────────────────────────────────
// WATCHLIST (per user)
// ─────────────────────────────────────────────

var Watchlist = {

  _key: function () {
    var s = Auth.getSession();
    return s ? STORAGE.WATCHLIST + "_" + s.id : STORAGE.WATCHLIST + "_guest";
  },

  get: function () {
    return storageGet(Watchlist._key(), []);
  },

  has: function (movieId) {
    return Watchlist.get().indexOf(movieId) !== -1;
  },

  toggle: function (movieId) {
    if (!Auth.isLoggedIn()) {
      alert("Please log in to use the watchlist!");
      return false;
    }
    var list = Watchlist.get();
    var idx  = list.indexOf(movieId);
    if (idx === -1) {
      list.push(movieId);
    } else {
      list.splice(idx, 1);
    }
    storageSet(Watchlist._key(), list);
    return list.indexOf(movieId) !== -1; // return new state
  },

  getMovies: function () {
    var ids = Watchlist.get();
    return MOVIES.filter(function (m) { return ids.indexOf(m.id) !== -1; });
  },
};


// ─────────────────────────────────────────────
// POSTER CACHE
// ─────────────────────────────────────────────

var CACHE_FAIL_TTL = 24 * 60 * 60 * 1000;

var PosterCache = {

  _data: storageGet("mv_poster_cache_v5", {}),

  save: function () {
    storageSet(STORAGE.POSTER_CACHE, PosterCache._data);
  },

  get: function (movieId) {
    var entry = PosterCache._data[movieId];
    if (!entry) return undefined;  // not cached
    if (entry.url) return entry.url;  // valid success
    // fail entry — check TTL
    if ((Date.now() - entry.ts) < CACHE_FAIL_TTL) return "";  // cached failure, skip
    return undefined; // expired failure — retry
  },

  setSuccess: function (movieId, url) {
    PosterCache._data[movieId] = { url: url, ts: Date.now() };
    PosterCache.save();
  },

  setFail: function (movieId) {
    PosterCache._data[movieId] = { url: null, ts: Date.now() };
    PosterCache.save();
  },
};
