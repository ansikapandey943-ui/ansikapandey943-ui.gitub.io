/**
 * ui.js — UI / rendering layer
 * All DOM manipulation and HTML generation lives here.
 * Functions receive data as arguments; they do not touch storage directly.
 *
 * Responsibilities:
 *   - buildMovieCard()
 *   - poster injection (applyPoster, loadPoster)
 *   - modal
 *   - autocomplete
 *   - header auth chip
 *   - star rating helper
 *   - skeleton loaders
 *   - toast notifications
 */

// ─────────────────────────────────────────────────────────────────────────────
// STAR HELPERS
// ─────────────────────────────────────────────────────────────────────────────

function makeStars(rating) {
  var full = Math.round(parseFloat(rating) || 0);
  var html = "";
  for (var i = 0; i < 5; i++) html += i < full ? "★" : "☆";
  return '<span class="star-icons" aria-label="' + rating + ' out of 5 stars">' + html + "</span>";
}

function getDisplayRating(movie) {
  var avg = Reviews.avgRating(movie.name);
  return avg !== null ? avg : movie.rating;
}


// ─────────────────────────────────────────────────────────────────────────────
// POSTER SYSTEM
// ─────────────────────────────────────────────────────────────────────────────

/** Inject a poster URL into a card that is already in the DOM */
function applyPoster(movieId, url) {
  var front    = document.getElementById("img-front-" + movieId);
  var back     = document.getElementById("img-back-"  + movieId);
  var fallback = document.getElementById("fb-"        + movieId);

  if (url) {
    if (front) { front.src = url; front.style.display = "block"; }
    if (back)  { back.src  = url; }
    if (fallback) fallback.style.display = "none";
  } else {
    if (front)    front.style.display   = "none";
    if (fallback) fallback.style.display = "flex";
  }
}

/**
 * Load a poster for a movie card.
 * Checks cache first; only hits the network on a miss or expired fail.
 */
function loadPoster(movie) {
  var cached = PosterCache.get(movie.id);

  // Cache hit
  if (cached !== undefined) {
    applyPoster(movie.id, cached);
    return;
  }

  // Cache miss — fetch
  API.fetchPoster(movie).then(function (url) {
    if (url) {
      PosterCache.setSuccess(movie.id, url);
    } else {
      PosterCache.setFail(movie.id);
    }
    applyPoster(movie.id, url);

    // Also update the modal if it's currently showing this movie
    if (UI.modalMovieId === movie.id) {
      var modalImg = document.getElementById("modal-poster-img");
      var modalFb  = document.getElementById("modal-poster-fb");
      if (modalImg && url) {
        modalImg.src = url;
        modalImg.style.display = "block";
        if (modalFb) modalFb.style.display = "none";
      }
    }
  });
}

/**
 * Prefetch posters for all uncached movies in background batches.
 * Runs once per page load, 100 ms after DOMContentLoaded.
 */
function prefetchPosters() {
  var BATCH   = 5;
  var DELAY   = 400; // ms between batches

  var queue = MOVIES.filter(function (m) {
    return PosterCache.get(m.id) === undefined;
  });

  if (!queue.length) return;

  function runBatch(start) {
    if (start >= queue.length) return;
    var batch = queue.slice(start, start + BATCH);

    Promise.all(batch.map(function (movie) {
      return API.fetchPoster(movie).then(function (url) {
        if (url) PosterCache.setSuccess(movie.id, url);
        else     PosterCache.setFail(movie.id);
        applyPoster(movie.id, url);
      });
    })).then(function () {
      setTimeout(function () { runBatch(start + BATCH); }, DELAY);
    });
  }

  runBatch(0);
}


// ─────────────────────────────────────────────────────────────────────────────
// MOVIE CARD BUILDER
// ─────────────────────────────────────────────────────────────────────────────

