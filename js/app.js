/**
 * app.js — Controller layer
 * Wires data + UI together. Handles events, coordinates page-level logic.
 * Each page has its own init function called at the bottom via DOMContentLoaded.
 *
 * Load order in HTML:
 *   data.js → storage.js → api.js → ui.js → app.js
 */

var App = {

  // ── Global init (runs on every page) ────────────────────────────────────

  init: function () {
    renderAuthHeader();
    setActiveNav();
    initHamburger();
    setTimeout(prefetchPosters, 100);
  },


  // ── Auth actions ─────────────────────────────────────────────────────────

  logout: function () {
    Auth.logout();
    window.location.href = "index.html";
  },


  // ── Watchlist ────────────────────────────────────────────────────────────

  /** Called by card back "🔖 Watchlist" button */
  handleWatchlistToggle: function (event, movieId) {
    event.preventDefault();
    event.stopPropagation();

    var inList = Watchlist.toggle(movieId); // returns false if not logged in

    if (inList === false) return; // toggle() shows alert if not logged in

    var msg = inList ? "Added to watchlist!" : "Removed from watchlist.";
    showToast(msg, inList ? "success" : "info");

    // Update every watchlist button for this movie on the page
    document.querySelectorAll('[data-wl-id="' + movieId + '"]').forEach(function (btn) {
      btn.textContent = inList ? "✅ In Watchlist" : "🔖 Watchlist";
      btn.classList.toggle("in-watchlist", inList);
    });

    // Sync modal button if open
    if (UI.modalMovieId === movieId) {
      var wlBtn = document.getElementById("modal-wl-btn");
      if (wlBtn) {
        wlBtn.textContent = inList ? "✅ In Watchlist" : "🔖 Watchlist";
        wlBtn.classList.toggle("in-watchlist", inList);
      }
    }
  },

  /** Called by the modal watchlist button */
  handleModalWatchlist: function () {
    if (!UI.modalMovieId) return;
    App.handleWatchlistToggle({ preventDefault: function(){}, stopPropagation: function(){} }, UI.modalMovieId);
  },


  // ─────────────────────────────────────────────────────────────────────────
  // PAGE: HOME (index.html)
  // ─────────────────────────────────────────────────────────────────────────

  initHome: function () {
    App.init();
    App._renderHomeStats();
    App._renderRecommendations();
    App._renderFeatured();
    App._renderTopRated();
    App._initHomeSearch();
  },

  _renderHomeStats: function () {
    var reviews = Reviews.getAll();
    var genres  = [...new Set(MOVIES.map(function (m) { return m.genre; }))];
    var avg     = reviews.length
      ? (reviews.reduce(function (t, r) { return t + Number(r.rating); }, 0) / reviews.length).toFixed(1)
      : "—";

    _setText("stat-movies",  MOVIES.length);
    _setText("stat-reviews", reviews.length);
    _setText("stat-genres",  genres.length);
    _setText("stat-avg",     avg);
  },

  _renderFeatured: function () {
    var grid = document.getElementById("featured-grid");
    if (!grid) return;
    var featured = MOVIES.filter(function (m) { return FEATURED_IDS.indexOf(m.id) !== -1; });
    grid.innerHTML = featured.map(buildMovieCard).join("");
  },

  _renderTopRated: function () {
    var grid = document.getElementById("toprated-grid");
    if (!grid) return;
    var sorted = MOVIES.slice().sort(function (a, b) {
      return getDisplayRating(b) - getDisplayRating(a);
    });
    grid.innerHTML = sorted.slice(0, 4).map(buildMovieCard).join("");
  },

  _renderRecommendations: function () {
    var container = document.getElementById("recs-container");
    var label     = document.getElementById("recs-label");
    if (!container) return;

    if (!Auth.isLoggedIn()) {
      container.innerHTML = [
        '<div class="recs-empty-box">',
          '<div class="icon">🔒</div>',
          '<h3>Login to See Recommendations</h3>',
          '<p>Rate movies to get personalised suggestions.</p>',
          '<a href="login.html" class="btn btn-primary" style="margin-top:15px;">🔑 Log In</a>',
        '</div>',
      ].join("");
      if (label) label.textContent = "";
      return;
    }

    var reviews = Reviews.getAll();

    // Score genres by high ratings (4+)
    var genreScore = {};
    reviews.forEach(function (r) {
      if (Number(r.rating) >= 4 && r.genre) {
        genreScore[r.genre] = (genreScore[r.genre] || 0) + 1;
      }
    });

    var preferred = Object.keys(genreScore).sort(function (a, b) {
      return genreScore[b] - genreScore[a];
    });

    if (!preferred.length) {
      container.innerHTML = [
        '<div class="recs-empty-box">',
          '<div class="icon">🎯</div>',
          '<h3>No Recommendations Yet</h3>',
          '<p>Give any movie 4 or 5 stars and we will suggest similar films.</p>',
          '<a href="browse.html" class="btn btn-primary" style="margin-top:15px;">🎬 Browse Movies</a>',
        '</div>',
      ].join("");
      if (label) label.textContent = "";
      return;
    }

    var reviewed = reviews.map(function (r) { return r.movieName.toLowerCase(); });

    // Collect picks from preferred genres
    var picks = [];
    var seen  = {};
    preferred.forEach(function (genre) {
      MOVIES.forEach(function (m) {
        if (m.genre === genre && reviewed.indexOf(m.name.toLowerCase()) === -1 && !seen[m.id]) {
          picks.push(m);
          seen[m.id] = true;
        }
      });
    });

    // Fill to 6 with top-rated unreviewed
    if (picks.length < 6) {
      MOVIES.slice().sort(function (a, b) { return getDisplayRating(b) - getDisplayRating(a); })
        .forEach(function (m) {
          if (picks.length >= 6) return;
          if (!seen[m.id] && reviewed.indexOf(m.name.toLowerCase()) === -1) {
            picks.push(m); seen[m.id] = true;
          }
        });
    }

    if (label) label.textContent = "Based on your love of " + preferred.slice(0, 3).join(", ");

    var html = '<div class="cards-grid">' + picks.slice(0, 6).map(buildMovieCard).join("") + '</div>';
    container.innerHTML = html;
  },

  _initHomeSearch: function () {
    var input = document.getElementById("home-search");
    var btn   = document.getElementById("search-btn");

    function doSearch() {
      var q = input ? input.value.trim() : "";
      window.location.href = "browse.html" + (q ? "?search=" + encodeURIComponent(q) : "");
    }

    if (btn)   btn.addEventListener("click", doSearch);
    if (input) {
      input.addEventListener("keydown", function (e) { if (e.key === "Enter") doSearch(); });
      initAutocomplete(input, function (movie) {
        window.location.href = "browse.html?search=" + encodeURIComponent(movie.name);
      });
    }
  },


  // ─────────────────────────────────────────────────────────────────────────
  // PAGE: BROWSE (browse.html)
  // ─────────────────────────────────────────────────────────────────────────

  _browseState: {
    search:   "",
    genre:    "All",
    language: "All",
    sort:     "rating",
    page:     1,
    results:  [],
  },

  PAGE_SIZE: 24,

  initBrowse: function () {
    App.init();

    // Pre-fill search from URL param (redirect from home search)
    var params = new URLSearchParams(window.location.search);
    var q = params.get("search");
    if (q) {
      App._browseState.search = q;
      var input = document.getElementById("search-input");
      if (input) input.value = q;
    }

    App._applyFilters();
    App._setupBrowseFilters();

    // Autocomplete on browse search input
    initAutocomplete(document.getElementById("search-input"), function (movie) {
      App._browseState.search = movie.name;
      App._applyFilters();
    });
  },

  _applyFilters: function () {
    var s = App._browseState;
    s.page = 1;

    var lower = s.search.toLowerCase();

    s.results = MOVIES.filter(function (m) {
      return (
        (s.search === "" || m.name.toLowerCase().indexOf(lower) !== -1) &&
        (s.genre    === "All" || m.genre    === s.genre) &&
        (s.language === "All" || m.language === s.language)
      );
    });

    // Sort
    s.results.sort(function (a, b) {
      if (s.sort === "year-desc") return b.year - a.year;
      if (s.sort === "year-asc")  return a.year - b.year;
      if (s.sort === "az")        return a.name.localeCompare(b.name);
      return getDisplayRating(b) - getDisplayRating(a); // default: rating
    });

    App._renderBrowsePage();
  },

  _renderBrowsePage: function () {
    var s       = App._browseState;
    var grid    = document.getElementById("browse-grid");
    var countEl = document.getElementById("movie-count");
    if (!grid) return;

    if (countEl) countEl.textContent = s.results.length + (s.results.length === 1 ? " movie" : " movies");

    if (!s.results.length) {
      grid.innerHTML = [
        '<div class="empty-state" style="grid-column:1/-1">',
          '<div class="empty-icon">🎬</div>',
          '<h3>No movies found</h3>',
          '<p>Try adjusting your search or filters.</p>',
        '</div>',
      ].join("");
      App._removePagination();
      return;
    }

    var start      = (s.page - 1) * App.PAGE_SIZE;
    var slice      = s.results.slice(start, start + App.PAGE_SIZE);
    grid.innerHTML = slice.map(buildMovieCard).join("");
    grid.scrollIntoView({ behavior: "smooth", block: "start" });

    App._renderPagination();
  },

  _renderPagination: function () {
    App._removePagination();
    var s     = App._browseState;
    var total = Math.ceil(s.results.length / App.PAGE_SIZE);
    if (total <= 1) return;

    var section = document.querySelector(".section");
    if (!section) return;

    var wrap = document.createElement("div");
    wrap.id = "pagination";

    function makeBtn(label, page, disabled, active) {
      var btn = document.createElement("button");
      btn.textContent = label;
      btn.className   = active ? "btn btn-primary" : "btn btn-outline";
      btn.style.cssText = "font-size:13px;min-width:38px;";
      btn.disabled = !!disabled;
      if (!disabled) btn.addEventListener("click", function () {
        s.page = page;
        App._renderBrowsePage();
      });
      return btn;
    }

    wrap.appendChild(makeBtn("← Prev", s.page - 1, s.page === 1, false));

    var startPage = Math.max(1, s.page - 2);
    var endPage   = Math.min(total, startPage + 4);
    if (endPage - startPage < 4) startPage = Math.max(1, endPage - 4);

    for (var p = startPage; p <= endPage; p++) {
      wrap.appendChild(makeBtn(String(p), p, false, p === s.page));
    }

    wrap.appendChild(makeBtn("Next →", s.page + 1, s.page === total, false));

    var info = document.createElement("span");
    var showing_start = (s.page - 1) * App.PAGE_SIZE + 1;
    var showing_end   = Math.min(s.page * App.PAGE_SIZE, s.results.length);
    info.textContent  = "Showing " + showing_start + "–" + showing_end + " of " + s.results.length;
    info.className    = "pagination-info";
    wrap.appendChild(info);

    section.appendChild(wrap);
  },

  _removePagination: function () {
    var el = document.getElementById("pagination");
    if (el) el.parentNode.removeChild(el);
  },

  _setupBrowseFilters: function () {
    var searchInput = document.getElementById("search-input");
    var genreFilter = document.getElementById("genre-filter");
    var langFilter  = document.getElementById("language-filter");
    var sortFilter  = document.getElementById("sort-filter");
    var s = App._browseState;

    var searchTimer;
    if (searchInput) {
      searchInput.addEventListener("input", function () {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () {
          s.search = searchInput.value;
          App._applyFilters();
        }, 200);
      });
    }

    if (genreFilter) {
      genreFilter.addEventListener("change", function () {
        s.genre = genreFilter.value;
        App._applyFilters();
      });
    }

    if (langFilter) {
      langFilter.addEventListener("change", function () {
        s.language = langFilter.value;
        App._applyFilters();
      });
    }

    if (sortFilter) {
      sortFilter.addEventListener("change", function () {
        s.sort = sortFilter.value;
        App._applyFilters();
      });
    }
  },


  // ─────────────────────────────────────────────────────────────────────────
  // PAGE: REVIEWS (reviews.html)
  // ─────────────────────────────────────────────────────────────────────────

  _reviewState: { genre: "All", search: "", sort: "newest" },

  initReviews: function () {
    App.init();

    if (!Auth.isLoggedIn()) {
      document.getElementById("reviews-list").innerHTML = [
        '<div class="empty-state">',
          '<div class="empty-icon">🔒</div>',
          '<h3>Please log in to view reviews</h3>',
          '<p>You need an account to read and submit reviews.</p>',
          '<a href="login.html" class="btn btn-primary" style="margin-top:15px;">🔑 Log In</a>',
        '</div>',
      ].join("");
      return;
    }

    // Pre-fill movie filter from URL
    var params = new URLSearchParams(window.location.search);
    var movieParam = params.get("movie");
    if (movieParam) {
      App._reviewState.search = decodeURIComponent(movieParam);
      var searchEl = document.getElementById("search-filter");
      if (searchEl) searchEl.value = App._reviewState.search;
    }

    App._renderReviews();
    App._renderReviewStats();
    App._setupReviewFilters();

    var exportBtn = document.getElementById("export-btn");
    if (exportBtn) exportBtn.addEventListener("click", Reviews.exportCSV);
  },

  _renderReviews: function () {
    var list = document.getElementById("reviews-list");
    if (!list) return;

    var rs      = App._reviewState;
    var session = Auth.getSession();
    var lower   = rs.search.toLowerCase();

    var filtered = Reviews.getAll().filter(function (r) {
      return (
        (rs.genre === "All" || r.genre === rs.genre) &&
        (rs.search === "" || r.movieName.toLowerCase().indexOf(lower) !== -1)
      );
    });

    if (rs.sort === "newest")  filtered.sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    if (rs.sort === "oldest")  filtered.sort(function (a, b) { return new Date(a.createdAt) - new Date(b.createdAt); });
    if (rs.sort === "highest") filtered.sort(function (a, b) { return b.rating - a.rating; });
    if (rs.sort === "lowest")  filtered.sort(function (a, b) { return a.rating - b.rating; });

    var countEl = document.getElementById("count-label");
    if (countEl) countEl.textContent = filtered.length + (filtered.length === 1 ? " review" : " reviews");

    if (!filtered.length) {
      var msg = rs.search ? ' for "' + _esc(rs.search) + '"' : "";
      list.innerHTML = [
        '<div class="empty-state">',
          '<div class="empty-icon">📝</div>',
          '<h3>No reviews', msg, '</h3>',
          '<p>Be the first to write one!</p>',
          '<a href="add-review.html" class="btn btn-primary" style="margin-top:15px;">✏️ Add a Review</a>',
        '</div>',
      ].join("");
      return;
    }

    var userId = session ? session.id : null;

    list.innerHTML = filtered.map(function (r) {
      var stars = "";
      for (var i = 0; i < 5; i++) stars += i < r.rating ? "★" : "☆";
      var date = new Date(r.createdAt).toLocaleDateString("en-US", {
        year: "numeric", month: "short", day: "numeric",
      });
      var isOwner = userId && r.userId === userId;
      var liked   = Reviews.isLiked(r.id);

      return [
        '<div class="review-card">',
          '<div class="review-top">',
            '<div>',
              '<div class="movie-title">', _esc(r.movieName), '</div>',
              '<span class="genre-pill">', r.genre, '</span>',
            '</div>',
            '<div class="stars-and-actions">',
              '<span class="star-num" style="color:#e8b84b;">', stars, '</span>',
              '<span class="star-num">', r.rating, '/5</span>',
              isOwner ? '<button class="btn btn-danger delete-btn" data-id="' + r.id + '" type="button">✕ Delete</button>' : '',
            '</div>',
          '</div>',
          '<p class="review-body">"', _esc(r.reviewText), '"</p>',
          '<div class="review-meta">',
            '<span class="review-author">👤 ', _esc(r.user || "Anonymous"), '</span>',
            '<span class="review-date">📅 ', date, '</span>',
            '<button class="like-btn', liked ? " liked" : "", '"',
                    ' data-id="', r.id, '" type="button">',
              '❤ ', (r.likes || 0),
            '</button>',
          '</div>',
        '</div>',
      ].join("");
    }).join("");

    // Wire delete buttons
    list.querySelectorAll(".delete-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (confirm("Delete this review?")) {
          Reviews.delete(btn.dataset.id);
          App._renderReviews();
          App._renderReviewStats();
          showToast("Review deleted.", "info");
        }
      });
    });

    // Wire like buttons
    list.querySelectorAll(".like-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        Reviews.like(btn.dataset.id);
        App._renderReviews();
      });
    });
  },

  _renderReviewStats: function () {
    var reviews = Reviews.getAll();
    _setText("total-stat", reviews.length);
    var avg = reviews.length
      ? (reviews.reduce(function (t, r) { return t + Number(r.rating); }, 0) / reviews.length).toFixed(1) + " ★"
      : "—";
    _setText("avg-stat", avg);
  },

  _setupReviewFilters: function () {
    var searchEl = document.getElementById("search-filter");
    var genreEl  = document.getElementById("genre-filter");
    var sortEl   = document.getElementById("sort-filter");
    var rs = App._reviewState;

    if (searchEl) searchEl.addEventListener("input",  function () { rs.search = searchEl.value; App._renderReviews(); });
    if (genreEl)  genreEl.addEventListener("change",  function () { rs.genre  = genreEl.value;  App._renderReviews(); });
    if (sortEl)   sortEl.addEventListener("change",   function () { rs.sort   = sortEl.value;   App._renderReviews(); });
  },


  // ─────────────────────────────────────────────────────────────────────────
  // PAGE: ADD REVIEW (add-review.html)
  // ─────────────────────────────────────────────────────────────────────────

  initAddReview: function () {
    App.init();
    Auth.requireLogin("login.html");

    App._fillReviewFromURL();
    App._setupStarRating();
    App._setupReviewForm();
  },

  _chosenRating: 0,

  _fillReviewFromURL: function () {
    var params = new URLSearchParams(window.location.search);
    var movie  = params.get("movie");
    var genre  = params.get("genre");
    if (movie) _setVal("movie-name", decodeURIComponent(movie));
    if (genre) _setVal("genre",      decodeURIComponent(genre));
  },

  _setupStarRating: function () {
    var stars = document.querySelectorAll("#star-rating button");
    var label = document.getElementById("rating-label");
    var LABELS = ["", "Terrible", "Poor", "Average", "Good", "Excellent"];

    stars.forEach(function (star, i) {
      star.addEventListener("mouseenter", function () { App._highlightStars(i + 1); });
      star.addEventListener("mouseleave", function () { App._highlightStars(App._chosenRating); });
      star.addEventListener("click", function () {
        App._chosenRating = i + 1;
        App._highlightStars(App._chosenRating);
        if (label) { label.textContent = LABELS[App._chosenRating]; label.style.color = "#e8b84b"; }
        App._updateSubmitBtn();
      });
    });
  },

  _highlightStars: function (count) {
    document.querySelectorAll("#star-rating button").forEach(function (s, i) {
      s.classList.toggle("on", i < count);
    });
  },

  _setupReviewForm: function () {
    ["movie-name", "genre", "review-text"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener("input", App._updateSubmitBtn);
    });

    var form = document.getElementById("review-form");
    if (form) form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (App._validateReviewForm()) App._submitReview();
    });

    App._updateSubmitBtn();
  },

  _validateReviewForm: function () {
    return (
      (_getVal("movie-name") !== "") &&
      (_getVal("genre")      !== "") &&
      (_getVal("review-text") !== "") &&
      App._chosenRating > 0
    );
  },

  _updateSubmitBtn: function () {
    var btn = document.querySelector("#review-form button[type=submit]");
    if (btn) btn.disabled = !App._validateReviewForm();
  },

  _submitReview: function () {
    Reviews.add({
      movieName:  _getVal("movie-name"),
      genre:      _getVal("genre"),
      rating:     App._chosenRating,
      reviewText: _getVal("review-text"),
    });

    var msg = document.getElementById("success-msg");
    if (msg) { msg.classList.add("show"); }

    setTimeout(function () {
      window.location.href = "reviews.html";
    }, 1400);
  },


  // ─────────────────────────────────────────────────────────────────────────
  // PAGE: WATCHLIST (watchlist.html)
  // ─────────────────────────────────────────────────────────────────────────

  initWatchlist: function () {
    App.init();
    Auth.requireLogin("login.html");

    var grid = document.getElementById("watchlist-grid");
    if (!grid) return;

    var movies = Watchlist.getMovies();
    if (!movies.length) {
      grid.innerHTML = [
        '<div class="empty-state" style="grid-column:1/-1">',
          '<div class="empty-icon">🔖</div>',
          '<h3>Your watchlist is empty</h3>',
          '<p>Browse movies and add them to your watchlist!</p>',
          '<a href="browse.html" class="btn btn-primary" style="margin-top:15px;">🎬 Browse Movies</a>',
        '</div>',
      ].join("");
    } else {
      grid.innerHTML = movies.map(buildMovieCard).join("");
    }
  },


  // ─────────────────────────────────────────────────────────────────────────
  // PAGE: SIGNUP (signup.html)
  // ─────────────────────────────────────────────────────────────────────────

  initSignup: function () {
    App.init();

    var form    = document.getElementById("signup-form");
    var pwInput = document.getElementById("password");
    var strengthBar   = document.getElementById("pw-strength-bar");
    var strengthLabel = document.getElementById("pw-strength-label");

    // Show/hide password toggles
    App._initPasswordToggle("toggle-pw",      "password");
    App._initPasswordToggle("toggle-confirm", "confirm");

    // Live password strength indicator
    if (pwInput && strengthBar) {
      pwInput.addEventListener("input", function () {
        var result = Auth._checkPasswordStrength(pwInput.value);
        var score  = result.strength || 0;
        var pct    = (score / 4) * 100;
        var colors = ["", "#e74c3c", "#e67e22", "#3498db", "#2ecc71"];

        strengthBar.style.width      = pct + "%";
        strengthBar.style.background = colors[score] || "#555";
        if (strengthLabel) strengthLabel.textContent = score > 0 ? Auth.strengthLabel(score) : "";
      });
    }

    if (!form) return;

    form.addEventListener("submit", function (e) {
      e.preventDefault();

      var name     = document.getElementById("name");
      var email    = document.getElementById("email");
      var password = document.getElementById("password");
      var confirm  = document.getElementById("confirm");

      // Clear old errors
      App._clearErrors();

      // Validate passwords match before calling Auth.signup
      if (password.value !== confirm.value) {
        App._showFieldError(confirm, "confirm-error", "Passwords do not match.");
        return;
      }

      var result = Auth.signup(name.value, email.value, password.value);

      if (!result.ok) {
        // Map error to the relevant field
        if (result.error.toLowerCase().includes("email")) {
          App._showFieldError(email, "email-error", result.error);
        } else if (result.error.toLowerCase().includes("password")) {
          App._showFieldError(password, "pw-error", result.error);
        } else if (result.error.toLowerCase().includes("name")) {
          App._showFieldError(name, "name-error", result.error);
        } else {
          App._showFieldError(email, "email-error", result.error);
        }
        return;
      }

      var msg = document.getElementById("success-msg");
      if (msg) msg.classList.add("show");
      setTimeout(function () { window.location.href = "index.html"; }, 1500);
    });
  },


  // ─────────────────────────────────────────────────────────────────────────
  // PAGE: LOGIN (login.html)
  // ─────────────────────────────────────────────────────────────────────────

  initLogin: function () {
    App.init();

    App._initPasswordToggle("toggle-pw", "password");

    var form       = document.getElementById("login-form");
    var errorBanner = document.getElementById("login-error");

    if (!form) return;

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      App._clearErrors();
      if (errorBanner) errorBanner.style.display = "none";

      var email = document.getElementById("email");
      var pw    = document.getElementById("password");

      var result = Auth.login(email ? email.value : "", pw ? pw.value : "");

      if (!result.ok) {
        if (errorBanner) {
          errorBanner.textContent = result.error;
          errorBanner.style.display = "block";
        } else {
          alert(result.error);
        }
        return;
      }

      var msg = document.getElementById("success-msg");
      if (msg) msg.classList.add("show");
      setTimeout(function () { window.location.href = "index.html"; }, 1400);
    });
  },


  // ─────────────────────────────────────────────────────────────────────────
  // SHARED AUTH FORM HELPERS
  // ─────────────────────────────────────────────────────────────────────────

  _initPasswordToggle: function (btnId, inputId) {
    var btn = document.getElementById(btnId);
    var inp = document.getElementById(inputId);
    if (!btn || !inp) return;
    btn.addEventListener("click", function () {
      var isHidden = inp.type === "password";
      inp.type     = isHidden ? "text" : "password";
      btn.textContent = isHidden ? "🙈" : "👁";
    });
  },

  _showFieldError: function (inputEl, errId, message) {
    if (inputEl) inputEl.classList.add("error");
    var errEl = document.getElementById(errId);
    if (errEl) { errEl.textContent = message; errEl.classList.add("show"); }
  },

  _clearErrors: function () {
    document.querySelectorAll(".error-msg.show").forEach(function (el) { el.classList.remove("show"); });
    document.querySelectorAll("input.error, select.error, textarea.error").forEach(function (el) { el.classList.remove("error"); });
  },
};


// ─────────────────────────────────────────────────────────────────────────────
// MICRO-UTILS (private, not exported)
// ─────────────────────────────────────────────────────────────────────────────

function _setText(id, val) {
  var el = document.getElementById(id);
  if (el) el.textContent = val;
}

function _getVal(id) {
  var el = document.getElementById(id);
  return el ? el.value.trim() : "";
}

function _setVal(id, val) {
  var el = document.getElementById(id);
  if (el) el.value = val;
}