function buildMovieCard(movie) {
  var rating     = getDisplayRating(movie);
  var count      = Reviews.getForMovie(movie.name).length;
  var inWL       = Watchlist.has(movie.id);
  var cachedUrl  = PosterCache.get(movie.id);
  var hasPoster  = cachedUrl !== undefined && cachedUrl !== "";
  var src        = hasPoster ? cachedUrl : "";
  var imgStyle   = hasPoster ? "display:block;"  : "display:none;";
  var fbStyle    = hasPoster ? "display:none;"   : "display:flex;";

  var reviewLink  = "reviews.html?movie=" + encodeURIComponent(movie.name);
  var addRevLink  = "add-review.html?movie=" + encodeURIComponent(movie.name) +
                    "&genre=" + encodeURIComponent(movie.genre);
  var reviewLabel = count === 1 ? "1 review" : count > 1 ? count + " reviews" : "";

  var html = [
    '<div class="movie-card" data-id="', movie.id, '">',
      '<div class="card-inner">',

        // ── FRONT ──
        '<div class="card-front">',
          '<div class="card-badges">',
            '<span class="badge badge-genre">', movie.genre, '</span>',
            '<span class="badge badge-lang">',  movie.language, '</span>',
          '</div>',

          '<img id="img-front-', movie.id, '"',
               ' src="', src, '"',
               ' alt="', movie.name, ' poster"',
               ' style="', imgStyle, '"',
               ' loading="lazy"',
               ' onerror="this.style.display=\'none\';',
                         'var f=document.getElementById(\'fb-', movie.id, '\');',
                         'if(f)f.style.display=\'flex\';">',

          '<div class="poster-placeholder" id="fb-', movie.id, '" style="', fbStyle, '">',
            movie.icon,
            '<span>', movie.year, '</span>',
          '</div>',

          '<div class="card-info">',
            '<h3 title="', movie.name, '">', movie.name, '</h3>',
            '<div class="stars">', makeStars(rating), ' ', rating,
              reviewLabel ? ' <small>(' + reviewLabel + ')</small>' : '',
            '</div>',
          '</div>',
        '</div>', // .card-front

        // ── BACK ──
        '<div class="card-back">',
          '<div class="back-bg">',
            '<img id="img-back-', movie.id, '" src="', src, '" alt="" loading="lazy">',
          '</div>',
          '<div class="back-content">',
            '<h3>', movie.name, '</h3>',
            '<div class="back-tags">',
              '<span class="back-tag genre">', movie.genre, '</span>',
              '<span class="back-tag year">',  movie.year,  '</span>',
            '</div>',
            '<p>', movie.desc, '</p>',
            '<div class="back-stars">', makeStars(rating), ' ', rating, '</div>',

            '<div class="card-back-actions">',
              '<button class="add-review-btn view-reviews-btn"',
                      ' onclick="UI.openModal(\'', movie.id, '\')"',
                      ' type="button">🎬 Details</button>',
              '<a href="', reviewLink, '" class="add-review-btn view-reviews-btn2">📋 Reviews</a>',
              '<a href="', addRevLink, '" class="add-review-btn">✏️ Review</a>',
            '</div>',

            '<button class="watchlist-card-btn', inWL ? " in-watchlist" : "", '"',
                    ' data-wl-id="', movie.id, '"',
                    ' onclick="App.handleWatchlistToggle(event, \'', movie.id, '\')"',
                    ' type="button">',
              inWL ? "✅ In Watchlist" : "🔖 Watchlist",
            '</button>',
          '</div>',
        '</div>', // .card-back

      '</div>', // .card-inner
    '</div>',   // .movie-card
  ].join("");

  // Schedule async poster load if not cached yet
  if (cachedUrl === undefined) {
    setTimeout(function () { loadPoster(movie); }, 0);
  }

  return html;
}


// ─────────────────────────────────────────────────────────────────────────────
// SKELETON LOADER
// ─────────────────────────────────────────────────────────────────────────────

function buildSkeletonCards(count) {
  var html = "";
  for (var i = 0; i < count; i++) {
    html += [
      '<div class="movie-card skeleton-card">',
        '<div class="skeleton skeleton-poster"></div>',
        '<div class="skeleton-info">',
          '<div class="skeleton skeleton-title"></div>',
          '<div class="skeleton skeleton-stars"></div>',
        '</div>',
      '</div>',
    ].join("");
  }
  return html;
}


// ─────────────────────────────────────────────────────────────────────────────
// TOAST NOTIFICATIONS
// ─────────────────────────────────────────────────────────────────────────────

var _toastTimer;

function showToast(message, type) {
  clearTimeout(_toastTimer);
  var container = document.getElementById("toast-container");
  if (!container) {
    container = document.createElement("div");
    container.id = "toast-container";
    document.body.appendChild(container);
  }

  container.textContent = message;
  container.className   = "toast toast-" + (type || "info") + " toast-show";

  _toastTimer = setTimeout(function () {
    container.classList.remove("toast-show");
  }, 2800);
}


// ─────────────────────────────────────────────────────────────────────────────
// MODAL
// ─────────────────────────────────────────────────────────────────────────────

var UI = {
  modalMovieId: null,

  /** Ensure modal HTML exists in the DOM (injected once) */
  _ensureModal: function () {
    if (document.getElementById("modal-overlay")) return;

    var html = [
      '<div id="modal-overlay" role="dialog" aria-modal="true" style="display:none;">',
        '<div id="movie-modal">',
          '<button id="modal-close" onclick="UI.closeModal()" aria-label="Close modal">✕</button>',
          '<div id="modal-body">',

            '<div id="modal-poster-wrap">',
              '<img id="modal-poster-img" src="" alt="" style="display:none;">',
              '<div id="modal-poster-fb" style="display:none;"></div>',
            '</div>',

            '<div id="modal-info">',
              '<h2 id="modal-title"></h2>',
              '<div id="modal-meta">',
                '<span id="modal-year"  class="modal-tag"></span>',
                '<span id="modal-genre" class="modal-tag"></span>',
                '<span id="modal-lang"  class="modal-tag"></span>',
              '</div>',
              '<div id="modal-rating"></div>',
              '<p id="modal-desc"></p>',

              '<div id="modal-actions">',
                '<button id="modal-wl-btn" class="btn btn-outline"',
                        ' onclick="App.handleModalWatchlist()" type="button">',
                  '🔖 Watchlist',
                '</button>',
                '<a id="modal-review-link" class="btn btn-primary" href="#">✏️ Write Review</a>',
              '</div>',

              '<div id="modal-reviews-section">',
                '<h4>Reviews</h4>',
                '<div id="modal-reviews-list"></div>',
              '</div>',
            '</div>', // #modal-info

          '</div>', // #modal-body
        '</div>', // #movie-modal
      '</div>', // #modal-overlay
    ].join("");

    var wrapper = document.createElement("div");
    wrapper.innerHTML = html;
    document.body.appendChild(wrapper.firstElementChild);

    // Close on backdrop click
    document.getElementById("modal-overlay").addEventListener("click", function (e) {
      if (e.target === this) UI.closeModal();
    });

    // Close on Escape
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") UI.closeModal();
    });
  },

  openModal: function (movieId) {
    this._ensureModal();
    var movie = MOVIES.find(function (m) { return m.id === movieId; });
    if (!movie) return;

    this.modalMovieId = movieId;

    var rating      = getDisplayRating(movie);
    var movieReviews = Reviews.getForMovie(movie.name);
    var cachedUrl   = PosterCache.get(movie.id) || "";
    var inWL        = Watchlist.has(movie.id);

    // Populate fields
    document.getElementById("modal-title").textContent  = movie.name;
    document.getElementById("modal-year").textContent   = movie.year;
    document.getElementById("modal-genre").textContent  = movie.genre;
    document.getElementById("modal-lang").textContent   = movie.language;
    document.getElementById("modal-rating").innerHTML   = makeStars(rating) + " " + rating;
    document.getElementById("modal-desc").textContent   = movie.desc;

    // Poster
    var img = document.getElementById("modal-poster-img");
    var fb  = document.getElementById("modal-poster-fb");
    if (cachedUrl) {
      img.src = cachedUrl; img.style.display = "block"; fb.style.display = "none";
    } else {
      img.style.display = "none"; fb.style.display = "flex"; fb.textContent = movie.icon;
      // Async load
      API.fetchPoster(movie).then(function (url) {
        if (url) {
          PosterCache.setSuccess(movie.id, url);
          img.src = url; img.style.display = "block"; fb.style.display = "none";
        }
      });
    }

    // Watchlist button
    var wlBtn = document.getElementById("modal-wl-btn");
    wlBtn.textContent = inWL ? "✅ In Watchlist" : "🔖 Watchlist";
    if (inWL) wlBtn.classList.add("in-watchlist");
    else      wlBtn.classList.remove("in-watchlist");

    // Review link
    document.getElementById("modal-review-link").href =
      "add-review.html?movie=" + encodeURIComponent(movie.name) +
      "&genre=" + encodeURIComponent(movie.genre);

    // Reviews list (max 5)
    var rl = document.getElementById("modal-reviews-list");
    if (!movieReviews.length) {
      rl.innerHTML = '<p class="modal-no-reviews">No reviews yet — be the first!</p>';
    } else {
      rl.innerHTML = movieReviews.slice(0, 5).map(function (r) {
        var stars = "";
        for (var i = 0; i < 5; i++) stars += i < r.rating ? "★" : "☆";
        var date  = new Date(r.createdAt).toLocaleDateString("en-US", {
          year: "numeric", month: "short", day: "numeric",
        });
        return [
          '<div class="modal-review">',
            '<div class="modal-review-header">',
              '<span class="modal-review-user">👤 ', _esc(r.user || "Anonymous"), '</span>',
              '<span class="modal-review-stars">', stars, '</span>',
              '<span class="modal-review-date">',  date,  '</span>',
            '</div>',
            '<p class="modal-review-text">"', _esc(r.reviewText), '"</p>',
          '</div>',
        ].join("");
      }).join("");
    }

    document.getElementById("modal-overlay").style.display = "flex";
    document.body.style.overflow = "hidden";
  },

  closeModal: function () {
    var overlay = document.getElementById("modal-overlay");
    if (overlay) overlay.style.display = "none";
    document.body.style.overflow = "";
    this.modalMovieId = null;
  },
};


// ─────────────────────────────────────────────────────────────────────────────
// AUTOCOMPLETE
// ─────────────────────────────────────────────────────────────────────────────

function initAutocomplete(inputEl, onSelect) {
  if (!inputEl) return;

  // Wrap input in a relative-positioned container
  var wrap = document.createElement("div");
  wrap.className = "ac-wrap";
  inputEl.parentNode.insertBefore(wrap, inputEl);
  wrap.appendChild(inputEl);

  var dropdown = document.createElement("div");
  dropdown.className = "ac-dropdown";
  wrap.appendChild(dropdown);

  var activeIdx = -1;
  var debounceTimer;

  inputEl.addEventListener("input", function () {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      renderDropdown(inputEl.value.trim());
    }, 150);
  });

  inputEl.addEventListener("keydown", function (e) {
    var items = dropdown.querySelectorAll(".ac-item");
    if (!items.length || dropdown.style.display === "none") return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      activeIdx = Math.min(activeIdx + 1, items.length - 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      activeIdx = Math.max(activeIdx - 1, 0);
    } else if (e.key === "Enter" && activeIdx >= 0) {
      e.preventDefault();
      items[activeIdx].click();
      return;
    } else if (e.key === "Escape") {
      closeDropdown();
      return;
    }

    items.forEach(function (it) { it.classList.remove("ac-active"); });
    if (activeIdx >= 0) items[activeIdx].classList.add("ac-active");
  });

  document.addEventListener("click", function (e) {
    if (!wrap.contains(e.target)) closeDropdown();
  });

  function renderDropdown(query) {
    activeIdx = -1;
    if (!query || query.length < 2) { closeDropdown(); return; }

    var lower   = query.toLowerCase();
    var matches = MOVIES.filter(function (m) {
      return m.name.toLowerCase().indexOf(lower) !== -1;
    }).slice(0, 8);

    if (!matches.length) { closeDropdown(); return; }

    // Regex to highlight matched substring
    var re = new RegExp("(" + _escapeRegex(query) + ")", "gi");

    dropdown.innerHTML = matches.map(function (m, i) {
      var highlighted = _esc(m.name).replace(re, "<mark>$1</mark>");
      return [
        '<div class="ac-item" data-idx="', i, '">',
          '<span class="ac-icon">', m.icon, '</span>',
          '<div class="ac-info">',
            '<span class="ac-name">', highlighted, '</span>',
            '<span class="ac-meta">', m.year, " · ", m.genre, " · ", m.language, '</span>',
          '</div>',
        '</div>',
      ].join("");
    }).join("");

    dropdown.style.display = "block";

    dropdown.querySelectorAll(".ac-item").forEach(function (el, i) {
      el.addEventListener("mouseenter", function () {
        activeIdx = i;
        dropdown.querySelectorAll(".ac-item").forEach(function (it) { it.classList.remove("ac-active"); });
        el.classList.add("ac-active");
      });
      el.addEventListener("click", function () {
        inputEl.value = matches[i].name;
        closeDropdown();
        if (onSelect) onSelect(matches[i]);
      });
    });
  }

  function closeDropdown() {
    dropdown.style.display = "none";
    activeIdx = -1;
  }
}


// ─────────────────────────────────────────────────────────────────────────────
// AUTH HEADER
// ─────────────────────────────────────────────────────────────────────────────

function renderAuthHeader() {
  var area    = document.getElementById("auth-area");
  if (!area)  return;
  var session = Auth.getSession();

  if (session) {
    area.innerHTML = [
      '<div class="user-chip">',
        '<div class="avatar">', session.name.charAt(0).toUpperCase(), '</div>',
        '<span class="username">', _esc(session.name.split(" ")[0]), '</span>',
        '<a href="watchlist.html" class="wl-link" title="My Watchlist">🔖</a>',
        '<button class="btn-logout" onclick="App.logout()" type="button">Logout</button>',
      '</div>',
    ].join("");
  } else {
    area.innerHTML = [
      '<a href="login.html"  class="btn-login">Login</a>',
      '<a href="signup.html" class="btn-signup">Sign Up</a>',
    ].join("");
  }
}

function setActiveNav() {
  var page  = window.location.pathname.split("/").pop() || "index.html";
  document.querySelectorAll("#main-nav a").forEach(function (link) {
    link.classList.toggle("active", link.getAttribute("href") === page);
  });
}

function initHamburger() {
  var btn = document.getElementById("hamburger-btn");
  var nav = document.getElementById("main-nav");
  if (btn && nav) {
    btn.addEventListener("click", function () { nav.classList.toggle("open"); });
  }
}


// ─────────────────────────────────────────────────────────────────────────────
// PRIVATE UTILS (not exported)
// ─────────────────────────────────────────────────────────────────────────────

/** Escape HTML to prevent XSS in user-generated content */
function _esc(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Escape a string for use inside RegExp constructor */
function _escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
